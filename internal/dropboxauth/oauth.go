package dropboxauth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	dropboxAuthorizeURL = "https://www.dropbox.com/oauth2/authorize"
	dropboxTokenURL     = "https://api.dropboxapi.com/oauth2/token"
	dropboxRedirectURI  = "http://localhost:53682/dropbox/callback"
)

var oauthHTTPClient = &http.Client{
	Timeout:       15 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

type Credentials struct {
	AccountID    string
	AccessToken  string
	RefreshToken string
}

// AuthorizeDropbox runs Dropbox's desktop PKCE flow and returns credentials
// only to its caller. openBrowser must open the URL in the system browser.
func AuthorizeDropbox(ctx context.Context, appKey string, openBrowser func(string)) (Credentials, error) {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Minute)
	defer cancel()
	appKey = strings.TrimSpace(appKey)
	if appKey == "" {
		return Credentials{}, errors.New("Dropbox app key is required")
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:53682")
	if err != nil {
		return Credentials{}, errors.New("could not start Dropbox callback listener")
	}
	defer listener.Close()

	state, err := randomURLSafe(32)
	if err != nil {
		return Credentials{}, err
	}
	verifier, err := randomURLSafe(32)
	if err != nil {
		return Credentials{}, err
	}
	challengeBytes := sha256.Sum256([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(challengeBytes[:])
	callback := make(chan callbackResult, 1)
	handler := callbackHandler(state, callback)
	server := &http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second}
	serveErr := make(chan error, 1)
	go func() { serveErr <- server.Serve(listener) }()
	defer server.Close()

	authURL := authorizationURL(appKey, state, challenge)
	openBrowser(authURL)
	select {
	case result := <-callback:
		if result.err != "" {
			return Credentials{}, fmt.Errorf("Dropbox authorization failed: %s", result.err)
		}
		return exchangeCode(ctx, appKey, result.code, verifier, dropboxRedirectURI, oauthHTTPClient)
	case <-serveErr:
		return Credentials{}, errors.New("Dropbox callback listener stopped")
	case <-ctx.Done():
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			return Credentials{}, errors.New("Dropbox authorization timed out")
		}
		return Credentials{}, ctx.Err()
	}
}

type callbackResult struct {
	code string
	err  string
}

func callbackHandler(state string, callback chan<- callbackResult) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/dropbox/callback" || r.Method != http.MethodGet {
			http.NotFound(w, r)
			return
		}
		if r.URL.Query().Get("state") != state {
			http.Error(w, "Authorization state did not match. Return to MemoDump and try again.", http.StatusBadRequest)
			return
		}
		result := callbackResult{code: r.URL.Query().Get("code"), err: r.URL.Query().Get("error")}
		if result.err == "" && result.code == "" {
			result.err = "Dropbox did not return an authorization code"
		}
		select {
		case callback <- result:
		default:
		}
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		if result.err != "" {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = io.WriteString(w, "Dropbox authorization was not completed. You can close this tab.")
		} else {
			_, _ = io.WriteString(w, "Dropbox authorization code received. Return to MemoDump to finish setup.")
		}
	})
}

func randomURLSafe(size int) (string, error) {
	b := make([]byte, size)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

func authorizationURL(appKey, state, challenge string) string {
	u, _ := url.Parse(dropboxAuthorizeURL)
	q := u.Query()
	q.Set("client_id", appKey)
	q.Set("response_type", "code")
	q.Set("redirect_uri", dropboxRedirectURI)
	q.Set("token_access_type", "offline")
	q.Set("scope", "files.metadata.read files.content.read files.content.write")
	q.Set("state", state)
	q.Set("code_challenge", challenge)
	q.Set("code_challenge_method", "S256")
	u.RawQuery = q.Encode()
	return u.String()
}

func exchangeCode(ctx context.Context, appKey, code, verifier, redirectURI string, client *http.Client) (Credentials, error) {
	form := url.Values{
		"grant_type":    {"authorization_code"},
		"code":          {code},
		"client_id":     {appKey},
		"redirect_uri":  {redirectURI},
		"code_verifier": {verifier},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, dropboxTokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return Credentials{}, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := client.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return Credentials{}, ctx.Err()
		}
		return Credentials{}, errors.New("Dropbox token exchange failed")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return Credentials{}, fmt.Errorf("Dropbox token exchange failed (%d)", resp.StatusCode)
	}
	var result struct {
		AccountID    string `json:"account_id"`
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 64<<10)).Decode(&result); err != nil || result.AccountID == "" || result.AccessToken == "" || result.RefreshToken == "" {
		return Credentials{}, errors.New("Dropbox returned incomplete authorization credentials")
	}
	return Credentials{AccountID: result.AccountID, AccessToken: result.AccessToken, RefreshToken: result.RefreshToken}, nil
}
