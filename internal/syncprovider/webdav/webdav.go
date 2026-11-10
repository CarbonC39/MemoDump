// Package webdav implements a conditional-write RemoteStore over WebDAV.
package webdav

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/xml"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	"memodump/internal/cloudsync"
)

const maxListResponse = 8 << 20

type Config struct {
	Endpoint   string // WebDAV collection URL; may include a path.
	Username   string
	Password   string
	HTTPClient *http.Client
}

type Client struct {
	cfg  Config
	base *url.URL
	http *http.Client
}

func New(cfg Config) (*Client, error) {
	u, err := url.Parse(strings.TrimSpace(cfg.Endpoint))
	if err != nil || u.Host == "" || (u.Scheme != "https" && u.Scheme != "http") || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return nil, errors.New("invalid WebDAV endpoint")
	}
	if u.Scheme == "http" && !loopback(u.Hostname()) {
		return nil, errors.New("WebDAV HTTP is only allowed for localhost/loopback")
	}
	if strings.Contains(u.Path, "..") || strings.Contains(u.Path, "\\") {
		return nil, errors.New("invalid WebDAV endpoint path")
	}
	u.Path = strings.TrimRight(u.Path, "/") + "/"
	client := cfg.HTTPClient
	if client == nil {
		client = http.DefaultClient
	}
	clone := *client
	// Never forward credentials through redirects, including same-origin redirects
	// that can change the collection scope.
	clone.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	return &Client{cfg: cfg, base: u, http: &clone}, nil
}

func loopback(host string) bool {
	if strings.EqualFold(host, "localhost") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

func (c *Client) Profile() string {
	sum := sha256.Sum256([]byte("webdav|" + c.base.String() + "|" + c.cfg.Username))
	return hex.EncodeToString(sum[:])
}

func validateKey(key string) error {
	if key == "" || strings.HasPrefix(key, "/") || strings.Contains(key, "\\") {
		return errors.New("invalid remote key")
	}
	for _, s := range strings.Split(key, "/") {
		if s == "" || s == "." || s == ".." || strings.ContainsAny(s, "\x00\r\n") {
			return errors.New("invalid remote key")
		}
	}
	return nil
}

func (c *Client) urlFor(key string) (*url.URL, error) {
	if key != "" {
		if err := validateKey(strings.TrimSuffix(key, "/")); err != nil {
			return nil, err
		}
	}
	u := *c.base
	if key != "" {
		parts := strings.Split(key, "/")
		escaped := make([]string, len(parts))
		for i, s := range parts {
			escaped[i] = url.PathEscape(s)
		}
		u.Path += strings.Join(parts, "/")
		u.RawPath = strings.TrimRight(c.base.EscapedPath(), "/") + "/" + strings.Join(escaped, "/")
	}
	return &u, nil
}

func (c *Client) request(ctx context.Context, method, key string, body io.Reader, headers map[string]string) (*http.Response, error) {
	u, err := c.urlFor(key)
	if err != nil {
		return nil, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "invalid WebDAV key"}
	}
	req, err := http.NewRequestWithContext(ctx, method, u.String(), body)
	if err != nil {
		return nil, err
	}
	req.SetBasicAuth(c.cfg.Username, c.cfg.Password)
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	resp, err := c.http.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, &cloudsync.StoreError{Kind: cloudsync.ErrRetryableTransport, Message: "WebDAV transport failure"}
	}
	if resp.Request != nil && !sameOrigin(c.base, resp.Request.URL) {
		resp.Body.Close()
		return nil, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "WebDAV redirected across origins"}
	}
	return resp, nil
}

func sameOrigin(a, b *url.URL) bool {
	return strings.EqualFold(a.Scheme, b.Scheme) && strings.EqualFold(a.Host, b.Host)
}

