// Package dropbox implements a Dropbox API RemoteStore for note synchronization.
package dropbox

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path"
	"strings"
	"time"
	"unicode/utf16"

	"memodump/internal/cloudsync"
)

const (
	apiBase         = "https://api.dropboxapi.com/2"
	contentBase     = "https://content.dropboxapi.com/2"
	maxListResponse = 16 << 20
)

// TokenSource supplies a currently valid access token. OAuth refresh and token
// persistence belong to the host application and can be injected here.
type TokenSource interface {
	AccessToken(context.Context) (string, error)
}
type TokenSourceFunc func(context.Context) (string, error)

func (f TokenSourceFunc) AccessToken(ctx context.Context) (string, error) { return f(ctx) }

type Config struct {
	RootPath    string // isolated Dropbox folder; empty means the user's root
	AccountID   string // stable Dropbox account identifier, never a token
	AccessToken string // optional static token for tests or short-lived integrations
	TokenSource TokenSource
	HTTPClient  *http.Client
}

type Client struct {
	cfg  Config
	http *http.Client
}

func New(cfg Config) (*Client, error) {
	root := strings.TrimSpace(cfg.RootPath)
	if strings.Contains(root, "\\") || strings.ContainsRune(root, 0) {
		return nil, errors.New("invalid Dropbox root path")
	}
	for _, s := range strings.Split(strings.Trim(root, "/"), "/") {
		if s == "." || s == ".." {
			return nil, errors.New("invalid Dropbox root path")
		}
	}
	cfg.RootPath = "/" + strings.Trim(root, "/")
	if cfg.RootPath == "/" {
		cfg.RootPath = ""
	}
	if cfg.AccountID == "" {
		return nil, errors.New("missing Dropbox account ID")
	}
	if cfg.TokenSource == nil && cfg.AccessToken == "" {
		return nil, errors.New("missing Dropbox token source")
	}
	h := cfg.HTTPClient
	if h == nil {
		h = http.DefaultClient
	}
	clone := *h
	clone.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	return &Client{cfg: cfg, http: &clone}, nil
}

func (c *Client) Profile() string {
	s := sha256.Sum256([]byte("dropbox|" + c.cfg.RootPath + "|" + c.cfg.AccountID))
	return hex.EncodeToString(s[:])
}

func (c *Client) token(ctx context.Context) (string, error) {
	if c.cfg.TokenSource != nil {
		t, e := c.cfg.TokenSource.AccessToken(ctx)
		if e != nil {
			return "", e
		}
		if t == "" {
			return "", &cloudsync.StoreError{Kind: cloudsync.ErrAuth, Message: "Dropbox token unavailable"}
		}
		return t, nil
	}
	return c.cfg.AccessToken, nil
}

func (c *Client) request(ctx context.Context, endpoint string, arg any, body []byte, content bool) (*http.Response, error) {
	token, err := c.token(ctx)
	if err != nil {
		return nil, err
	}
	base := apiBase
	if content {
		base = contentBase
	}
	var reader io.Reader
	if body != nil {
		reader = bytes.NewReader(body)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+endpoint, reader)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	if content {
		if arg != nil {
			b, e := json.Marshal(arg)
			if e != nil {
				return nil, e
			}
			var ascii strings.Builder
			for _, r := range string(b) {
				if r <= 0x7e {
					ascii.WriteRune(r)
				} else {
					for _, unit := range utf16.Encode([]rune{r}) {
						fmt.Fprintf(&ascii, "\\u%04x", unit)
					}
				}
			}
			req.Header.Set("Dropbox-API-Arg", ascii.String())
		}
		req.Header.Set("Content-Type", "application/octet-stream")
	} else {
		req.Header.Set("Content-Type", "application/json")
		if arg != nil {
			b, e := json.Marshal(arg)
			if e != nil {
				return nil, e
			}
			req.Body = io.NopCloser(bytes.NewReader(b))
			req.ContentLength = int64(len(b))
		}
	}
	resp, err := c.http.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, &cloudsync.StoreError{Kind: cloudsync.ErrRetryableTransport, Message: "Dropbox transport failure"}
	}
	if resp.Request != nil {
		u, _ := url.Parse(base + endpoint)
		if !sameOrigin(u, resp.Request.URL) {
			resp.Body.Close()
			return nil, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "Dropbox redirected across origins"}
		}
	}
	return resp, nil
}
func sameOrigin(a, b *url.URL) bool {
	return strings.EqualFold(a.Scheme, b.Scheme) && strings.EqualFold(a.Host, b.Host)
}

