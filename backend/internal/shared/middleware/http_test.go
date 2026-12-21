package middleware

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSecurityHeadersAllowFirebasePhoneAuthWithoutBroadOrigins(t *testing.T) {
	handler := SecurityHeaders(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/", nil))

	policy := response.Header().Get("Content-Security-Policy")
	for _, origin := range []string{
		"https://identitytoolkit.googleapis.com",
		"https://securetoken.googleapis.com",
		"https://www.google.com/recaptcha/",
		"https://www.recaptcha.net/recaptcha/",
	} {
		if !strings.Contains(policy, origin) {
			t.Errorf("CSP does not allow Firebase phone-auth origin %q: %s", origin, policy)
		}
	}
	if strings.Contains(policy, "*") || strings.Contains(policy, "'unsafe-inline'") || strings.Contains(policy, "'unsafe-eval'") {
		t.Fatalf("CSP contains a broad or unsafe source: %s", policy)
	}
}

func TestSecurityHeadersForProjectUsesConfiguredFirebaseProject(t *testing.T) {
	handler := SecurityHeadersForProject("agritech-staging-01", http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/", nil))

	policy := response.Header().Get("Content-Security-Policy")
	if !strings.Contains(policy, "https://agritech-staging-01.firebaseapp.com") {
		t.Fatalf("expected custom firebase project in CSP, got %s", policy)
	}
	if strings.Contains(policy, "agritech-area35") {
		t.Fatalf("expected hardcoded default project not to appear when valid custom project configured: %s", policy)
	}
}

func TestRequestIDSanitizesUnsafeHeaderValues(t *testing.T) {
	var seenID string
	handler := RequestID(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		seenID = RequestIDFrom(r.Context())
	}))

	// Valid request ID is preserved
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("X-Request-ID", "req_abc-123.45")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if seenID != "req_abc-123.45" || rec.Header().Get("X-Request-ID") != "req_abc-123.45" {
		t.Fatalf("expected valid request ID to be preserved, got %q", seenID)
	}

	// Unsafe characters are replaced with a generated hex ID
	req = httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("X-Request-ID", "bad\r\nid<script>")
	rec = httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if seenID == "" || strings.ContainsAny(seenID, "\r\n<>") || len(seenID) != 32 {
		t.Fatalf("expected unsafe request ID to be replaced with 32-char hex ID, got %q", seenID)
	}
}

func TestRecoverWritesJSONWithRequestIDAndLogsPanic(t *testing.T) {
	var logBuf bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logBuf, nil))
	handler := RequestID(Recover(logger, http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		panic("boom-test-panic")
	})))

	req := httptest.NewRequest(http.MethodGet, "/api/test", nil)
	req.Header.Set("X-Request-ID", "req-panic-42")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("expected 500, got %d", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Fatalf("expected application/json Content-Type, got %q", ct)
	}
	var payload map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("expected valid JSON body, got %q: %v", rec.Body.String(), err)
	}
	if payload["error"] != "Internal server error." || payload["requestId"] != "req-panic-42" {
		t.Fatalf("unexpected panic JSON payload: %+v", payload)
	}
	if !strings.Contains(logBuf.String(), "boom-test-panic") || !strings.Contains(logBuf.String(), "req-panic-42") {
		t.Fatalf("expected panic value and request_id in logs, got %s", logBuf.String())
	}
}
