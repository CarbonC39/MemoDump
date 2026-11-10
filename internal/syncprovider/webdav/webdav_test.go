package webdav

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"sort"
	"strings"
	"testing"

	"memodump/internal/cloudsync"
)

type fakeDAV struct {
	objects    map[string][]byte
	etags      map[string]string
	seq        int
	ignore     bool
	stableETag bool
	weakFirst  bool
	weakAlways bool
	getCount   map[string]int
	calls      []string
}
type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func (d *fakeDAV) transport() *http.Client {
	return &http.Client{Transport: roundTripFunc(d.roundTrip)}
}
func (d *fakeDAV) roundTrip(req *http.Request) (*http.Response, error) {
	d.calls = append(d.calls, req.Method+" "+req.URL.Path)
	status := 200
	headers := http.Header{}
	var body string
	key := strings.TrimPrefix(req.URL.Path, "/vault/")
	key = strings.TrimSuffix(key, "/")
	switch req.Method {
	case "MKCOL":
		if key == "" {
			status = 405
			body = d.multistatus("", true)
		} else {
			status = 201
		}
	case "PROPFIND":
		if key == "" || key == "notes" {
			status = 207
			body = d.multistatus(key, true)
		} else {
			status = 207
			body = d.multistatus(key, false)
		}
	case "PUT":
		data, _ := io.ReadAll(req.Body)
		if !d.ignore {
			if req.Header.Get("If-None-Match") == "*" && d.objects[key] != nil {
				status = 412
				break
			}
			if match := req.Header.Get("If-Match"); match != "" && match != `"`+d.etags[key]+`"` {
				status = 412
				break
			}
			if req.Header.Get("If-Match") != "" && d.objects[key] == nil {
				status = 412
				break
			}
		}
		d.seq++
		d.objects[key] = data
		if d.stableETag {
			d.etags[key] = "same"
		} else {
			d.etags[key] = fmt.Sprintf("e%d", d.seq)
		}
		headers.Set("ETag", `"`+d.etags[key]+`"`)
		status = 201
	case "GET":
		data, ok := d.objects[key]
		if !ok {
			status = 404
			break
		}
		if d.getCount == nil {
			d.getCount = map[string]int{}
		}
		d.getCount[key]++
		etag := `"` + d.etags[key] + `"`
		if d.weakAlways || d.weakFirst && d.getCount[key] == 1 {
			etag = "W/" + etag
		}
		headers.Set("ETag", etag)
		return fakeDAVResponse(req, 200, headers, string(data)), nil
	case "DELETE":
		delete(d.objects, key)
		delete(d.etags, key)
		status = 204
	default:
		status = 405
	}
	return fakeDAVResponse(req, status, headers, body), nil
}
func (d *fakeDAV) multistatus(key string, collection bool) string {
	href := "/vault/"
	if key != "" {
		href += "notes/"
	}
	entry := `<d:response><d:href>` + href + `</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`
	if collection && key == "notes" {
		var keys []string
		for k := range d.objects {
			if strings.HasPrefix(k, "notes/") && !strings.Contains(strings.TrimPrefix(k, "notes/"), "/") {
				keys = append(keys, k)
			}
		}
		sort.Strings(keys)
		for _, k := range keys {
			entry += `<d:response><d:href>/vault/` + k + `</d:href><d:propstat><d:prop><d:getetag>"` + d.etags[k] + `"</d:getetag></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`
		}
	}
	return `<d:multistatus xmlns:d="DAV:">` + entry + `</d:multistatus>`
}
func fakeDAVResponse(req *http.Request, status int, h http.Header, b string) *http.Response {
	return &http.Response{StatusCode: status, Header: h, Body: io.NopCloser(strings.NewReader(b)), Request: req}
}

func newFakeClient(t *testing.T, d *fakeDAV) *Client {
	t.Helper()
	c, e := New(Config{Endpoint: "https://dav.example/vault", Username: "user", Password: "pass", HTTPClient: d.transport()})
	if e != nil {
		t.Fatal(e)
	}
	return c
}

