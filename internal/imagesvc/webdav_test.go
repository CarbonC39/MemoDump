package imagesvc

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestWebDAVImageUploadAndPublicVerification(t *testing.T) {
	data := pngBody()
	key := imageHash(data) + ".png"
	var stored []byte
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/public/") {
			if r.Header.Get("Authorization") != "" {
				t.Error("public read leaked credentials")
			}
			w.Write(stored)
			return
		}
		user, pass, _ := r.BasicAuth()
		if user != "alice" || pass != "secret" {
			w.WriteHeader(401)
			return
		}
		switch r.Method {
		case "MKCOL":
			w.WriteHeader(405)
		case "PUT":
			if r.Header.Get("If-None-Match") != "*" {
				t.Error("missing create precondition")
			}
			if stored != nil {
				w.WriteHeader(412)
				return
			}
			stored, _ = io.ReadAll(r.Body)
			w.WriteHeader(201)
		default:
			w.WriteHeader(405)
		}
	}))
	defer server.Close()
	cfg := imageS3Config{Provider: "webdav", Endpoint: server.URL + "/dav", PublicBaseURL: server.URL + "/public", Username: "alice", Password: "secret"}
	file := filepath.Join(t.TempDir(), "image.png")
	if err := os.WriteFile(file, data, 0600); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if err := webdavPutImage(cfg, key, file, int64(len(data)), "image/png"); err != nil {
			t.Fatal(err)
		}
	}
	if !bytes.Equal(stored, data) {
		t.Fatal("wrong upload")
	}
	stored = []byte("corrupt")
	if err := webdavPutImage(cfg, key, file, int64(len(data)), "image/png"); err == nil {
		t.Fatal("accepted wrong content under existing hash")
	}
}

func TestWebDAVImageConfigDoesNotExposePassword(t *testing.T) {
	old := ConfigFile
	ConfigFile = filepath.Join(t.TempDir(), "images.json")
	t.Cleanup(func() { ConfigFile = old })
	cfg := imageS3Config{Provider: "webdav", Endpoint: "https://dav.example.test/images", Username: "alice", Password: "secret", PublicBaseURL: "https://cdn.example.test/images"}
	if err := saveImageConfigFile(cfg); err != nil {
		t.Fatal(err)
	}
	body, _ := json.Marshal(imageConfigEditorPublic(cfg))
	if bytes.Contains(body, []byte("secret")) || bytes.Contains(body, []byte("password")) {
		t.Fatal("credential exposed")
	}
	if s3Active(cfg) || !webdavActive(cfg) || imageTargetID(cfg) == "local" {
		t.Fatal("wrong provider selection")
	}
	cfg.Password = "rotated"
	if imageTargetID(cfg) != imageTargetID(EffectiveImageS3Config()) {
		t.Fatal("credential rotation changed destination identity")
	}
}

func TestWebDAVImageValidationRejectsUnsafeAddress(t *testing.T) {
	for _, endpoint := range []string{"http://example.test/dav", "https://u:p@example.test/dav", "https://example.test/dav?secret=1", "https://example.test/../dav"} {
		cfg := imageS3Config{Provider: "webdav", Endpoint: endpoint, PublicBaseURL: "https://cdn.example.test"}
		if validateWebDAVImageConfig(&cfg) == nil {
			t.Fatalf("accepted %s", endpoint)
		}
	}
}
