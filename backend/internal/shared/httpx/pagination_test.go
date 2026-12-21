package httpx

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestParsePaginationDefaultsAndValidValues(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/api/v1/market/listings", nil)
	p, err := ParsePagination(req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if p.Page != 1 || p.Limit != 20 || p.Offset != 0 {
		t.Fatalf("unexpected defaults: %+v", p)
	}

	req = httptest.NewRequest(http.MethodGet, "/api/v1/market/listings?page=3&limit=25", nil)
	p, err = ParsePagination(req)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if p.Page != 3 || p.Limit != 25 || p.Offset != 50 {
		t.Fatalf("unexpected parsed pagination: %+v", p)
	}
}

func TestParsePaginationRejectsInvalidValues(t *testing.T) {
	for _, url := range []string{
		"/api/v1/items?page=0",
		"/api/v1/items?page=-2",
		"/api/v1/items?page=abc",
		"/api/v1/items?limit=0",
		"/api/v1/items?limit=101",
		"/api/v1/items?limit=xyz",
	} {
		req := httptest.NewRequest(http.MethodGet, url, nil)
		if _, err := ParsePagination(req); !errors.Is(err, ErrInvalidPagination) {
			t.Fatalf("url %s: expected ErrInvalidPagination, got %v", url, err)
		}
	}
}

func TestNewPageMetaComputesNavigationFlags(t *testing.T) {
	meta := NewPageMeta(PaginationParams{Page: 2, Limit: 20}, 55)
	if meta.TotalPages != 3 || !meta.HasNext || !meta.HasPrev {
		t.Fatalf("unexpected meta: %+v", meta)
	}

	empty := NewPageMeta(PaginationParams{Page: 1, Limit: 20}, 0)
	if empty.TotalPages != 0 || empty.HasNext || empty.HasPrev {
		t.Fatalf("unexpected empty meta: %+v", empty)
	}
}

func TestParseSortEnforcesAllowlist(t *testing.T) {
	allowed := map[string]string{
		"createdAt": "created_at",
		"price":     "unit_price",
	}
	def := SortSpec{Field: "created_at", Descending: true}

	got, err := ParseSort("", allowed, def)
	if err != nil || got != def {
		t.Fatalf("expected default sort, got %+v err=%v", got, err)
	}

	got, err = ParseSort("-price", allowed, def)
	if err != nil || got.Field != "unit_price" || !got.Descending {
		t.Fatalf("unexpected desc sort: %+v err=%v", got, err)
	}

	got, err = ParseSort("createdAt", allowed, def)
	if err != nil || got.Field != "created_at" || got.Descending {
		t.Fatalf("unexpected asc sort: %+v err=%v", got, err)
	}

	if _, err := ParseSort("password_hash; DROP TABLE users", allowed, def); !errors.Is(err, ErrInvalidSort) {
		t.Fatalf("expected ErrInvalidSort for disallowed column, got %v", err)
	}
}

func TestValidationErrorEnvelope(t *testing.T) {
	rec := httptest.NewRecorder()
	ValidationError(rec, "Invalid input.", []FieldError{{Field: "quantityKg", Message: "must be > 0"}}, "req-99")
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
	var resp ErrorResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("invalid json: %v", err)
	}
	if resp.Code != "VALIDATION_ERROR" || resp.Request != "req-99" || len(resp.Details) != 1 {
		t.Fatalf("unexpected envelope: %+v", resp)
	}
}