func retryAfter(v string) time.Duration {
	if n, e := time.ParseDuration(strings.TrimSpace(v) + "s"); e == nil && n >= 0 {
		return n
	}
	if t, e := http.ParseTime(v); e == nil {
		d := time.Until(t)
		if d > 0 {
			return d
		}
	}
	return 0
}
func classify(status int, retry string, notFound bool) error {
	k := cloudsync.ErrInvalidResponse
	switch status {
	case 401:
		k = cloudsync.ErrAuth
	case 403:
		k = cloudsync.ErrPermission
	case 404:
		if notFound {
			k = cloudsync.ErrNotFound
		} else {
			k = cloudsync.ErrPermission
		}
	case 409:
		if notFound {
			k = cloudsync.ErrNotFound
		} else {
			k = cloudsync.ErrPreconditionFailed
		}
	case 429:
		k = cloudsync.ErrRateLimit
	case 507:
		k = cloudsync.ErrQuota
	default:
		if status >= 500 {
			k = cloudsync.ErrRetryableTransport
		}
	}
	return &cloudsync.StoreError{Kind: k, Message: "Dropbox API request failed", RetryAfter: retryAfter(retry)}
}
func apiError(resp *http.Response, notFound bool) error {
	e := classify(resp.StatusCode, resp.Header.Get("Retry-After"), notFound)
	if resp.StatusCode == 409 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
		if bytes.Contains(body, []byte("insufficient_space")) {
			e = &cloudsync.StoreError{Kind: cloudsync.ErrQuota, Message: "Dropbox storage is full"}
		}
		if bytes.Contains(body, []byte("too_many_write_operations")) {
			e = &cloudsync.StoreError{Kind: cloudsync.ErrRateLimit, Message: "Dropbox requested fewer writes", RetryAfter: retryAfter(resp.Header.Get("Retry-After"))}
		}
	}
	resp.Body.Close()
	return e
}
func (c *Client) apiRead(ctx context.Context, key string) ([]byte, string, error) {
	arg := map[string]string{"path": c.fullPath(key)}
	resp, err := c.request(ctx, "/files/download", arg, nil, true)
	if err != nil {
		return nil, "", err
	}
	if resp.StatusCode != 200 {
		return nil, "", apiError(resp, true)
	}
	defer resp.Body.Close()
	meta := resp.Header.Get("Dropbox-API-Result")
	var m struct {
		Rev string `json:"rev"`
	}
	if meta == "" || json.Unmarshal([]byte(meta), &m) != nil || m.Rev == "" {
		return nil, "", &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "Dropbox download missing revision"}
	}
	b, err := io.ReadAll(io.LimitReader(resp.Body, cloudsync.MaxEntityBytes+1))
	if err != nil {
		return nil, "", &cloudsync.StoreError{Kind: cloudsync.ErrRetryableTransport, Message: "Dropbox response read failed"}
	}
	if len(b) > cloudsync.MaxEntityBytes {
		return nil, "", &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "Dropbox object exceeds size limit"}
	}
	return b, m.Rev, nil
}
func (c *Client) fullPath(key string) string {
	if c.cfg.RootPath == "" {
		return "/" + strings.TrimLeft(key, "/")
	}
	return path.Join(c.cfg.RootPath, key)
}
func validateKey(key string) bool {
	if key == "" || strings.HasPrefix(key, "/") || strings.Contains(key, "\\") || strings.ContainsRune(key, 0) {
		return false
	}
	for _, s := range strings.Split(key, "/") {
		if s == "" || s == "." || s == ".." {
			return false
		}
	}
	return true
}
func (c *Client) Read(ctx context.Context, key string) ([]byte, string, error) {
	if !validateKey(key) {
		return nil, "", &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "invalid Dropbox key"}
	}
	return c.apiRead(ctx, key)
}