func classify(status int, retry string) error {
	kind := cloudsync.ErrInvalidResponse
	switch status {
	case 401:
		kind = cloudsync.ErrAuth
	case 403:
		kind = cloudsync.ErrPermission
	case 404:
		kind = cloudsync.ErrNotFound
	case 409:
		kind = cloudsync.ErrPreconditionFailed
	case 412:
		kind = cloudsync.ErrPreconditionFailed
	case 429:
		kind = cloudsync.ErrRateLimit
	case 507:
		kind = cloudsync.ErrQuota
	default:
		if status >= 500 {
			kind = cloudsync.ErrRetryableTransport
		}
	}
	e := &cloudsync.StoreError{Kind: kind, Message: "WebDAV request failed"}
	if kind == cloudsync.ErrRateLimit {
		if n, err := time.ParseDuration(strings.TrimSpace(retry) + "s"); err == nil {
			e.RetryAfter = n
		} else if t, err := http.ParseTime(retry); err == nil {
			e.RetryAfter = time.Until(t)
			if e.RetryAfter < 0 {
				e.RetryAfter = 0
			}
		}
	}
	return e
}

func responseVersion(resp *http.Response) string {
	e := strings.TrimSpace(resp.Header.Get("ETag"))
	if e == "" || strings.HasPrefix(strings.ToUpper(e), "W/") {
		return ""
	}
	return strings.Trim(e, `"`)
}

func (c *Client) read(ctx context.Context, key string) ([]byte, string, error) {
	for attempt := 0; attempt < 2; attempt++ {
		resp, err := c.request(ctx, http.MethodGet, key, nil, nil)
		if err != nil {
			return nil, "", err
		}
		if resp.StatusCode != 200 {
			resp.Body.Close()
			return nil, "", classify(resp.StatusCode, resp.Header.Get("Retry-After"))
		}
		v := responseVersion(resp)
		if v == "" {
			weak := strings.HasPrefix(strings.ToUpper(strings.TrimSpace(resp.Header.Get("ETag"))), "W/")
			resp.Body.Close()
			if weak && attempt == 0 {
				timer := time.NewTimer(1100 * time.Millisecond)
				select {
				case <-ctx.Done():
					timer.Stop()
					return nil, "", ctx.Err()
				case <-timer.C:
					continue
				}
			}
			return nil, "", &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "WebDAV response missing strong ETag"}
		}
		b, err := io.ReadAll(io.LimitReader(resp.Body, cloudsync.MaxEntityBytes+1))
		resp.Body.Close()
		if err != nil {
			return nil, "", &cloudsync.StoreError{Kind: cloudsync.ErrRetryableTransport, Message: "WebDAV response read failed"}
		}
		if len(b) > cloudsync.MaxEntityBytes {
			return nil, "", &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "WebDAV object exceeds size limit"}
		}
		return b, v, nil
	}
	return nil, "", &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "WebDAV response missing strong ETag"}
}
func (c *Client) Read(ctx context.Context, key string) ([]byte, string, error) {
	return c.read(ctx, key)
}

type davMultistatus struct {
	Responses []davResponse `xml:"response"`
}
type davResponse struct {
	Href      string        `xml:"href"`
	Propstats []davPropstat `xml:"propstat"`
}
type davPropstat struct {
	Status string  `xml:"status"`
	Prop   davProp `xml:"prop"`
}
type davProp struct {
	ETag         string `xml:"getetag"`
	ResourceType struct {
		Collection *struct{} `xml:"collection"`
	} `xml:"resourcetype"`
}

