package dropboxauth

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
)

type transportFunc func(*http.Request) (*http.Response, error)

func (f transportFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestRefreshCachesCredentialsWithoutAppSecret(t *testing.T) {
	calls := 0
	source := &Source{AppKey: "app", RefreshToken: "refresh", HTTPClient: &http.Client{Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
		calls++
		if err := r.ParseForm(); err != nil {
			t.Fatal(err)
		}
		if r.Form.Get("client_id") != "app" || r.Form.Get("refresh_token") != "refresh" || r.Form.Has("client_secret") {
			t.Fatal("wrong refresh request")
		}
		return &http.Response{StatusCode: 200, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(`{"access_token":"fresh","expires_in":14400}`)), Request: r}, nil
	})}}
	for i := 0; i < 2; i++ {
		token, err := source.AccessToken(context.Background())
		if err != nil || token != "fresh" {
			t.Fatalf("%s %v", token, err)
		}
	}
	if calls != 1 {
		t.Fatal("did not cache access token")
	}
}
