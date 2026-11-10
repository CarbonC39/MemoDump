package dropboxauth

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func oauthResponse(status int, body string, req *http.Request) *http.Response {
	return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(body)), Header: make(http.Header), Request: req}
}

func TestAuthorizationURLUsesPKCEOfflineAndRequiredScopes(t *testing.T) {
	verifier, err := randomURLSafe(32)
	if err != nil {
		t.Fatal(err)
	}
	digest := sha256.Sum256([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(digest[:])
	got := authorizationURL("app key", "state-value", challenge)
	u, err := url.Parse(got)
	if err != nil {
		t.Fatal(err)
	}
	q := u.Query()
	if q.Get("response_type") != "code" || q.Get("code_challenge_method") != "S256" || q.Get("code_challenge") != challenge {
		t.Fatalf("PKCE parameters missing: %s", u.RawQuery)
	}
	if q.Get("token_access_type") != "offline" || q.Get("redirect_uri") != dropboxRedirectURI || q.Get("state") != "state-value" {
		t.Fatalf("authorization parameters missing: %s", u.RawQuery)
	}
	if q.Get("scope") != "files.metadata.read files.content.read files.content.write" {
		t.Fatalf("unexpected scopes %q", q.Get("scope"))
	}
}

func TestCallbackRequiresMatchingStateAndHandlesDropboxError(t *testing.T) {
	callback := make(chan callbackResult, 1)
	h := callbackHandler("expected-state", callback)
	bad := callbackRequest(h, "?state=wrong&code=should-not-be-used")
	if bad.Code != http.StatusBadRequest {
		t.Fatalf("mismatched state status=%d", bad.Code)
	}
	select {
	case got := <-callback:
		t.Fatalf("mismatched state produced callback: %+v", got)
	default:
	}

	denied := callbackRequest(h, "?state=expected-state&error=access_denied")
	if denied.Code != http.StatusBadRequest {
		t.Fatalf("Dropbox denial status=%d", denied.Code)
	}
	got := <-callback
	if got.err != "access_denied" || got.code != "" {
		t.Fatalf("Dropbox denial callback=%+v", got)
	}
}

func callbackRequest(h http.Handler, query string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/dropbox/callback"+query, nil)
	h.ServeHTTP(rec, req)
	return rec
}

func TestExchangeCodeSendsPKCEAndReturnsOfflineCredentials(t *testing.T) {
	client := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if r.URL.String() != dropboxTokenURL || r.Method != http.MethodPost {
			t.Fatalf("request=%s %s", r.Method, r.URL)
		}
		if err := r.ParseForm(); err != nil {
			t.Fatal(err)
		}
		want := map[string]string{
			"grant_type": "authorization_code", "code": "auth-code", "client_id": "app-key",
			"redirect_uri": dropboxRedirectURI, "code_verifier": "pkce-verifier",
		}
		for key, value := range want {
			if r.Form.Get(key) != value {
				t.Errorf("form %s=%q, want %q", key, r.Form.Get(key), value)
			}
		}
		return oauthResponse(http.StatusOK, `{"account_id":"dbid:account","access_token":"access","refresh_token":"refresh"}`, r), nil
	})}
	got, err := exchangeCode(context.Background(), "app-key", "auth-code", "pkce-verifier", dropboxRedirectURI, client)
	if err != nil {
		t.Fatal(err)
	}
	if got.AccountID != "dbid:account" || got.AccessToken != "access" || got.RefreshToken != "refresh" {
		t.Fatalf("credentials=%+v", got)
	}
}

func TestExchangeCodeRejectsIncompleteTokenResponse(t *testing.T) {
	client := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		return oauthResponse(http.StatusOK, `{"account_id":"dbid:account","access_token":"access"}`, r), nil
	})}
	if _, err := exchangeCode(context.Background(), "app-key", "auth-code", "verifier", dropboxRedirectURI, client); err == nil {
		t.Fatal("expected incomplete credentials error")
	}
}
