package server

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/paari1023/AgriTech/backend/internal/config"
)

func TestStaticHandlerServesFrontendPagesAssetsAndExplicitErrors(t *testing.T) {
	dir := t.TempDir()
	writeTestFile(t, filepath.Join(dir, "index.html"), "<html>home</html>")
	writeTestFile(t, filepath.Join(dir, "auth.html"), "<html>auth</html>")
	writeTestFile(t, filepath.Join(dir, "app.js"), "console.log('app');")
	writeTestFile(t, filepath.Join(dir, "dashboard.html"), "<html>dashboard</html>")
	if err := os.Mkdir(filepath.Join(dir, "assets"), 0o755); err != nil {
		t.Fatal(err)
	}
	writeTestFile(t, filepath.Join(dir, "assets", "mark.svg"), "<svg></svg>")

	handler := staticHandler(dir)
	cases := []struct {
		path string
		want int
		body string
	}{
		{"/", http.StatusOK, "home"},
		{"/index.html", http.StatusOK, "home"},
		{"/login", http.StatusOK, "auth"},
		{"/register", http.StatusOK, "auth"},
		{"/auth.html", http.StatusOK, "auth"},
		{"/app.js", http.StatusOK, "app"},
		{"/assets/mark.svg", http.StatusOK, "<svg>"},
		{"/assets/missing.svg", http.StatusServiceUnavailable, "Frontend assets are unavailable"},
		{"/unknown-page", http.StatusNotFound, "Not found"},
	}
	for _, testCase := range cases {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, testCase.path, nil))
		if recorder.Code != testCase.want || !strings.Contains(recorder.Body.String(), testCase.body) {
			t.Errorf("GET %s: status=%d body=%q; want %d containing %q", testCase.path, recorder.Code, recorder.Body.String(), testCase.want, testCase.body)
		}
	}

	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, "/", nil))
	if recorder.Code != http.StatusMethodNotAllowed || recorder.Header().Get("Allow") != "GET, HEAD" {
		t.Fatalf("POST /: status=%d allow=%q", recorder.Code, recorder.Header().Get("Allow"))
	}
}

func TestCORSAllowsOnlyConfiguredSingleOrigin(t *testing.T) {
	nextCalled := false
	handler := cors(config.Config{AppOrigin: "http://localhost:8080"}, http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		nextCalled = true
	}))

	allowed := httptest.NewRecorder()
	allowedRequest := httptest.NewRequest(http.MethodOptions, "/api/auth/login", nil)
	allowedRequest.Header.Set("Origin", "http://localhost:8080")
	handler.ServeHTTP(allowed, allowedRequest)
	if allowed.Code != http.StatusNoContent || allowed.Header().Get("Access-Control-Allow-Origin") != "http://localhost:8080" || nextCalled {
		t.Fatalf("configured origin preflight: status=%d allowOrigin=%q nextCalled=%t", allowed.Code, allowed.Header().Get("Access-Control-Allow-Origin"), nextCalled)
	}

	blocked := httptest.NewRecorder()
	blockedRequest := httptest.NewRequest(http.MethodOptions, "/api/auth/login", nil)
	blockedRequest.Header.Set("Origin", "http://localhost:5173")
	handler.ServeHTTP(blocked, blockedRequest)
	if blocked.Code != http.StatusForbidden || blocked.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatalf("unconfigured origin preflight: status=%d allowOrigin=%q", blocked.Code, blocked.Header().Get("Access-Control-Allow-Origin"))
	}
}

func writeTestFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}
