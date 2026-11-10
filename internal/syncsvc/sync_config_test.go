package syncsvc

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"memodump/internal/syncprovider/dropbox"
	"memodump/internal/syncprovider/webdav"
)

var syncEnvKeys = []string{
	"MEMODUMP_SYNC_ENDPOINT", "MEMODUMP_SYNC_REGION", "MEMODUMP_SYNC_BUCKET",
	"MEMODUMP_SYNC_PREFIX", "MEMODUMP_SYNC_ACCESS_KEY", "MEMODUMP_SYNC_SECRET_KEY",
	"MEMODUMP_SYNC_FORCE_PATH_STYLE",
	"MEMODUMP_SYNC_PROVIDER", "MEMODUMP_SYNC_USERNAME", "MEMODUMP_SYNC_PASSWORD",
	"MEMODUMP_SYNC_ROOT_PATH", "MEMODUMP_SYNC_ACCOUNT_ID", "MEMODUMP_SYNC_ACCESS_TOKEN",
	"MEMODUMP_SYNC_APP_KEY", "MEMODUMP_SYNC_REFRESH_TOKEN",
}

func TestSaveDropboxOAuthConfigKeepsTokensPrivateAndRefusesReadonlyOrConnected(t *testing.T) {
	clearSyncEnv(t)
	withSyncConfigFile(t)
	public, err := SaveDropboxOAuthConfig("app-key", "/MemoDump/", "dbid:account", "secret-access", "secret-refresh")
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"accessToken", "refreshToken", "password", "secretKey"} {
		if _, found := public[key]; found {
			t.Fatalf("public OAuth config exposed %q", key)
		}
	}
	if public["provider"] != syncProviderDropbox || public["configured"] != true || public["accountId"] != "dbid:account" {
		t.Fatalf("public config=%#v", public)
	}
	stored, ok := loadSyncConfigFile()
	if !ok || stored.AccessToken != "secret-access" || stored.RefreshToken != "secret-refresh" || stored.AppKey != "app-key" {
		t.Fatalf("private config=%+v, loaded=%v", stored, ok)
	}

	t.Setenv("MEMODUMP_SYNC_APP_KEY", "env-app-key")
	if _, err := SaveDropboxOAuthConfig("app-key", "", "dbid:other", "a", "r"); err == nil {
		t.Fatal("allowed OAuth save under environment override")
	}
	t.Setenv("MEMODUMP_SYNC_APP_KEY", "")

	setSyncEnv(t, t.TempDir(), t.TempDir(), nil)
	if rec := doJSON(t, "POST", "/api/sync/enable", nil); rec.Code != http.StatusOK {
		t.Fatalf("enable status=%d body=%s", rec.Code, rec.Body.String())
	}
	if _, err := SaveDropboxOAuthConfig("app-key", "", "dbid:other", "a", "r"); err == nil {
		t.Fatal("allowed OAuth save while sync is connected")
	}
}

// clearSyncEnv empties every MEMODUMP_SYNC_* variable so tests are deterministic.
func clearSyncEnv(t *testing.T) {
	t.Helper()
	for _, k := range syncEnvKeys {
		t.Setenv(k, "")
	}
}

func withSyncConfigFile(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	old := ConfigFile
	ConfigFile = filepath.Join(dir, "sync-config.json")
	t.Cleanup(func() { ConfigFile = old })
	return ConfigFile
}

func doSyncConfig(t *testing.T, method, path string, body any) *httptest.ResponseRecorder {
	t.Helper()
	var rdr *bytes.Reader
	if body != nil {
		data, _ := json.Marshal(body)
		rdr = bytes.NewReader(data)
	}
	var req *http.Request
	if rdr != nil {
		req = httptest.NewRequest(method, path, rdr)
	} else {
		req = httptest.NewRequest(method, path, nil)
	}
	rec := httptest.NewRecorder()
	switch method + " " + path {
	case "GET /api/sync/config":
		HandleSyncConfigGet(rec, req)
	case "PUT /api/sync/config":
		HandleSyncConfigSave(rec, req)
	case "POST /api/sync/config/test":
		HandleSyncConfigTest(rec, req)
	}
	return rec
}

