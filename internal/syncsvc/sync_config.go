package syncsvc

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"memodump/internal/syncprovider/s3"
)

// ConfigFile is the server-side note-sync configuration file used by Wails.
var ConfigFile string

const (
	syncProviderS3      = "s3"
	syncProviderWebDAV  = "webdav"
	syncProviderDropbox = "dropbox"
)

// syncConfigJSON is shared by the persisted config and the flat API payload.
// The provider field is absent in legacy S3 config files and then defaults to
// S3, preserving the existing S3 profile and repository identity.
type syncConfigJSON struct {
	Provider       string `json:"provider,omitempty"`
	Endpoint       string `json:"endpoint,omitempty"`
	Region         string `json:"region,omitempty"`
	Bucket         string `json:"bucket,omitempty"`
	Prefix         string `json:"prefix,omitempty"`
	AccessKey      string `json:"accessKey,omitempty"`
	SecretKey      string `json:"secretKey,omitempty"`
	ForcePathStyle bool   `json:"forcePathStyle,omitempty"`
	Username       string `json:"username,omitempty"`
	Password       string `json:"password,omitempty"`
	RootPath       string `json:"rootPath,omitempty"`
	AccountID      string `json:"accountId,omitempty"`
	AccessToken    string `json:"accessToken,omitempty"`
	AppKey         string `json:"appKey,omitempty"`
	RefreshToken   string `json:"refreshToken,omitempty"`
}

func normalizeSyncProvider(provider string) string {
	if provider == "" {
		return syncProviderS3
	}
	return strings.ToLower(strings.TrimSpace(provider))
}

func loadSyncConfigFile() (syncConfigJSON, bool) {
	var cfg syncConfigJSON
	if ConfigFile == "" {
		return cfg, false
	}
	data, err := os.ReadFile(ConfigFile)
	if err != nil || json.Unmarshal(data, &cfg) != nil {
		return cfg, false
	}
	if cfg.Provider == "" {
		cfg.Provider = syncProviderS3
		var fields map[string]json.RawMessage
		if json.Unmarshal(data, &fields) == nil {
			if _, present := fields["forcePathStyle"]; !present {
				cfg.ForcePathStyle = true
			}
		}
	}
	return cfg, true
}

func saveSyncConfigFile(cfg syncConfigJSON) error {
	if ConfigFile == "" {
		return fmt.Errorf("sync config file is not configured for this build")
	}
	if err := os.MkdirAll(filepath.Dir(ConfigFile), 0755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(ConfigFile), "sync-config-*.tmp")
	if err != nil {
		return err
	}
	tmpPath := tmp.Name()
	defer func() { _ = tmp.Close(); _ = os.Remove(tmpPath) }()
	if _, err := tmp.Write(data); err != nil {
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmpPath, ConfigFile)
}

func syncConfigHasEnvOverride() bool {
	for _, key := range []string{
		"MEMODUMP_SYNC_PROVIDER", "MEMODUMP_SYNC_ENDPOINT", "MEMODUMP_SYNC_REGION",
		"MEMODUMP_SYNC_BUCKET", "MEMODUMP_SYNC_PREFIX", "MEMODUMP_SYNC_ACCESS_KEY",
		"MEMODUMP_SYNC_SECRET_KEY", "MEMODUMP_SYNC_FORCE_PATH_STYLE",
		"MEMODUMP_SYNC_USERNAME", "MEMODUMP_SYNC_PASSWORD", "MEMODUMP_SYNC_ROOT_PATH",
		"MEMODUMP_SYNC_ACCOUNT_ID", "MEMODUMP_SYNC_ACCESS_TOKEN",
		"MEMODUMP_SYNC_APP_KEY", "MEMODUMP_SYNC_REFRESH_TOKEN",
	} {
		if os.Getenv(key) != "" {
			return true
		}
	}
	return false
}

func syncConfig() syncConfigJSON {
	cfg, _ := loadSyncConfigFile()
	cfg.Provider = normalizeSyncProvider(cfg.Provider)
	if cfg.Provider == syncProviderS3 {
		if _, hasFile := loadSyncConfigFile(); !hasFile {
			cfg.ForcePathStyle = true
		}
	}
	overrides := map[string]*string{
		"MEMODUMP_SYNC_PROVIDER":      &cfg.Provider,
		"MEMODUMP_SYNC_ENDPOINT":      &cfg.Endpoint,
		"MEMODUMP_SYNC_REGION":        &cfg.Region,
		"MEMODUMP_SYNC_BUCKET":        &cfg.Bucket,
		"MEMODUMP_SYNC_PREFIX":        &cfg.Prefix,
		"MEMODUMP_SYNC_ACCESS_KEY":    &cfg.AccessKey,
		"MEMODUMP_SYNC_SECRET_KEY":    &cfg.SecretKey,
		"MEMODUMP_SYNC_USERNAME":      &cfg.Username,
		"MEMODUMP_SYNC_PASSWORD":      &cfg.Password,
		"MEMODUMP_SYNC_ROOT_PATH":     &cfg.RootPath,
		"MEMODUMP_SYNC_ACCOUNT_ID":    &cfg.AccountID,
		"MEMODUMP_SYNC_ACCESS_TOKEN":  &cfg.AccessToken,
		"MEMODUMP_SYNC_APP_KEY":       &cfg.AppKey,
		"MEMODUMP_SYNC_REFRESH_TOKEN": &cfg.RefreshToken,
	}
	for key, value := range overrides {
		if env := os.Getenv(key); env != "" {
			*value = env
		}
	}
	if v := os.Getenv("MEMODUMP_SYNC_FORCE_PATH_STYLE"); v != "" {
		cfg.ForcePathStyle = v == "1" || strings.EqualFold(v, "true")
	}
	cfg.Provider = normalizeSyncProvider(cfg.Provider)
	return normalizeProviderFields(cfg)
}

