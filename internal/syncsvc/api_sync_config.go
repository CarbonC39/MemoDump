package syncsvc

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"memodump/internal/httpx"
)

// SaveDropboxOAuthConfig stores OAuth credentials in the private sync config
// file and returns only the public settings-panel representation.
func SaveDropboxOAuthConfig(appKey, rootPath, accountID, accessToken, refreshToken string) (map[string]any, error) {
	syncOpMu.Lock()
	defer syncOpMu.Unlock()
	if err := checkDropboxOAuthAllowedLocked(); err != nil {
		return nil, err
	}
	appKey = strings.TrimSpace(appKey)
	accountID = strings.TrimSpace(accountID)
	if appKey == "" || accountID == "" || accessToken == "" || refreshToken == "" {
		return nil, errors.New("Dropbox authorization credentials are incomplete")
	}
	rootPath = "/" + strings.Trim(strings.TrimSpace(rootPath), "/")
	if rootPath == "/" {
		rootPath = ""
	}
	cfg := normalizeProviderFields(syncConfigJSON{
		Provider: syncProviderDropbox, RootPath: rootPath, AccountID: accountID,
		AppKey: appKey, AccessToken: accessToken, RefreshToken: refreshToken,
	})
	if _, err := newSyncStore(cfg); err != nil {
		return nil, err
	}
	if err := saveSyncConfigFile(cfg); err != nil {
		return nil, err
	}
	return syncConfigEditorPublic(cfg), nil
}

// CheckDropboxOAuthAllowed lets the Wails binding reject a read-only or
// connected configuration before launching the browser. Save rechecks under
// the same lifecycle lock after the OAuth exchange completes.
func CheckDropboxOAuthAllowed() error {
	syncOpMu.Lock()
	defer syncOpMu.Unlock()
	return checkDropboxOAuthAllowedLocked()
}

func checkDropboxOAuthAllowedLocked() error {
	if syncConfigHasEnvOverride() {
		return errors.New("sync configuration is read-only because environment variables override it")
	}
	rec, err := syncReadConnected()
	if err != nil {
		return err
	}
	if rec != nil && rec.Connected {
		return errors.New("disable sync before changing the provider configuration")
	}
	return nil
}

// HandleSyncConfigGet returns the note-sync S3 configuration for the settings
// panel. The secretKey never leaves the server; an empty secretKey on save
// means "unchanged".
func HandleSyncConfigGet(w http.ResponseWriter, _ *http.Request) {
	httpx.WriteJSON(w, http.StatusOK, syncConfigEditorPublic(syncConfig()))
}

