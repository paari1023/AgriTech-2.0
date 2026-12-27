package http

import (
	"errors"
	"log/slog"
	"net/http"

	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/domain"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
	"github.com/paari1023/AgriTech/backend/internal/shared/middleware"
)

var auditorTxSortAllowlist = map[string]string{
	"timestamp": "timestamp",
	"amount":    "amount",
	"status":    "status",
}

type AuditorHandler struct {
	service *application.AuditorLedgerService
	logger  *slog.Logger
}

func NewAuditorHandler(service *application.AuditorLedgerService, logger *slog.Logger) *AuditorHandler {
	return &AuditorHandler{service: service, logger: logger}
}

func (h *AuditorHandler) Register(mux *http.ServeMux, identity *identityhttp.Handler) {
	// Strictly read-only: only GET routes exist for the Auditor transaction ledger.
	auditorRead := identity.Authenticate(
		identityhttp.RequireRole("auditor",
			identityhttp.RequirePermission("records.read", http.HandlerFunc(h.listTransactions))),
	)
	mux.Handle("GET /api/v1/payment/transactions", auditorRead)
}

func (h *AuditorHandler) listTransactions(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	pagination, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	sortSpec, err := httpx.ParseSort(
		r.URL.Query().Get("sort"),
		auditorTxSortAllowlist,
		httpx.SortSpec{Field: "timestamp", Descending: true},
	)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid sort parameter.", reqID)
		return
	}

	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	q := r.URL.Query()
	items, total, err := h.service.ListLedgerTransactions(r.Context(), principal.UserID, ports.AuditorTransactionFilter{
		Search:        q.Get("q"),
		Status:        q.Get("status"),
		PaymentMethod: q.Get("paymentMethod"),
		SortColumn:    sortSpec.Field,
		SortDesc:      sortSpec.Descending,
		Limit:         pagination.Limit,
		Offset:        pagination.Offset,
	})
	if err != nil {
		switch {
		case errors.Is(err, domain.ErrAuditorLedgerInvalidInput):
			httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid transaction ledger query parameters.", reqID)
		case errors.Is(err, domain.ErrAuditorLedgerUnavailable):
			if h.logger != nil {
				h.logger.Warn("auditor transaction ledger unavailable", "request_id", reqID, "error", err)
			}
			httpx.ErrorWithRequestID(w, http.StatusServiceUnavailable, "Auditor transaction ledger permissions (migration 015) are not available yet.", reqID)
		default:
			if h.logger != nil {
				h.logger.Error("auditor transaction ledger query failed", "request_id", reqID, "error", err)
			}
			httpx.ErrorWithRequestID(w, http.StatusInternalServerError, "The transaction ledger request could not be completed.", reqID)
		}
		return
	}
	meta := httpx.NewPageMeta(pagination, total)
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.AuditorLedgerTransaction]{
		Data:      items,
		Meta:      &meta,
		RequestID: reqID,
	})
}
