package http

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/domain"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
	"github.com/paari1023/AgriTech/backend/internal/shared/middleware"
)

var priceRecordSortAllowlist = map[string]string{
	"effectiveFrom": "effective_from",
	"cropType":      "crop_type",
	"region":        "region",
	"fairPrice":     "fair_price",
}

type ConsumerAffairsHandler struct {
	service *application.ConsumerAffairsService
	logger  *slog.Logger
}

func NewConsumerAffairsHandler(service *application.ConsumerAffairsService, logger *slog.Logger) *ConsumerAffairsHandler {
	return &ConsumerAffairsHandler{service: service, logger: logger}
}

func (h *ConsumerAffairsHandler) Register(mux *http.ServeMux, identity *identityhttp.Handler, appOrigin string) {
	readRoute := func(permission string, handler http.HandlerFunc) http.Handler {
		return identity.Authenticate(identityhttp.RequireRole("consumer_affairs_officer",
			identityhttp.RequirePermission(permission, handler)))
	}
	mutateRoute := func(permission string, handler http.HandlerFunc) http.Handler {
		return middleware.RequireSameOrigin(appOrigin,
			identity.Authenticate(identityhttp.RequireRole("consumer_affairs_officer",
				identityhttp.RequirePermission(permission, handler))))
	}

	mux.Handle("GET /api/v1/market/price-records", readRoute("records.read", h.listPriceRecords))
	mux.Handle("POST /api/v1/market/price-records", mutateRoute("records.update", h.createPriceRecord))
	mux.Handle("PATCH /api/v1/market/price-records/{id}", mutateRoute("records.update", h.updatePriceRecord))
}

func (h *ConsumerAffairsHandler) listPriceRecords(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	pagination, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	sortSpec, err := httpx.ParseSort(
		r.URL.Query().Get("sort"),
		priceRecordSortAllowlist,
		httpx.SortSpec{Field: "effective_from", Descending: true},
	)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid sort parameter.", reqID)
		return
	}
	var overriddenFilter *bool
	if raw := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("overridden"))); raw != "" {
		switch raw {
		case "true", "1":
			val := true
			overriddenFilter = &val
		case "false", "0":
			val := false
			overriddenFilter = &val
		default:
			httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid overridden filter parameter.", reqID)
			return
		}
	}

	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	records, total, err := h.service.ListPriceRecords(r.Context(), principal.UserID, ports.PriceRecordFilter{
		Search:         r.URL.Query().Get("q"),
		Region:         r.URL.Query().Get("region"),
		OverriddenOnly: overriddenFilter,
		SortColumn:     sortSpec.Field,
		SortDesc:       sortSpec.Descending,
		Limit:          pagination.Limit,
		Offset:         pagination.Offset,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(pagination, total)
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.RegulatedPriceRecord]{
		Data:      records,
		Meta:      &meta,
		RequestID: reqID,
	})
}

func (h *ConsumerAffairsHandler) createPriceRecord(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	var body struct {
		CropType       string     `json:"cropType"`
		Region         string     `json:"region"`
		FairPrice      float64    `json:"fairPrice"`
		EffectiveFrom  *time.Time `json:"effectiveFrom"`
		IsOverridden   bool       `json:"isOverridden"`
		OverridePrice  *float64   `json:"overridePrice"`
		OverrideReason string     `json:"overrideReason"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	created, err := h.service.CreatePriceRecord(r.Context(), principal.UserID, domain.CreatePriceRecordInput{
		CropType:       body.CropType,
		Region:         body.Region,
		FairPrice:      body.FairPrice,
		EffectiveFrom:  body.EffectiveFrom,
		IsOverridden:   body.IsOverridden,
		OverridePrice:  body.OverridePrice,
		OverrideReason: body.OverrideReason,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, httpx.Response[domain.RegulatedPriceRecord]{
		Data:      created,
		RequestID: reqID,
	})
}

func (h *ConsumerAffairsHandler) updatePriceRecord(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	var body struct {
		FairPrice      float64  `json:"fairPrice"`
		IsOverridden   bool     `json:"isOverridden"`
		OverridePrice  *float64 `json:"overridePrice"`
		OverrideReason string   `json:"overrideReason"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	updated, err := h.service.UpdatePriceRecord(r.Context(), principal.UserID, domain.UpdatePriceRecordInput{
		ID:             r.PathValue("id"),
		FairPrice:      body.FairPrice,
		IsOverridden:   body.IsOverridden,
		OverridePrice:  body.OverridePrice,
		OverrideReason: body.OverrideReason,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.RegulatedPriceRecord]{
		Data:      updated,
		RequestID: reqID,
	})
}

func (h *ConsumerAffairsHandler) writeError(w http.ResponseWriter, r *http.Request, err error) {
	reqID := middleware.RequestIDFrom(r.Context())
	switch {
	case errors.Is(err, domain.ErrPriceRecordInvalidInput):
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Please review the price regulation fields and try again.", reqID)
	case errors.Is(err, domain.ErrPriceRecordNotFound):
		httpx.ErrorWithRequestID(w, http.StatusNotFound, "The requested price record was not found.", reqID)
	case errors.Is(err, domain.ErrPriceRecordForbidden):
		httpx.ErrorWithRequestID(w, http.StatusForbidden, "This operation is not permitted.", reqID)
	case errors.Is(err, domain.ErrPriceRecordUnavailable):
		if h.logger != nil {
			h.logger.Warn("consumer affairs market price service unavailable", "request_id", reqID, "error", err)
		}
		httpx.ErrorWithRequestID(w, http.StatusServiceUnavailable, "Market price regulation database permissions (migration 015) are not available yet.", reqID)
	default:
		if h.logger != nil {
			h.logger.Error("consumer affairs market operation failed", "request_id", reqID, "error", err)
		}
		httpx.ErrorWithRequestID(w, http.StatusInternalServerError, "The price regulation request could not be completed.", reqID)
	}
}