// HandleSyncConfigSave persists the note-sync S3 settings from the panel,
// mirroring the image-config semantics: the secretKey is stored server-side
// and never returned; an empty secretKey means "unchanged" unless the
// endpoint/bucket/accessKey identity changed, in which case the secret must be
// provided again.
//
// It runs under syncOpMu with the other lifecycle operations (enable/run/
// disable/reset) so a save can never interleave with an Enable that builds its
// provider from a different configuration, and it REFUSES writes while the
// vault is connected: changing the provider behind a live connection pin would
// immediately trip a provider-changed pause. Disable or Reset first.
func HandleSyncConfigSave(w http.ResponseWriter, r *http.Request) {
	syncOpMu.Lock()
	defer syncOpMu.Unlock()

	if rec, err := syncReadConnected(); err == nil && rec != nil && rec.Connected {
		httpx.WriteErr(w, http.StatusConflict,
			"sync is connected; disable sync before changing the provider configuration")
		return
	}

	var req syncConfigJSON
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil {
		httpx.WriteErr(w, http.StatusBadRequest, "Request format error")
		return
	}
	provider := normalizeSyncProvider(req.Provider)
	if provider != syncProviderS3 && provider != syncProviderWebDAV && provider != syncProviderDropbox {
		httpx.WriteErr(w, http.StatusBadRequest, "unsupported sync provider")
		return
	}
	stored, hasStored := loadSyncConfigFile()
	if req.Provider == "" { // Legacy clients are S3 clients.
		req.Provider = syncProviderS3
	}
	candidate := normalizeProviderFields(req)
	identityUnchanged := hasStored && sameSyncIdentity(stored, candidate)
	preserveSameIdentitySecret(&candidate, stored, identityUnchanged)
	if !providerConfigConfigured(candidate) {
		httpx.WriteErr(w, http.StatusBadRequest, "provider configuration is incomplete")
		return
	}
	if _, err := newSyncStore(candidate); err != nil {
		httpx.WriteErr(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := saveSyncConfigFile(candidate); err != nil {
		httpx.WriteErr(w, http.StatusInternalServerError, "Failed to save sync config")
		return
	}
	httpx.WriteJSON(w, http.StatusOK, syncConfigEditorPublic(syncConfig()))
}

func sameSyncIdentity(a, b syncConfigJSON) bool {
	if normalizeSyncProvider(a.Provider) != normalizeSyncProvider(b.Provider) {
		return false
	}
	switch normalizeSyncProvider(b.Provider) {
	case syncProviderS3:
		return a.Endpoint == b.Endpoint && a.Bucket == b.Bucket && a.AccessKey == b.AccessKey
	case syncProviderWebDAV:
		return a.Endpoint == b.Endpoint && a.Username == b.Username
	case syncProviderDropbox:
		return a.RootPath == b.RootPath && a.AccountID == b.AccountID
	default:
		return false
	}
}

func preserveSameIdentitySecret(candidate *syncConfigJSON, stored syncConfigJSON, same bool) {
	if !same {
		return
	}
	switch normalizeSyncProvider(candidate.Provider) {
	case syncProviderS3:
		if candidate.SecretKey == "" {
			candidate.SecretKey = stored.SecretKey
		}
	case syncProviderWebDAV:
		if candidate.Password == "" {
			candidate.Password = stored.Password
		}
	case syncProviderDropbox:
		if candidate.AccessToken == "" {
			candidate.AccessToken = stored.AccessToken
		}
		if candidate.AppKey == "" {
			candidate.AppKey = stored.AppKey
		}
		if candidate.RefreshToken == "" {
			candidate.RefreshToken = stored.RefreshToken
		}
	}
}

// HandleSyncConfigTest runs the server-side capability probe against the
// effective config (or a candidate config from the request body merged over
// the effective one). The probe exercises conditional writes and listing; it
// never prints credentials.
func HandleSyncConfigTest(w http.ResponseWriter, r *http.Request) {
	cfg := syncConfig()
	original := cfg
	var req syncConfigJSON
	if r.ContentLength != 0 {
		var raw map[string]json.RawMessage
		body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
		if err != nil || json.Unmarshal(body, &req) != nil || json.Unmarshal(body, &raw) != nil {
			httpx.WriteErr(w, http.StatusBadRequest, "Request format error")
			return
		}
		_, forcePathStylePresent := raw["forcePathStyle"]
		mergeSyncConfig(&cfg, req, forcePathStylePresent)
	}
	if !sameSyncIdentity(original, cfg) && !requestHasProviderSecret(req, cfg.Provider) {
		httpx.WriteErr(w, http.StatusBadRequest, "provider secret is required when changing the provider identity")
		return
	}
	if !providerConfigConfigured(cfg) {
		httpx.WriteErr(w, http.StatusBadRequest, "provider configuration is incomplete")
		return
	}
	client, err := newSyncStore(cfg)
	if err != nil {
		httpx.WriteErr(w, http.StatusBadRequest, err.Error())
		return
	}
	caps, err := client.Test(r.Context())
	if err != nil {
		httpx.WriteErr(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"ok": true, "conditionalWrites": caps.ConditionalWrites, "pagedListing": caps.PagedListing,
	})
}

func requestHasProviderSecret(req syncConfigJSON, provider string) bool {
	switch normalizeSyncProvider(provider) {
	case syncProviderS3:
		return req.SecretKey != ""
	case syncProviderWebDAV:
		return req.Username == "" || req.Password != ""
	case syncProviderDropbox:
		return req.AccessToken != "" || (req.AppKey != "" && req.RefreshToken != "")
	default:
		return false
	}
}
