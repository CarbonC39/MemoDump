package imagesvc

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

func webdavActive(cfg imageS3Config) bool {
	return cfg.Provider == "webdav" && cfg.Endpoint != "" && cfg.PublicBaseURL != ""
}

func validateWebDAVImageConfig(cfg *imageS3Config) error {
	if err := normalizeImageURLs(cfg, true); err != nil {
		return err
	}
	u, err := url.Parse(cfg.Endpoint)
	if err != nil || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return fmt.Errorf("invalid WebDAV address")
	}
	loopback := strings.EqualFold(u.Hostname(), "localhost")
	if ip := net.ParseIP(u.Hostname()); ip != nil {
		loopback = ip.IsLoopback()
	}
	if u.Scheme != "https" && !(u.Scheme == "http" && loopback) {
		return fmt.Errorf("WebDAV address must use HTTPS")
	}
	for _, segment := range strings.Split(u.Path+"/"+cfg.Prefix, "/") {
		if segment == "." || segment == ".." || strings.Contains(segment, "\\") {
			return fmt.Errorf("invalid WebDAV directory")
		}
	}
	if cfg.PublicBaseURL == "" {
		return fmt.Errorf("public image address is required")
	}
	cfg.Endpoint = strings.TrimRight(u.String(), "/")
	return nil
}

func webdavImageTargetID(cfg imageS3Config) string {
	hash := sha256.Sum256([]byte(strings.Join([]string{cfg.Endpoint, cfg.Username, cfg.Prefix, cfg.PublicBaseURL}, "\x00")))
	return "webdav:" + hex.EncodeToString(hash[:])
}

func webdavImageURL(cfg imageS3Config, key string) string {
	target, _ := url.Parse(cfg.Endpoint)
	target.Path = strings.TrimRight(target.Path, "/") + "/" + objectNameForImage(cfg, key)
	target.RawPath = ""
	return target.String()
}

func webdavImageRequest(ctx context.Context, cfg imageS3Config, method, key string, body io.Reader, contentType string) (*http.Response, error) {
	request, err := http.NewRequestWithContext(ctx, method, webdavImageURL(cfg, key), body)
	if err != nil {
		return nil, err
	}
	if cfg.Username != "" || cfg.Password != "" {
		request.SetBasicAuth(cfg.Username, cfg.Password)
	}
	if contentType != "" {
		request.Header.Set("Content-Type", contentType)
	}
	if method == http.MethodPut {
		request.Header.Set("If-None-Match", "*")
	}
	client := &http.Client{Timeout: 60 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	return client.Do(request)
}

func webdavImageError(status int) error {
	code := "server"
	switch status {
	case 401:
		code = "auth"
	case 403:
		code = "permission"
	case 400, 404, 409:
		code = "invalid_config"
	}
	return &imageTransferError{Code: code, Err: fmt.Errorf("WebDAV request failed (%d)", status)}
}

func ensureWebDAVImageDirectories(ctx context.Context, cfg imageS3Config) error {
	// Only create the configured collection and its children. Parent DAV routes
	// may be readable but intentionally deny MKCOL (e.g. hosted DAV roots).
	base := cfg
	base.Prefix = ""
	keys := []string{""}
	parts := strings.Split(cfg.Prefix, "/")
	if cfg.Prefix != "" {
		for i := range parts {
			keys = append(keys, strings.Join(parts[:i+1], "/")+"/")
		}
	}
	for _, key := range keys {
		response, err := webdavImageRequest(ctx, base, "MKCOL", key, nil, "")
		if err != nil {
			return &imageTransferError{Code: "server", Err: fmt.Errorf("WebDAV directory request failed")}
		}
		response.Body.Close()
		if response.StatusCode != 201 && response.StatusCode != 405 && response.StatusCode != 200 && response.StatusCode != 204 {
			return webdavImageError(response.StatusCode)
		}
	}
	return nil
}

func webdavPutImage(cfg imageS3Config, key, tmpPath string, _ int64, contentType string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	if err := validateWebDAVImageConfig(&cfg); err != nil {
		return &imageTransferError{Code: "invalid_config", Err: err}
	}
	if err := ensureWebDAVImageDirectories(ctx, cfg); err != nil {
		return err
	}
	file, err := os.Open(tmpPath)
	if err != nil {
		return err
	}
	defer file.Close()
	response, err := webdavImageRequest(ctx, cfg, http.MethodPut, key, file, contentType)
	if err != nil {
		return &imageTransferError{Code: "server", Err: fmt.Errorf("WebDAV upload failed")}
	}
	response.Body.Close()
	if response.StatusCode != 412 && (response.StatusCode < 200 || response.StatusCode >= 300) {
		return webdavImageError(response.StatusCode)
	}
	// A pre-existing content-addressed key must have exactly the expected body.
	public, err := (&http.Client{Timeout: 15 * time.Second}).Get(buildImageURL(cfg, key))
	if err != nil {
		return &imageTransferError{Code: "verify_failed", Err: fmt.Errorf("public image is not reachable")}
	}
	defer public.Body.Close()
	data, err := io.ReadAll(io.LimitReader(public.Body, imageSizeLimit+1))
	if err != nil || public.StatusCode != 200 || len(data) > imageSizeLimit {
		return &imageTransferError{Code: "verify_failed", Err: fmt.Errorf("public image cannot be read")}
	}
	digest := sha256.Sum256(data)
	if hex.EncodeToString(digest[:]) != strings.Split(key, ".")[0] {
		return &imageTransferError{Code: "verify_failed", Err: fmt.Errorf("public image content does not match")}
	}
	return nil
}

func testWebDAVImageConfig(cfg imageS3Config) ([]string, error) {
	if err := validateWebDAVImageConfig(&cfg); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	if err := ensureWebDAVImageDirectories(ctx, cfg); err != nil {
		return nil, err
	}
	data := []byte("memodump-image-probe-" + time.Now().UTC().Format("20060102150405.000000000"))
	hash := sha256.Sum256(data)
	key := hex.EncodeToString(hash[:]) + ".txt"
	response, err := webdavImageRequest(ctx, cfg, http.MethodPut, key, bytes.NewReader(data), "text/plain")
	if err != nil {
		return nil, fmt.Errorf("WebDAV connection failed")
	}
	response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return nil, webdavImageError(response.StatusCode)
	}
	defer func() {
		if response, err := webdavImageRequest(ctx, cfg, http.MethodDelete, key, nil, ""); err == nil {
			response.Body.Close()
		}
	}()
	public, err := (&http.Client{Timeout: 15 * time.Second}).Get(buildImageURL(cfg, key))
	if err != nil {
		return nil, fmt.Errorf("public image address is not reachable")
	}
	defer public.Body.Close()
	body, err := io.ReadAll(io.LimitReader(public.Body, 1024))
	if err != nil || public.StatusCode != 200 || !bytes.Equal(body, data) {
		return nil, fmt.Errorf("public image address cannot read uploaded files")
	}
	return []string{}, nil
}