type listArg struct {
	Path                  string `json:"path"`
	Recursive             bool   `json:"recursive"`
	IncludeDeleted        bool   `json:"include_deleted"`
	IncludeMountedFolders bool   `json:"include_mounted_folders"`
}
type continueArg struct {
	Cursor string `json:"cursor"`
}
type listing struct {
	Entries []json.RawMessage `json:"entries"`
	Cursor  string            `json:"cursor"`
	HasMore bool              `json:"has_more"`
}
type fileEntry struct {
	Tag         string `json:".tag"`
	PathLower   string `json:"path_lower"`
	PathDisplay string `json:"path_display"`
	Rev         string `json:"rev"`
}

func (c *Client) listPage(ctx context.Context, cursor string) (listing, error) {
	var endpoint string
	var arg any
	if cursor == "" {
		endpoint = "/files/list_folder"
		arg = listArg{Path: c.cfg.RootPath, Recursive: true, IncludeDeleted: false, IncludeMountedFolders: false}
	} else {
		endpoint = "/files/list_folder/continue"
		arg = continueArg{Cursor: cursor}
	}
	resp, err := c.request(ctx, endpoint, arg, nil, false)
	if err != nil {
		return listing{}, err
	}
	if resp.StatusCode != 200 {
		return listing{}, apiError(resp, false)
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, maxListResponse+1))
	if err != nil {
		return listing{}, &cloudsync.StoreError{Kind: cloudsync.ErrRetryableTransport, Message: "Dropbox listing read failed"}
	}
	if len(b) > maxListResponse {
		return listing{}, &cloudsync.StoreError{Kind: cloudsync.ErrIncompleteList, Message: "Dropbox listing exceeds response limit"}
	}
	var out listing
	if json.Unmarshal(b, &out) != nil || out.Cursor == "" {
		return listing{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "invalid Dropbox listing"}
	}
	return out, nil
}
func (c *Client) List(ctx context.Context, prefix, cursor string) (cloudsync.ChangePage, error) {
	if cursor != "" {
		return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "Dropbox full listing does not accept a sync cursor"}
	}
	if prefix != "" && !validateKey(strings.TrimSuffix(prefix, "/")) {
		return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "invalid Dropbox prefix"}
	}
	page := cloudsync.ChangePage{}
	next := ""
	for {
		batch, err := c.listPage(ctx, next)
		if err != nil {
			return cloudsync.ChangePage{}, err
		}
		for _, raw := range batch.Entries {
			var f fileEntry
			if json.Unmarshal(raw, &f) != nil {
				return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "invalid Dropbox listing entry"}
			}
			if f.Tag != "file" {
				continue
			}
			full := f.PathDisplay
			if full == "" {
				full = f.PathLower
			}
			base := c.cfg.RootPath
			if base != "" && !strings.HasPrefix(strings.ToLower(full), strings.ToLower(base)+"/") {
				return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "Dropbox listing escaped configured folder"}
			}
			rel := full[len(base):]
			rel = strings.TrimPrefix(rel, "/")
			if !strings.HasPrefix(rel, prefix) {
				continue
			}
			if !validateKey(rel) || f.Rev == "" {
				return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "invalid Dropbox file metadata"}
			}
			page.Changes = append(page.Changes, cloudsync.Change{Key: rel, Type: cloudsync.ChangeCreated, Version: f.Rev})
		}
		if !batch.HasMore {
			break
		}
		if batch.Cursor == next {
			return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrIncompleteList, Message: "Dropbox listing cursor did not advance"}
		}
		next = batch.Cursor
	}
	return page, nil
}

type uploadArg struct {
	Path           string `json:"path"`
	Mode           any    `json:"mode"`
	Autorename     bool   `json:"autorename"`
	StrictConflict bool   `json:"strict_conflict"`
}
type addMode struct {
	Tag string `json:".tag"`
}
type updateMode struct {
	Tag    string `json:".tag"`
	Update string `json:"update"`
}

