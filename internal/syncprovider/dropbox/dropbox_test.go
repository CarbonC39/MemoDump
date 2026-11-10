package dropbox

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"sort"
	"strings"
	"testing"

	"memodump/internal/cloudsync"
)

type fakeFile struct {
	data []byte
	rev  string
}
type fakeDropbox struct {
	files    map[string]fakeFile
	seq      int
	pageSize int
	calls    []string
}
type rtFunc func(*http.Request) (*http.Response, error)

func (f rtFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func (d *fakeDropbox) client() *http.Client                        { return &http.Client{Transport: rtFunc(d.roundTrip)} }
func (d *fakeDropbox) response(req *http.Request, status int, body string, headers http.Header) *http.Response {
	if headers == nil {
		headers = http.Header{}
	}
	return &http.Response{StatusCode: status, Header: headers, Body: io.NopCloser(strings.NewReader(body)), Request: req}
}
func (d *fakeDropbox) roundTrip(req *http.Request) (*http.Response, error) {
	d.calls = append(d.calls, req.URL.Path)
	arg := req.Header.Get("Dropbox-API-Arg")
	var a map[string]any
	if arg != "" {
		_ = json.Unmarshal([]byte(arg), &a)
	} else if req.Body != nil {
		_ = json.NewDecoder(req.Body).Decode(&a)
	}
	pathValue, _ := a["path"].(string)
	switch req.URL.Path {
	case "/2/files/create_folder_v2":
		return d.response(req, 200, `{"metadata":{".tag":"folder"}}`, nil), nil
	case "/2/files/get_metadata":
		return d.response(req, 200, `{".tag":"folder"}`, nil), nil
	case "/2/files/upload":
		var full struct {
			Mode       map[string]any `json:"mode"`
			Path       string         `json:"path"`
			Autorename bool           `json:"autorename"`
			Strict     bool           `json:"strict_conflict"`
		}
		_ = json.Unmarshal([]byte(arg), &full)
		if req.Header.Get("Dropbox-API-Arg") == "" || full.Autorename || !full.Strict {
			return d.response(req, 400, `{}`, nil), nil
		}
		current, exists := d.files[full.Path]
		tag, _ := full.Mode[".tag"].(string)
		if tag == "add" && exists {
			return d.response(req, 409, `{}`, nil), nil
		}
		if tag == "update" {
			rev, _ := full.Mode["update"].(string)
			if !regexp.MustCompile(`^[0-9a-f]{9,}$`).MatchString(rev) {
				return d.response(req, 400, `{}`, nil), nil
			}
		}
		if tag == "update" && (!exists || full.Mode["update"] != current.rev) {
			return d.response(req, 409, `{}`, nil), nil
		}
		b, _ := io.ReadAll(req.Body)
		d.seq++
		rev := fmt.Sprintf("%09x", d.seq)
		d.files[full.Path] = fakeFile{data: b, rev: rev}
		body, _ := json.Marshal(map[string]string{"rev": rev})
		return d.response(req, 200, string(body), nil), nil
	case "/2/files/download":
		f, ok := d.files[pathValue]
		if !ok {
			return d.response(req, 409, `{"error_summary":"path/not_found/"}`, nil), nil
		}
		h := http.Header{"Dropbox-Api-Result": []string{fmt.Sprintf(`{"rev":%q}`, f.rev)}}
		return d.response(req, 200, string(f.data), h), nil
	case "/2/files/list_folder", "/2/files/list_folder/continue":
		var keys []string
		for k := range d.files {
			if strings.HasPrefix(k, "/vault/") {
				keys = append(keys, k)
			}
		}
		sort.Strings(keys)
		start := 0
		if req.URL.Path == "/2/files/list_folder/continue" {
			cursor, _ := a["cursor"].(string)
			_, _ = fmt.Sscanf(cursor, "page-%d", &start)
		}
		end := len(keys)
		if d.pageSize > 0 && end-start > d.pageSize {
			end = start + d.pageSize
		}
		entries := []map[string]string{}
		for _, k := range keys[start:end] {
			f := d.files[k]
			entries = append(entries, map[string]string{".tag": "file", "path_display": k, "path_lower": strings.ToLower(k), "rev": f.rev})
		}
		cursor := fmt.Sprintf("page-%d", end)
		result := map[string]any{"entries": entries, "cursor": cursor, "has_more": end < len(keys)}
		b, _ := json.Marshal(result)
		return d.response(req, 200, string(b), nil), nil
	case "/2/files/delete_v2":
		delete(d.files, pathValue)
		return d.response(req, 200, `{}`, nil), nil
	default:
		return d.response(req, 404, `{}`, nil), nil
	}
}

func newClient(t *testing.T, d *fakeDropbox) *Client {
	t.Helper()
	c, e := New(Config{RootPath: "/vault", AccountID: "dbid:account", TokenSource: TokenSourceFunc(func(context.Context) (string, error) { return "token", nil }), HTTPClient: d.client()})
	if e != nil {
		t.Fatal(e)
	}
	return c
}

func TestDropboxConditionalWritesAndPagedListing(t *testing.T) {
	d := &fakeDropbox{files: map[string]fakeFile{}, pageSize: 1}
	c := newClient(t, d)
	caps, e := c.Test(context.Background())
	if e != nil {
		t.Fatal(e)
	}
	if !caps.ConditionalWrites || !caps.PagedListing {
		t.Fatalf("caps=%+v", caps)
	}
	if len(d.files) != 0 {
		t.Fatal("probe file was not removed")
	}
	v, e := c.Create(context.Background(), "notes/a.json", []byte("one"))
	if e != nil {
		t.Fatal(e)
	}
	if _, e = c.Create(context.Background(), "notes/a.json", []byte("overwrite")); e == nil {
		t.Fatal("add overwrote existing file")
	}
	if _, e = c.Replace(context.Background(), "notes/a.json", []byte("stale"), "000000000"); e == nil {
		t.Fatal("update accepted stale revision")
	}
	if _, e = c.Create(context.Background(), "notes/b.json", []byte("two")); e != nil {
		t.Fatal(e)
	}
	page, e := c.List(context.Background(), "notes/", "")
	if e != nil {
		t.Fatal(e)
	}
	if len(page.Changes) != 2 {
		t.Fatalf("got %d listing entries: %+v", len(page.Changes), page)
	}
	body, rev, e := c.Read(context.Background(), "notes/a.json")
	if e != nil || string(body) != "one" || rev != v {
		t.Fatalf("read=(%q,%q,%v)", body, rev, e)
	}
}

func TestDropboxProfileAndValidation(t *testing.T) {
	d := &fakeDropbox{files: map[string]fakeFile{}}
	c := newClient(t, d)
	if c.Profile() == "" || c.Profile() == "token" {
		t.Fatal("profile should be a stable hash")
	}
	if _, e := New(Config{RootPath: "/../escape", AccountID: "a", AccessToken: "token"}); e == nil {
		t.Fatal("accepted traversal")
	}
	if _, _, e := c.Read(context.Background(), "../escape"); e == nil {
		t.Fatal("accepted traversal key")
	}
}

func TestDropboxContextCancellationAndRateLimit(t *testing.T) {
	d := &fakeDropbox{files: map[string]fakeFile{}}
	c := newClient(t, d)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, _, e := c.Read(ctx, "notes/a"); e == nil {
		t.Fatal("expected canceled request")
	}
	limited := &Client{cfg: Config{AccessToken: "t", AccountID: "a"}, http: &http.Client{Transport: rtFunc(func(req *http.Request) (*http.Response, error) {
		return d.response(req, 429, `{}`, http.Header{"Retry-After": []string{"12"}}), nil
	})}}
	_, e := limited.List(context.Background(), "notes/", "")
	if !cloudsync.IsStoreError(e, cloudsync.ErrRateLimit) {
		t.Fatalf("error=%v", e)
	}
	var se *cloudsync.StoreError
	if !errors.As(e, &se) || se.RetryAfter.Seconds() != 12 {
		t.Fatalf("retry error=%v", e)
	}
}
