package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/paari1023/AgriTech/backend/internal/config"
)

func TestSwaggerDocsEnabledInDevelopment(t *testing.T) {
	mux := http.NewServeMux()
	registerDocs(mux, config.Config{Environment: "development"})

	specReq := httptest.NewRequest(http.MethodGet, "/api/docs/openapi.yaml", nil)
	specRec := httptest.NewRecorder()
	mux.ServeHTTP(specRec, specReq)
	if specRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for openapi.yaml, got %d", specRec.Code)
	}
	if !strings.Contains(specRec.Body.String(), "openapi:") {
		t.Fatalf("expected embedded OpenAPI spec content")
	}

	uiReq := httptest.NewRequest(http.MethodGet, "/api/docs", nil)
	uiRec := httptest.NewRecorder()
	mux.ServeHTTP(uiRec, uiReq)
	if uiRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for /api/docs, got %d", uiRec.Code)
	}
	if !strings.Contains(uiRec.Body.String(), "SwaggerUIBundle") || !strings.Contains(uiRec.Body.String(), "/api/docs/openapi.yaml") {
		t.Fatalf("expected Swagger UI HTML pointing to /api/docs/openapi.yaml")
	}
}

func TestSwaggerDocsDisabledInProduction(t *testing.T) {
	mux := http.NewServeMux()
	registerDocs(mux, config.Config{Environment: "production"})

	for _, path := range []string{"/api/docs", "/api/docs/openapi.yaml"} {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("path %s: expected 404 in production, got %d", path, rec.Code)
		}
	}
}
