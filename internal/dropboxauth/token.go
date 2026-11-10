package dropboxauth

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"memodump/internal/cloudsync"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

// Source refreshes public-client Dropbox credentials without an app secret.
// Neither credentials nor provider response bodies are included in errors.
type Source struct {
	AppKey             string
	RefreshToken       string
	InitialAccessToken string
	HTTPClient         *http.Client
	mu                 sync.Mutex
	token              string
	expires            time.Time
	tokenURL           string
}

func (s *Source) AccessToken(ctx context.Context) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return "", err
	}
	if s.RefreshToken == "" {
		if s.InitialAccessToken != "" {
			return s.InitialAccessToken, nil
		}
		return "", &cloudsync.StoreError{Kind: cloudsync.ErrAuth, Message: "Dropbox authorization is required"}
	}
	if s.AppKey == "" {
		return "", &cloudsync.StoreError{Kind: cloudsync.ErrAuth, Message: "Dropbox app key is required"}
	}
	if s.token != "" && time.Now().Add(time.Minute).Before(s.expires) {
		return s.token, nil
	}
	endpoint := s.tokenURL
	if endpoint == "" {
		endpoint = "https://api.dropboxapi.com/oauth2/token"
	}
	body := url.Values{"grant_type": {"refresh_token"}, "refresh_token": {s.RefreshToken}, "client_id": {s.AppKey}}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(body.Encode()))
	if err != nil {
		return "", err
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	client := s.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 20 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	}
	response, err := client.Do(request)
	if err != nil {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		return "", &cloudsync.StoreError{Kind: cloudsync.ErrRetryableTransport, Message: "Dropbox authorization request failed"}
	}
	defer response.Body.Close()
	if response.StatusCode != 200 {
		kind := cloudsync.ErrAuth
		if response.StatusCode >= 500 {
			kind = cloudsync.ErrRetryableTransport
		}
		if response.StatusCode == 429 {
			kind = cloudsync.ErrRateLimit
		}
		return "", &cloudsync.StoreError{Kind: kind, Message: fmt.Sprintf("Dropbox authorization failed (%d)", response.StatusCode)}
	}
	var token struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int64  `json:"expires_in"`
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, 64<<10)).Decode(&token); err != nil || token.AccessToken == "" || token.ExpiresIn <= 0 {
		return "", &cloudsync.StoreError{Kind: cloudsync.ErrInvalidResponse, Message: "Dropbox returned invalid authorization"}
	}
	s.token = token.AccessToken
	s.expires = time.Now().Add(time.Duration(token.ExpiresIn) * time.Second)
	return s.token, nil
}
