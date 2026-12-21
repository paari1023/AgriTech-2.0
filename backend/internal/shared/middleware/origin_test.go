package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestRequireSameOriginBlocksMissingAndForeignOrigin(t *testing.T) {
	next := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})
	handler := RequireSameOrigin("https://agritech.example", next)

	for _, origin := range []string{"", "https://attacker.example"} {
		request := httptest.NewRequest(http.MethodPost, "/api/resource", nil)
		if origin != "" {
			request.Header.Set("Origin", origin)
		}
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != http.StatusForbidden {
			t.Errorf("origin %q: expected %d, got %d", origin, http.StatusForbidden, response.Code)
		}
	}

	request := httptest.NewRequest(http.MethodPost, "/api/resource", nil)
	request.Header.Set("Origin", "https://agritech.example")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusNoContent {
		t.Fatalf("expected same-origin request to pass, got %d", response.Code)
	}
}