func (c *Client) upload(ctx context.Context, key string, data []byte, version string) (string, error) {
	mode := any(addMode{Tag: "add"})
	if version != "" {
		mode = updateMode{Tag: "update", Update: version}
	}
	arg := uploadArg{Path: c.fullPath(key), Mode: mode, Autorename: false, StrictConflict: true}
	resp, err := c.request(ctx, "/files/upload", arg, data, true)
	if err != nil {
		return "", err
	}
	if resp.StatusCode != 200 {
		return "", apiError(resp, false)
	}
	defer resp.Body.Close()
	var meta struct {
		Rev string `json:"rev"`
	}
	b, e := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if e != nil || json.Unmarshal(b, &meta) != nil || meta.Rev == "" {
		return "", &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "Dropbox upload missing revision"}
	}
	return meta.Rev, nil
}
func (c *Client) Create(ctx context.Context, key string, data []byte) (string, error) {
	if !validateKey(key) {
		return "", &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "invalid Dropbox key"}
	}
	return c.upload(ctx, key, data, "")
}
func (c *Client) Replace(ctx context.Context, key string, data []byte, version string) (string, error) {
	if !validateKey(key) || version == "" {
		return "", &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "invalid Dropbox update"}
	}
	return c.upload(ctx, key, data, version)
}

func (c *Client) Test(ctx context.Context) (cloudsync.Capabilities, error) {
	if err := c.ensureNotesFolder(ctx); err != nil {
		return cloudsync.Capabilities{}, err
	}
	var b [16]byte
	if _, e := rand.Read(b[:]); e != nil {
		return cloudsync.Capabilities{}, e
	}
	key := "notes/.memodump-probe-" + hex.EncodeToString(b[:])
	v, e := c.Create(ctx, key, []byte("probe-v1"))
	if e != nil {
		return cloudsync.Capabilities{}, e
	}
	defer func() {
		arg := map[string]string{"path": c.fullPath(key)}
		r, err := c.request(context.Background(), "/files/delete_v2", arg, nil, false)
		if err == nil {
			r.Body.Close()
		}
	}()
	if _, e = c.Create(ctx, key, []byte("overwrite")); !cloudsync.IsStoreError(e, cloudsync.ErrPreconditionFailed) {
		return cloudsync.Capabilities{}, &cloudsync.StoreError{Kind: cloudsync.ErrUnsupportedCapability, Message: "Dropbox add mode did not reject existing file"}
	}
	updated, e := c.Replace(ctx, key, []byte("probe-v2"), v)
	if e != nil {
		return cloudsync.Capabilities{}, e
	}
	if _, e = c.Replace(ctx, key, []byte("stale"), v); !cloudsync.IsStoreError(e, cloudsync.ErrPreconditionFailed) {
		return cloudsync.Capabilities{}, &cloudsync.StoreError{Kind: cloudsync.ErrUnsupportedCapability, Message: "Dropbox update mode did not reject stale revision"}
	}
	body, current, e := c.Read(ctx, key)
	if e != nil {
		return cloudsync.Capabilities{}, e
	}
	if string(body) != "probe-v2" || current != updated {
		return cloudsync.Capabilities{}, &cloudsync.StoreError{Kind: cloudsync.ErrUnsupportedCapability, Message: "Dropbox conditional update is not readable"}
	}
	if _, e = c.List(ctx, "notes/", ""); e != nil {
		return cloudsync.Capabilities{}, e
	}
	return cloudsync.Capabilities{ConditionalWrites: true, PagedListing: true}, nil
}

func (c *Client) ensureNotesFolder(ctx context.Context) error {
	arg := map[string]any{"path": c.fullPath("notes"), "autorename": false}
	r, err := c.request(ctx, "/files/create_folder_v2", arg, nil, false)
	if err != nil {
		return err
	}
	if r.StatusCode == 200 {
		r.Body.Close()
		return nil
	}
	if r.StatusCode != 409 {
		return apiError(r, false)
	}
	r.Body.Close()
	r, err = c.request(ctx, "/files/get_metadata", map[string]string{"path": c.fullPath("notes")}, nil, false)
	if err != nil {
		return err
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return apiError(r, true)
	}
	var meta struct {
		Tag string `json:".tag"`
	}
	b, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil || json.Unmarshal(b, &meta) != nil || meta.Tag != "folder" {
		return &cloudsync.StoreError{Kind: cloudsync.ErrUnsupportedCapability, Message: "Dropbox notes path is not a folder"}
	}
	return nil
}

var _ cloudsync.RemoteStore = (*Client)(nil)