func (c *Client) List(ctx context.Context, prefix, cursor string) (cloudsync.ChangePage, error) {
	if cursor != "" {
		return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "WebDAV full listing does not accept a cursor"}
	}
	if prefix != "" {
		if err := validateKey(strings.TrimSuffix(prefix, "/")); err != nil {
			return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "invalid WebDAV prefix"}
		}
		if !strings.HasSuffix(prefix, "/") {
			return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "WebDAV prefix must name a collection"}
		}
	}
	resp, err := c.request(ctx, "PROPFIND", prefix, nil, map[string]string{"Depth": "1", "Content-Type": "application/xml; charset=utf-8"})
	if err != nil {
		return cloudsync.ChangePage{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 207 && resp.StatusCode != 200 {
		return cloudsync.ChangePage{}, classify(resp.StatusCode, resp.Header.Get("Retry-After"))
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxListResponse+1))
	if err != nil {
		return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrRetryableTransport, Message: "WebDAV listing read failed"}
	}
	if len(data) > maxListResponse {
		return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrIncompleteList, Message: "WebDAV listing exceeds response limit"}
	}
	var ms davMultistatus
	dec := xml.NewDecoder(bytes.NewReader(data))
	dec.Strict = true
	if err := dec.Decode(&ms); err != nil {
		return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "invalid WebDAV XML listing"}
	}
	page := cloudsync.ChangePage{}
	baseURL, _ := c.urlFor("")
	target, _ := c.urlFor(prefix)
	collectionPath := strings.TrimRight(target.Path, "/")
	for _, r := range ms.Responses {
		if r.Href == "" {
			return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "WebDAV listing entry missing href"}
		}
		href, err := url.Parse(r.Href)
		if err != nil {
			return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "invalid WebDAV href"}
		}
		if href.IsAbs() && !sameOrigin(baseURL, href) {
			return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "WebDAV listing escaped endpoint"}
		}
		decoded, err := url.PathUnescape(href.EscapedPath())
		if err != nil || strings.Contains(decoded, "\\") || hasDotDot(decoded) {
			return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "unsafe WebDAV href"}
		}
		if decoded == collectionPath || decoded == collectionPath+"/" {
			continue
		}
		if !strings.HasPrefix(decoded, collectionPath+"/") {
			return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "WebDAV listing escaped collection"}
		}
		rel := strings.TrimPrefix(decoded, collectionPath+"/")
		if rel == "" || strings.Contains(rel, "/") {
			continue
		}
		for _, ps := range r.Propstats {
			if ps.Status != "" && !strings.Contains(ps.Status, " 200 ") {
				continue
			}
			if ps.Prop.ResourceType.Collection != nil {
				rel = ""
				break
			}
			etag := strings.TrimSpace(ps.Prop.ETag)
			if etag != "" {
				if strings.HasPrefix(strings.ToUpper(etag), "W/") {
					return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "weak WebDAV ETag"}
				}
				page.Changes = append(page.Changes, cloudsync.Change{Key: prefix + rel, Type: cloudsync.ChangeCreated, Version: strings.Trim(etag, `"`)})
				rel = ""
				break
			}
		}
		if rel != "" {
			return cloudsync.ChangePage{}, &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "WebDAV listing entry missing strong ETag"}
		}
	}
	return page, nil
}
func hasDotDot(p string) bool {
	for _, s := range strings.Split(p, "/") {
		if s == ".." {
			return true
		}
	}
	return false
}

func (c *Client) put(ctx context.Context, key string, data []byte, condition string) (string, error) {
	headers := map[string]string{"Content-Type": "application/octet-stream"}
	if condition == "*" {
		headers["If-None-Match"] = "*"
	} else if condition != "" {
		headers["If-Match"] = `"` + strings.Trim(condition, `"`) + `"`
	}
	resp, err := c.request(ctx, http.MethodPut, key, bytes.NewReader(data), headers)
	if err != nil {
		return "", err
	}
	resp.Body.Close()
	if resp.StatusCode != 200 && resp.StatusCode != 201 && resp.StatusCode != 204 {
		return "", classify(resp.StatusCode, resp.Header.Get("Retry-After"))
	}
	if v := responseVersion(resp); v != "" {
		return v, nil
	}
	_, v, err := c.read(ctx, key)
	return v, err
}
func (c *Client) Create(ctx context.Context, key string, data []byte) (string, error) {
	return c.put(ctx, key, data, "*")
}
func (c *Client) Replace(ctx context.Context, key string, data []byte, version string) (string, error) {
	if version == "" {
		return "", &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "missing WebDAV version"}
	}
	return c.put(ctx, key, data, version)
}