func syncS3Config() s3.Config {
	cfg := syncConfig()
	return s3.Config{
		Endpoint: cfg.Endpoint, Region: cfg.Region, Bucket: cfg.Bucket,
		Prefix: cfg.Prefix, AccessKey: cfg.AccessKey, SecretKey: cfg.SecretKey,
		ForcePathStyle: cfg.ForcePathStyle,
	}
}

func providerConfigConfigured(cfg syncConfigJSON) bool {
	switch normalizeSyncProvider(cfg.Provider) {
	case syncProviderS3:
		return cfg.Endpoint != "" && cfg.Bucket != "" && cfg.AccessKey != "" && cfg.SecretKey != ""
	case syncProviderWebDAV:
		return cfg.Endpoint != "" && (cfg.Username == "" || cfg.Password != "")
	case syncProviderDropbox:
		return cfg.AccountID != "" && (cfg.AccessToken != "" || (cfg.AppKey != "" && cfg.RefreshToken != ""))
	default:
		return false
	}
}

// syncConfigConfigured remains as an S3 compatibility helper for existing tests.
func syncConfigConfigured(cfg s3.Config) bool {
	return cfg.Endpoint != "" && cfg.Bucket != "" && cfg.AccessKey != "" && cfg.SecretKey != ""
}

func syncConfigEditorPublic(cfg syncConfigJSON) map[string]any {
	provider := normalizeSyncProvider(cfg.Provider)
	result := map[string]any{
		"provider":       provider,
		"endpoint":       cfg.Endpoint,
		"region":         cfg.Region,
		"bucket":         cfg.Bucket,
		"prefix":         cfg.Prefix,
		"accessKey":      cfg.AccessKey,
		"forcePathStyle": cfg.ForcePathStyle,
		"username":       cfg.Username,
		"rootPath":       cfg.RootPath,
		"accountId":      cfg.AccountID,
		"appKey":         cfg.AppKey,
		"configured":     providerConfigConfigured(cfg),
		"editable":       !syncConfigHasEnvOverride(),
	}
	return result // never return secretKey, password, or accessToken
}

func mergeSyncConfig(dst *syncConfigJSON, src syncConfigJSON, forcePathStylePresent bool) {
	provider := normalizeSyncProvider(src.Provider)
	if src.Provider != "" && provider != normalizeSyncProvider(dst.Provider) {
		*dst = syncConfigJSON{Provider: provider, ForcePathStyle: true}
	} else if src.Provider != "" {
		dst.Provider = provider
	}
	for target, value := range map[*string]string{
		&dst.Endpoint: src.Endpoint, &dst.Region: src.Region, &dst.Bucket: src.Bucket,
		&dst.Prefix: src.Prefix, &dst.AccessKey: src.AccessKey, &dst.SecretKey: src.SecretKey,
		&dst.Username: src.Username, &dst.Password: src.Password, &dst.RootPath: src.RootPath,
		&dst.AccountID: src.AccountID, &dst.AccessToken: src.AccessToken,
		&dst.AppKey: src.AppKey, &dst.RefreshToken: src.RefreshToken,
	} {
		if value != "" {
			*target = value
		}
	}
	if forcePathStylePresent {
		dst.ForcePathStyle = src.ForcePathStyle
	}
}

func normalizeProviderFields(cfg syncConfigJSON) syncConfigJSON {
	cfg.Provider = normalizeSyncProvider(cfg.Provider)
	switch cfg.Provider {
	case syncProviderS3:
		cfg.Username, cfg.Password, cfg.RootPath, cfg.AccountID, cfg.AccessToken = "", "", "", "", ""
		cfg.AppKey, cfg.RefreshToken = "", ""
	case syncProviderWebDAV:
		cfg.Region, cfg.Bucket, cfg.Prefix, cfg.AccessKey, cfg.SecretKey = "", "", "", "", ""
		cfg.ForcePathStyle = false
		cfg.RootPath, cfg.AccountID, cfg.AccessToken, cfg.AppKey, cfg.RefreshToken = "", "", "", "", ""
	case syncProviderDropbox:
		cfg.Endpoint, cfg.Region, cfg.Bucket, cfg.Prefix, cfg.AccessKey, cfg.SecretKey = "", "", "", "", "", ""
		cfg.ForcePathStyle = false
		cfg.Username, cfg.Password = "", ""
	default:
		return cfg
	}
	return cfg
}