func TestSyncConfigSaveRoundTripAndNoSecretLeak(t *testing.T) {
	clearSyncEnv(t)
	withSyncConfigFile(t)

	rec := doSyncConfig(t, "PUT", "/api/sync/config", map[string]any{
		"endpoint": "https://s3.example.com", "region": "us-east-1", "bucket": "notes",
		"prefix": "sync", "accessKey": "ak", "secretKey": "sk", "forcePathStyle": true,
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("save status = %d; body=%s", rec.Code, rec.Body.String())
	}
	var saved map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &saved); err != nil {
		t.Fatal(err)
	}
	if _, hasSecret := saved["secretKey"]; hasSecret {
		t.Fatal("save response must not return the secretKey")
	}
	if saved["configured"] != true {
		t.Fatalf("configured = %v, want true", saved["configured"])
	}

	cfg := syncS3Config()
	if cfg.Endpoint != "https://s3.example.com" || cfg.Bucket != "notes" || cfg.SecretKey != "sk" {
		t.Fatalf("syncS3Config = %+v, want the persisted config", cfg)
	}

	get := doSyncConfig(t, "GET", "/api/sync/config", nil)
	var got map[string]any
	if err := json.Unmarshal(get.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if _, hasSecret := got["secretKey"]; hasSecret {
		t.Fatal("GET must never expose the secretKey")
	}
	if got["accessKey"] != "ak" {
		t.Fatalf("accessKey = %v, want ak (panel prefill, not a secret)", got["accessKey"])
	}
}

func TestSyncConfigSecretUnchangedSemantics(t *testing.T) {
	clearSyncEnv(t)
	withSyncConfigFile(t)

	base := map[string]any{
		"endpoint": "https://s3.example.com", "region": "us-east-1", "bucket": "notes",
		"prefix": "sync", "accessKey": "ak", "secretKey": "sk", "forcePathStyle": true,
	}
	if rec := doSyncConfig(t, "PUT", "/api/sync/config", base); rec.Code != http.StatusOK {
		t.Fatalf("create status = %d; body=%s", rec.Code, rec.Body.String())
	}

	// Same identity, empty secretKey -> unchanged secret survives.
	edit := map[string]any{
		"endpoint": "https://s3.example.com", "region": "us-east-1", "bucket": "notes",
		"prefix": "sync", "accessKey": "ak", "secretKey": "", "forcePathStyle": false,
	}
	if rec := doSyncConfig(t, "PUT", "/api/sync/config", edit); rec.Code != http.StatusOK {
		t.Fatalf("edit status = %d; body=%s", rec.Code, rec.Body.String())
	}
	if cfg := syncS3Config(); cfg.SecretKey != "sk" || cfg.ForcePathStyle {
		t.Fatalf("unchanged secret lost or forcePathStyle not applied: %+v", cfg)
	}

	// Changed bucket + empty secretKey -> refused.
	edit["bucket"] = "other"
	if rec := doSyncConfig(t, "PUT", "/api/sync/config", edit); rec.Code != http.StatusBadRequest {
		t.Fatalf("changed-identity-without-secret status = %d, want 400", rec.Code)
	}
}

func TestSyncConfigEnvOverridesFile(t *testing.T) {
	clearSyncEnv(t)
	withSyncConfigFile(t)

	rec := doSyncConfig(t, "PUT", "/api/sync/config", map[string]any{
		"endpoint": "https://file.example.com", "bucket": "file-bucket",
		"accessKey": "ak", "secretKey": "sk", "forcePathStyle": true,
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("save status = %d", rec.Code)
	}

	t.Setenv("MEMODUMP_SYNC_ENDPOINT", "https://env.example.com")
	t.Setenv("MEMODUMP_SYNC_BUCKET", "env-bucket")
	cfg := syncS3Config()
	if cfg.Endpoint != "https://env.example.com" || cfg.Bucket != "env-bucket" {
		t.Fatalf("env must override the file: %+v", cfg)
	}
	if cfg.SecretKey != "sk" {
		t.Fatalf("unset env fields keep the file value: %+v", cfg)
	}

	// Env-configured -> the panel reports read-only.
	if !syncConfigHasEnvOverride() {
		t.Fatal("env override must make the panel read-only")
	}
}

func TestSyncConfigTestRejectsUnconfigured(t *testing.T) {
	clearSyncEnv(t)
	withSyncConfigFile(t)
	rec := doSyncConfig(t, "POST", "/api/sync/config/test", nil)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("test status = %d, want 400 for an unconfigured provider", rec.Code)
	}
	if _, err := os.Stat(ConfigFile); err == nil {
		// A failed probe must not persist anything.
		t.Fatal("probe must not write the config file")
	}
}

func TestSyncConfigProvidersKeepSecretsPrivateAndPreserveSameIdentity(t *testing.T) {
	clearSyncEnv(t)
	withSyncConfigFile(t)

	web := map[string]any{
		"provider": "webdav", "endpoint": "https://dav.example.com/remote.php/dav/files/alice",
		"username": "alice", "password": "private-password",
	}
	if rec := doSyncConfig(t, "PUT", "/api/sync/config", web); rec.Code != http.StatusOK {
		t.Fatalf("WebDAV save status=%d body=%s", rec.Code, rec.Body.String())
	}
	var public map[string]any
	if err := json.Unmarshal(doSyncConfig(t, "GET", "/api/sync/config", nil).Body.Bytes(), &public); err != nil {
		t.Fatal(err)
	}
	for _, secret := range []string{"password", "secretKey", "accessToken"} {
		if _, exists := public[secret]; exists {
			t.Fatalf("GET exposed %s", secret)
		}
	}
	if public["provider"] != "webdav" || public["configured"] != true {
		t.Fatalf("WebDAV public config = %#v", public)
	}
	if remote, err := defaultSyncProvider(); err != nil {
		t.Fatal(err)
	} else if _, ok := remote.(*webdav.Client); !ok {
		t.Fatalf("default WebDAV provider = %T", remote)
	}

	web["password"] = ""
	if rec := doSyncConfig(t, "PUT", "/api/sync/config", web); rec.Code != http.StatusOK {
		t.Fatalf("same-identity blank password save status=%d body=%s", rec.Code, rec.Body.String())
	}
	loaded, _ := loadSyncConfigFile()
	if loaded.Password != "private-password" {
		t.Fatalf("same identity did not preserve password: %#v", loaded)
	}
	web["username"] = "bob"
	if rec := doSyncConfig(t, "PUT", "/api/sync/config", web); rec.Code != http.StatusBadRequest {
		t.Fatalf("changed WebDAV identity without password status=%d", rec.Code)
	}

	drop := map[string]any{
		"provider": "dropbox", "rootPath": "/MemoDump", "accountId": "dbid:stable-account",
		"accessToken": "private-token",
	}
	if rec := doSyncConfig(t, "PUT", "/api/sync/config", drop); rec.Code != http.StatusOK {
		t.Fatalf("Dropbox save status=%d body=%s", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(doSyncConfig(t, "GET", "/api/sync/config", nil).Body.Bytes(), &public); err != nil {
		t.Fatal(err)
	}
	if _, exists := public["accessToken"]; exists {
		t.Fatal("GET exposed Dropbox accessToken")
	}
	if remote, err := defaultSyncProvider(); err != nil {
		t.Fatal(err)
	} else if _, ok := remote.(*dropbox.Client); !ok {
		t.Fatalf("default Dropbox provider = %T", remote)
	}
	drop["accessToken"] = ""
	if rec := doSyncConfig(t, "PUT", "/api/sync/config", drop); rec.Code != http.StatusOK {
		t.Fatalf("same-identity blank token save status=%d body=%s", rec.Code, rec.Body.String())
	}
	loaded, _ = loadSyncConfigFile()
	if loaded.AccessToken != "private-token" {
		t.Fatal("same Dropbox identity did not preserve access token")
	}
	drop["accountId"] = "dbid:other"
	if rec := doSyncConfig(t, "PUT", "/api/sync/config", drop); rec.Code != http.StatusBadRequest {
		t.Fatalf("changed Dropbox identity without token status=%d", rec.Code)
	}
}

func TestLegacySyncConfigDefaultsToS3(t *testing.T) {
	clearSyncEnv(t)
	path := withSyncConfigFile(t)
	legacy := `{"endpoint":"https://s3.example.com","bucket":"notes","accessKey":"ak","secretKey":"sk"}`
	if err := os.WriteFile(path, []byte(legacy), 0600); err != nil {
		t.Fatal(err)
	}
	cfg := syncConfig()
	if cfg.Provider != syncProviderS3 {
		t.Fatalf("legacy provider = %q", cfg.Provider)
	}
	if !cfg.ForcePathStyle {
		t.Fatal("legacy config should retain path-style default")
	}
}

func TestSyncConfigSaveRefusedWhileConnected(t *testing.T) {
	clearSyncEnv(t)
	withSyncConfigFile(t)
	dir, state := t.TempDir(), t.TempDir()
	setSyncEnv(t, dir, state, nil)

	if rec := doJSON(t, "POST", "/api/sync/enable", nil); rec.Code != http.StatusOK {
		t.Fatalf("enable status = %d; body=%s", rec.Code, rec.Body.String())
	}

	// Connected: a config save must be refused, otherwise an Enable could pin a
	// connection to a provider that a later save replaces, immediately tripping
	// a provider-changed pause.
	rec := doSyncConfig(t, "PUT", "/api/sync/config", map[string]any{
		"endpoint": "https://s3.example.com", "bucket": "b",
		"accessKey": "ak", "secretKey": "sk", "forcePathStyle": true,
	})
	if rec.Code != http.StatusConflict {
		t.Fatalf("save-while-connected status = %d, want 409", rec.Code)
	}
	if _, err := os.Stat(ConfigFile); err == nil {
		t.Fatal("a refused save must not write the config file")
	}

	// After Disable the same save is accepted.
	if rec := doJSON(t, "POST", "/api/sync/disable", nil); rec.Code != http.StatusOK {
		t.Fatalf("disable status = %d", rec.Code)
	}
	if rec := doSyncConfig(t, "PUT", "/api/sync/config", map[string]any{
		"endpoint": "https://s3.example.com", "bucket": "b",
		"accessKey": "ak", "secretKey": "sk", "forcePathStyle": true,
	}); rec.Code != http.StatusOK {
		t.Fatalf("save-after-disable status = %d; body=%s", rec.Code, rec.Body.String())
	}
}
