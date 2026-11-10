package webdav

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"memodump/internal/cloudsync"
)

// Opt in with MEMODUMP_WEBDAV_TEST_URL (collection root),
// MEMODUMP_WEBDAV_TEST_USERNAME, and MEMODUMP_WEBDAV_TEST_PASSWORD.
func TestLiveWebDAVConditionalStore(t *testing.T) {
	endpoint := strings.TrimSpace(os.Getenv("MEMODUMP_WEBDAV_TEST_URL"))
	if endpoint == "" {
		t.Skip("set MEMODUMP_WEBDAV_TEST_URL to run against a live WebDAV server")
	}
	username, password := os.Getenv("MEMODUMP_WEBDAV_TEST_USERNAME"), os.Getenv("MEMODUMP_WEBDAV_TEST_PASSWORD")
	namespace := fmt.Sprintf("live-%d", time.Now().UnixNano())
	u, err := url.Parse(endpoint)
	if err != nil {
		t.Fatal(err)
	}
	u.Path = strings.TrimRight(u.Path, "/") + "/" + namespace
	c, err := New(Config{Endpoint: u.String(), Username: username, Password: password})
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	caps, err := c.Test(ctx)
	if err != nil {
		t.Fatalf("live capability probe failed: %v", err)
	}
	if !caps.ConditionalWrites || caps.PagedListing {
		t.Fatalf("unexpected capabilities: %+v", caps)
	}

	key := "notes/live-integration.json"
	defer func() {
		for _, cleanupKey := range []string{key, "notes", ""} {
			r, e := c.request(context.Background(), http.MethodDelete, cleanupKey, nil, nil)
			if e == nil {
				r.Body.Close()
				if r.StatusCode < 200 || r.StatusCode >= 300 && r.StatusCode != http.StatusNotFound {
					t.Errorf("cleanup DELETE %q returned %d", cleanupKey, r.StatusCode)
				}
			}
		}
	}()

	version, err := c.Create(ctx, key, []byte(`{"state":"first"}`))
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if _, err := c.Create(ctx, key, []byte(`{"state":"overwrite"}`)); !cloudsync.IsStoreError(err, cloudsync.ErrPreconditionFailed) {
		t.Fatalf("duplicate create should be rejected as precondition failure, got %v", err)
	}
	if _, err := c.Replace(ctx, key, []byte(`{"state":"stale"}`), version+"-stale"); !cloudsync.IsStoreError(err, cloudsync.ErrPreconditionFailed) {
		t.Fatalf("stale update should be rejected as precondition failure, got %v", err)
	}
	updatedVersion, err := c.Replace(ctx, key, []byte(`{"state":"updated"}`), version)
	if err != nil {
		t.Fatalf("conditional update: %v", err)
	}
	body, gotVersion, err := c.Read(ctx, key)
	if err != nil || string(body) != `{"state":"updated"}` || gotVersion != updatedVersion {
		t.Fatalf("read after update = (%q, %q, %v)", body, gotVersion, err)
	}
	page, err := c.List(ctx, "notes/", "")
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	found := false
	for _, change := range page.Changes {
		if change.Key == key && change.Version == updatedVersion && change.Type == cloudsync.ChangeCreated {
			found = true
		}
	}
	if !found {
		t.Fatalf("list did not return updated object %q at version %q: %+v", key, updatedVersion, page)
	}
}
