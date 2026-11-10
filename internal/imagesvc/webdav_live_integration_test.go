package imagesvc

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// Opt in with MEMODUMP_WEBDAV_TEST_URL, MEMODUMP_WEBDAV_TEST_PUBLIC_URL,
// MEMODUMP_WEBDAV_TEST_USERNAME, and MEMODUMP_WEBDAV_TEST_PASSWORD.
func TestLiveWebDAVImageProbeAndUpload(t *testing.T) {
	endpoint := strings.TrimSpace(os.Getenv("MEMODUMP_WEBDAV_TEST_URL"))
	publicURL := strings.TrimSpace(os.Getenv("MEMODUMP_WEBDAV_TEST_PUBLIC_URL"))
	if endpoint == "" || publicURL == "" {
		t.Skip("set MEMODUMP_WEBDAV_TEST_URL and MEMODUMP_WEBDAV_TEST_PUBLIC_URL to run against live WebDAV")
	}
	cfg := imageS3Config{
		Provider: "webdav", Endpoint: endpoint, PublicBaseURL: publicURL,
		Username: os.Getenv("MEMODUMP_WEBDAV_TEST_USERNAME"), Password: os.Getenv("MEMODUMP_WEBDAV_TEST_PASSWORD"),
		Prefix: fmt.Sprintf("live-images-%d", time.Now().UnixNano()),
	}

	if _, err := testWebDAVImageConfig(cfg); err != nil {
		t.Fatalf("live WebDAV image probe failed: %v", err)
	}

	data := []byte("live WebDAV image integration payload")
	key := imageHash(data) + ".txt"
	file := filepath.Join(t.TempDir(), "payload.txt")
	if err := os.WriteFile(file, data, 0600); err != nil {
		t.Fatal(err)
	}
	if err := webdavPutImage(cfg, key, file, int64(len(data)), "text/plain"); err != nil {
		t.Fatalf("upload image: %v", err)
	}
	defer func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		base := cfg
		base.Prefix = ""
		for _, cleanup := range []struct {
			cfg imageS3Config
			key string
		}{{cfg, key}, {base, cfg.Prefix}} {
			resp, err := webdavImageRequest(ctx, cleanup.cfg, http.MethodDelete, cleanup.key, nil, "")
			if err != nil {
				t.Errorf("cleanup DELETE %q: %v", cleanup.key, err)
				continue
			}
			resp.Body.Close()
			if resp.StatusCode < 200 || resp.StatusCode >= 300 && resp.StatusCode != http.StatusNotFound {
				t.Errorf("cleanup DELETE %q returned %d", cleanup.key, resp.StatusCode)
			}
		}
	}()

	public, err := http.Get(buildImageURL(cfg, key))
	if err != nil {
		t.Fatalf("anonymous public read: %v", err)
	}
	defer public.Body.Close()
	if public.StatusCode != http.StatusOK {
		t.Fatalf("anonymous public read returned %d", public.StatusCode)
	}
	got, err := io.ReadAll(public.Body)
	if err != nil {
		t.Fatalf("read public image: %v", err)
	}
	if string(got) != string(data) {
		t.Fatalf("public body = %q, want exact payload %q", got, data)
	}
}
