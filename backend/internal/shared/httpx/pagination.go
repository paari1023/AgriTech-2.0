package httpx

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
)

const (
	DefaultPage  = 1
	DefaultLimit = 20
	MaxLimit     = 100
)

var (
	ErrInvalidPagination = errors.New("invalid pagination parameters")
	ErrInvalidSort       = errors.New("invalid sort parameter")
)

type PaginationParams struct {
	Page   int
	Limit  int
	Offset int
}

type PageMeta struct {
	Page       int  `json:"page"`
	Limit      int  `json:"limit"`
	TotalItems int  `json:"totalItems"`
	TotalPages int  `json:"totalPages"`
	HasNext    bool `json:"hasNext"`
	HasPrev    bool `json:"hasPrev"`
}

type SortSpec struct {
	Field      string
	Descending bool
}

// ParsePagination parses standard offset pagination query parameters (?page=1&limit=20).
func ParsePagination(r *http.Request) (PaginationParams, error) {
	q := r.URL.Query()
	page := DefaultPage
	if raw := strings.TrimSpace(q.Get("page")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 1 {
			return PaginationParams{}, ErrInvalidPagination
		}
		page = parsed
	}

	limit := DefaultLimit
	if raw := strings.TrimSpace(q.Get("limit")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 1 || parsed > MaxLimit {
			return PaginationParams{}, ErrInvalidPagination
		}
		limit = parsed
	}

	return PaginationParams{
		Page:   page,
		Limit:  limit,
		Offset: (page - 1) * limit,
	}, nil
}

// NewPageMeta constructs standard offset pagination metadata for list responses.
func NewPageMeta(params PaginationParams, totalItems int) PageMeta {
	if totalItems < 0 {
		totalItems = 0
	}
	limit := params.Limit
	if limit < 1 {
		limit = DefaultLimit
	}
	page := params.Page
	if page < 1 {
		page = DefaultPage
	}
	totalPages := 0
	if totalItems > 0 {
		totalPages = (totalItems + limit - 1) / limit
	}
	return PageMeta{
		Page:       page,
		Limit:      limit,
		TotalItems: totalItems,
		TotalPages: totalPages,
		HasNext:    page < totalPages,
		HasPrev:    page > 1 && totalPages > 0,
	}
}

// ParseSort validates a ?sort=field or ?sort=-field parameter against an explicit
// allowlist mapping API field names to safe SQL column names.
func ParseSort(raw string, allowed map[string]string, defaultSort SortSpec) (SortSpec, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return defaultSort, nil
	}
	desc := false
	if strings.HasPrefix(trimmed, "-") {
		desc = true
		trimmed = strings.TrimPrefix(trimmed, "-")
	} else if strings.HasPrefix(trimmed, "+") {
		trimmed = strings.TrimPrefix(trimmed, "+")
	}
	col, ok := allowed[trimmed]
	if !ok {
		return SortSpec{}, ErrInvalidSort
	}
	return SortSpec{Field: col, Descending: desc}, nil
}

func ValidationError(w http.ResponseWriter, message string, details []FieldError, requestID string) {
	JSON(w, http.StatusBadRequest, ErrorResponse{
		Code:    "VALIDATION_ERROR",
		Error:   message,
		Details: details,
		Request: requestID,
	})
}