func (c *Client) Test(ctx context.Context) (cloudsync.Capabilities, error) {
	if err := c.ensureCollection(ctx, ""); err != nil {
		return cloudsync.Capabilities{}, err
	}
	if err := c.ensureCollection(ctx, "notes"); err != nil {
		return cloudsync.Capabilities{}, err
	}
	var nonce [16]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		return cloudsync.Capabilities{}, err
	}
	key := "notes/.memodump-probe-" + hex.EncodeToString(nonce[:])
	ver, err := c.Create(ctx, key, []byte("probe-v1"))
	if err != nil {
		return cloudsync.Capabilities{}, err
	}
	defer func() {
		r, _ := c.request(context.Background(), http.MethodDelete, key, nil, nil)
		if r != nil {
			r.Body.Close()
		}
	}()
	if _, err := c.Create(ctx, key, []byte("probe-overwrite")); !cloudsync.IsStoreError(err, cloudsync.ErrPreconditionFailed) {
		return cloudsync.Capabilities{}, &cloudsync.StoreError{Kind: cloudsync.ErrUnsupportedCapability, Message: "WebDAV server ignores If-None-Match"}
	}
	if _, err := c.Replace(ctx, key, []byte("probe-stale"), ver+"-stale"); !cloudsync.IsStoreError(err, cloudsync.ErrPreconditionFailed) {
		return cloudsync.Capabilities{}, &cloudsync.StoreError{Kind: cloudsync.ErrUnsupportedCapability, Message: "WebDAV server ignores If-Match"}
	}
	body, _, err := c.Read(ctx, key)
	if err != nil {
		return cloudsync.Capabilities{}, err
	}
	if string(body) != "probe-v1" {
		return cloudsync.Capabilities{}, &cloudsync.StoreError{Kind: cloudsync.ErrUnsupportedCapability, Message: "WebDAV conditional write changed probe data"}
	}
	updated, err := c.Replace(ctx, key, []byte("probe-v2"), ver)
	if err != nil {
		return cloudsync.Capabilities{}, err
	}
	if updated == ver {
		return cloudsync.Capabilities{}, &cloudsync.StoreError{Kind: cloudsync.ErrUnsupportedCapability, Message: "WebDAV conditional update did not change the object version"}
	}
	body, current, err := c.Read(ctx, key)
	if err != nil {
		return cloudsync.Capabilities{}, err
	}
	if string(body) != "probe-v2" || current != updated {
		return cloudsync.Capabilities{}, &cloudsync.StoreError{Kind: cloudsync.ErrUnsupportedCapability, Message: "WebDAV conditional update is not readable"}
	}
	if _, err := c.List(ctx, "notes/", ""); err != nil {
		return cloudsync.Capabilities{}, err
	}
	return cloudsync.Capabilities{ConditionalWrites: true, PagedListing: false}, nil
}

func (c *Client) ensureCollection(ctx context.Context, key string) error {
	resp, err := c.request(ctx, "MKCOL", key, nil, nil)
	if err != nil {
		return err
	}
	status := resp.StatusCode
	resp.Body.Close()
	if status == 201 || status == 204 {
		return nil
	}
	if status != 405 && status != 301 && status != 409 {
		return classify(status, resp.Header.Get("Retry-After"))
	}
	checkKey := key
	if checkKey != "" {
		checkKey += "/"
	}
	resp, err = c.request(ctx, "PROPFIND", checkKey, nil, map[string]string{"Depth": "0", "Content-Type": "application/xml"})
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxListResponse+1))
	if err != nil || len(body) > maxListResponse || (resp.StatusCode != 207 && resp.StatusCode != 200) {
		return &cloudsync.StoreError{Kind: cloudsync.ErrUnsupportedCapability, Message: "WebDAV collection is unavailable"}
	}
	var ms davMultistatus
	if xml.Unmarshal(body, &ms) != nil || len(ms.Responses) == 0 {
		return &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "invalid WebDAV collection response"}
	}
	for _, p := range ms.Responses[0].Propstats {
		if p.Prop.ResourceType.Collection != nil {
			return nil
		}
	}
	return &cloudsync.StoreError{Kind: cloudsync.ErrUnsupportedCapability, Message: "WebDAV path is not a collection"}
}

var _ cloudsync.RemoteStore = (*Client)(nil)