func TestConditionalWritesAndFullListing(t *testing.T) {
	d := &fakeDAV{objects: map[string][]byte{}, etags: map[string]string{}}
	c := newFakeClient(t, d)
	caps, e := c.Test(context.Background())
	if e != nil {
		t.Fatal(e)
	}
	if !caps.ConditionalWrites {
		t.Fatalf("caps=%+v", caps)
	}
	ver, e := c.Create(context.Background(), "notes/a.json", []byte("a"))
	if e != nil {
		t.Fatal(e)
	}
	if _, e = c.Create(context.Background(), "notes/a.json", []byte("overwrite")); e == nil {
		t.Fatal("create overwrote existing note")
	}
	if _, e = c.Replace(context.Background(), "notes/a.json", []byte("stale"), ver+"x"); e == nil {
		t.Fatal("replace accepted stale ETag")
	}
	got, readVersion, e := c.Read(context.Background(), "notes/a.json")
	if e != nil || string(got) != "a" || readVersion != ver {
		t.Fatalf("read=(%q,%q,%v)", got, readVersion, e)
	}
	page, e := c.List(context.Background(), "notes/", "")
	if e != nil {
		t.Fatal(e)
	}
	if len(page.Changes) != 1 || page.Changes[0].Key != "notes/a.json" {
		t.Fatalf("page=%+v", page)
	}
}

func TestWebDAVRejectsIgnoredConditionalWrites(t *testing.T) {
	d := &fakeDAV{objects: map[string][]byte{}, etags: map[string]string{}, ignore: true}
	c := newFakeClient(t, d)
	_, e := c.Test(context.Background())
	if e == nil {
		t.Fatal("expected unsupported capability")
	}
}

func TestWebDAVRejectsUnchangedVersionAfterConditionalUpdate(t *testing.T) {
	d := &fakeDAV{objects: map[string][]byte{}, etags: map[string]string{}, stableETag: true}
	c := newFakeClient(t, d)
	_, err := c.Test(context.Background())
	if !cloudsync.IsStoreError(err, cloudsync.ErrUnsupportedCapability) {
		t.Fatalf("expected unsupported capability for unchanged ETag, got %v", err)
	}
	for key := range d.objects {
		if strings.Contains(key, ".memodump-probe-") {
			t.Fatalf("probe object was not cleaned up: %q", key)
		}
	}
}

func TestWebDAVReadRetriesWeakETagOnce(t *testing.T) {
	d := &fakeDAV{
		objects:   map[string][]byte{"notes/a": []byte("latest")},
		etags:     map[string]string{"notes/a": "e1"},
		weakFirst: true,
	}
	c := newFakeClient(t, d)
	body, version, err := c.Read(context.Background(), "notes/a")
	if err != nil || string(body) != "latest" || version != "e1" || d.getCount["notes/a"] != 2 {
		t.Fatalf("weak-to-strong read = (%q, %q, %v), requests=%d", body, version, err, d.getCount["notes/a"])
	}
	d.weakAlways = true
	d.getCount["notes/a"] = 0
	_, _, err = c.Read(context.Background(), "notes/a")
	if !cloudsync.IsStoreError(err, cloudsync.ErrInvalidResponse) || d.getCount["notes/a"] != 2 {
		t.Fatalf("permanently weak ETag should fail after one retry, err=%v requests=%d", err, d.getCount["notes/a"])
	}
}

func TestEndpointAndKeyValidation(t *testing.T) {
	for _, endpoint := range []string{"http://example.com/dav", "https://user:pw@example.com/dav", "https://example.com/dav?x=1"} {
		if _, e := New(Config{Endpoint: endpoint}); e == nil {
			t.Fatalf("accepted %q", endpoint)
		}
	}
	if _, e := New(Config{Endpoint: "http://127.0.0.1:8888/dav"}); e != nil {
		t.Fatal(e)
	}
	if _, _, e := newFakeClient(t, &fakeDAV{}).Read(context.Background(), "../outside"); e == nil {
		t.Fatal("accepted traversal")
	}
}
