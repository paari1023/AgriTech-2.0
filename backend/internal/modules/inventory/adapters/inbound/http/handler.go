package inventoryhttp

import (
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"

	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/domain"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
)

type AuthMiddleware interface {
	Authenticate(http.Handler) http.Handler
}

type Handler struct {
	service   *application.WarehouseService
	auth      AuthMiddleware
	appOrigin string
	logger    *slog.Logger
}

func NewHandler(service *application.WarehouseService, auth AuthMiddleware, appOrigin string) *Handler {
	return &Handler{
		service:   service,
		auth:      auth,
		appOrigin: strings.TrimSpace(appOrigin),
		logger:    slog.Default(),
	}
}

func (h *Handler) WithLogger(logger *slog.Logger) *Handler {
	if logger != nil {
		h.logger = logger
	}
	return h
}

func (h *Handler) Register(mux *http.ServeMux) {
	operator := func(fn http.HandlerFunc) http.Handler {
		return h.auth.Authenticate(identityhttp.RequireRole("warehouse_operator", fn))
	}

	mux.Handle("GET /api/inventory/warehouse/settings", operator(h.getSettings))
	mux.Handle("PUT /api/inventory/warehouse/settings", operator(h.saveSettings))
	mux.Handle("POST /api/inventory/warehouse/warehouses", operator(h.createWarehouse))
	mux.Handle("GET /api/inventory/warehouse/receiving", operator(h.getReceiving))
	mux.Handle("POST /api/inventory/warehouse/bookings/{id}/approve", operator(h.approveBooking))
	mux.Handle("POST /api/inventory/warehouse/bookings/{id}/decline", operator(h.declineBooking))
	mux.Handle("POST /api/inventory/warehouse/incoming/{id}/confirm-handover", operator(h.confirmHandover))
	mux.Handle("POST /api/inventory/warehouse/receiving/goods", operator(h.recordGoodsReceived))
	mux.Handle("POST /api/inventory/warehouse/movements", operator(h.recordMovement))
	mux.Handle("GET /api/inventory/warehouse/capacity", operator(h.getCapacity))
	mux.Handle("POST /api/inventory/warehouse/allocations/{id}/approve-deallocate", operator(h.approveDeallocation))
	mux.Handle("GET /api/inventory/warehouse/movements", operator(h.listMovements))
	mux.Handle("GET /api/inventory/warehouse/report", operator(h.downloadReport))
	mux.Handle("GET /api/inventory/warehouse/transactions", operator(h.listTransactions))
	mux.Handle("GET /api/inventory/warehouse/profile", operator(h.getProfile))
	mux.Handle("PUT /api/inventory/warehouse/profile", operator(h.updateProfile))
	mux.Handle("POST /api/inventory/warehouse/documents", operator(h.uploadDocument))
	mux.Handle("GET /api/inventory/warehouse/notifications", operator(h.listNotifications))
	mux.Handle("POST /api/inventory/warehouse/notifications/{id}/read", operator(h.markNotificationRead))
}

func (h *Handler) getSettings(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	res, err := h.service.GetSettingsOverview(r.Context(), principal.UserID, r.URL.Query().Get("warehouseId"))
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (h *Handler) saveSettings(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body domain.SaveWarehouseSettingsInput
	if !decodeJSON(w, r, &body) {
		return
	}
	res, err := h.service.SaveSettings(r.Context(), principal.UserID, body)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (h *Handler) createWarehouse(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body domain.SaveWarehouseSettingsInput
	if !decodeJSON(w, r, &body) {
		return
	}
	res, err := h.service.CreateWarehouse(r.Context(), principal.UserID, body)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, res)
}

func (h *Handler) confirmHandover(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	if err := h.service.ConfirmHandover(r.Context(), principal.UserID, r.PathValue("id")); err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) approveBooking(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	if err := h.service.ApproveBooking(r.Context(), principal.UserID, r.PathValue("id")); err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) declineBooking(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	if err := h.service.DeclineBooking(r.Context(), principal.UserID, r.PathValue("id")); err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) approveDeallocation(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	if err := h.service.ApproveDeallocation(r.Context(), principal.UserID, r.PathValue("id")); err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) getReceiving(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	res, err := h.service.GetReceivingOverview(r.Context(), principal.UserID, r.URL.Query().Get("warehouseId"))
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (h *Handler) recordGoodsReceived(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body domain.RecordMovementInput
	if !decodeJSON(w, r, &body) {
		return
	}
	created, err := h.service.RecordGoodsReceived(r.Context(), principal.UserID, body)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"movement": created})
}

func (h *Handler) recordMovement(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body domain.RecordMovementInput
	if !decodeJSON(w, r, &body) {
		return
	}
	created, err := h.service.RecordMovement(r.Context(), principal.UserID, body)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"movement": created})
}

func (h *Handler) getCapacity(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	res, err := h.service.GetCapacity(r.Context(), principal.UserID, r.URL.Query().Get("warehouseId"))
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (h *Handler) listMovements(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	items, err := h.service.ListPostedMovements(
		r.Context(),
		principal.UserID,
		r.URL.Query().Get("warehouseId"),
		r.URL.Query().Get("q"),
		r.URL.Query().Get("type"),
	)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"movements": items})
}

func (h *Handler) downloadReport(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	items, err := h.service.ListPostedMovements(
		r.Context(),
		principal.UserID,
		r.URL.Query().Get("warehouseId"),
		r.URL.Query().Get("q"),
		r.URL.Query().Get("type"),
	)
	if err != nil {
		h.writeError(w, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="agritech-inventory-movements.csv"`)
	writer := csv.NewWriter(w)
	_ = writer.Write([]string{"Movement Code", "Lot Ref", "Type", "Recorded At", "Commodity", "Quantity (kg)", "Balance After (kg)", "Bay", "Storage Kind"})
	for _, m := range items {
		bal := ""
		if m.BalanceAfterKg != nil {
			bal = fmt.Sprintf("%.1f", *m.BalanceAfterKg)
		}
		_ = writer.Write([]string{
			sanitizeCSVCell(m.MovementCode),
			sanitizeCSVCell(m.LotRef),
			sanitizeCSVCell(m.MovementType),
			m.RecordedAt.UTC().Format("2006-01-02 15:04 UTC"),
			sanitizeCSVCell(m.Commodity),
			fmt.Sprintf("%.1f", m.QuantityKg),
			bal,
			sanitizeCSVCell(m.BayLabel),
			sanitizeCSVCell(m.StorageKind),
		})
	}
	writer.Flush()
}

func (h *Handler) listTransactions(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	res, err := h.service.ListTransactions(
		r.Context(),
		principal.UserID,
		r.URL.Query().Get("warehouseId"),
		r.URL.Query().Get("q"),
		r.URL.Query().Get("range"),
		r.URL.Query().Get("type"),
		r.URL.Query().Get("status"),
	)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (h *Handler) getProfile(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	res, err := h.service.GetProfile(r.Context(), principal.UserID)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"profile": res})
}

func (h *Handler) updateProfile(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body domain.OperatorProfileUpdateInput
	if !decodeJSON(w, r, &body) {
		return
	}
	res, err := h.service.UpdateProfile(r.Context(), principal.UserID, body)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"profile": res})
}

func (h *Handler) uploadDocument(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body domain.UploadDocumentInput
	if !decodeJSON(w, r, &body) {
		return
	}
	doc, err := h.service.UploadDocument(r.Context(), principal.UserID, body)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"document": doc})
}

func (h *Handler) listNotifications(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	items, err := h.service.ListNotifications(r.Context(), principal.UserID)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"notifications": items})
}

func (h *Handler) markNotificationRead(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	if err := h.service.MarkNotificationRead(r.Context(), principal.UserID, r.PathValue("id")); err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) principal(w http.ResponseWriter, r *http.Request) (identityhttp.Principal, bool) {
	principal, ok := identityhttp.CurrentPrincipal(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return identityhttp.Principal{}, false
	}
	return principal, true
}

func sanitizeCSVCell(value string) string {
	if value == "" {
		return value
	}
	switch value[0] {
	case '=', '+', '-', '@', '\t', '\r':
		return "'" + value
	default:
		return value
	}
}

func (h *Handler) sameOrigin(w http.ResponseWriter, r *http.Request) bool {
	if h.appOrigin == "" || r.Header.Get("Origin") == "" || r.Header.Get("Origin") != h.appOrigin {
		httpx.Error(w, http.StatusForbidden, "Request origin is not permitted.")
		return false
	}
	return true
}

func (h *Handler) writeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidInput):
		httpx.Error(w, http.StatusBadRequest, "Please check your warehouse or stock movement details and try again.")
	case errors.Is(err, domain.ErrForbidden):
		httpx.Error(w, http.StatusForbidden, "This warehouse operator action is not permitted.")
	case errors.Is(err, domain.ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "No registered warehouse or matching record was found.")
	case errors.Is(err, domain.ErrInsufficientStock):
		httpx.Error(w, http.StatusConflict, "Stock-out quantity exceeds the available posted stock balance.")
	case errors.Is(err, domain.ErrCapacityExceeded):
		httpx.Error(w, http.StatusConflict, "Stock-in quantity exceeds available cold or dry warehouse capacity.")
	case errors.Is(err, domain.ErrHandoverNotReady):
		httpx.Error(w, http.StatusConflict, "Driver must complete delivery before handover can be confirmed.")
	case errors.Is(err, domain.ErrDeallocationNotPending):
		httpx.Error(w, http.StatusConflict, "This storage unit is not awaiting deallocation approval.")
	case errors.Is(err, domain.ErrBookingNotPending):
		httpx.Error(w, http.StatusConflict, "This storage booking is not awaiting approval.")
	case errors.Is(err, domain.ErrInventoryNotReady):
		if h.logger != nil {
			h.logger.Warn("warehouse inventory schema or grant not ready", "error", err)
		}
		httpx.Error(w, http.StatusServiceUnavailable, "Warehouse operator inventory migration has not been applied yet.")
	default:
		if h.logger != nil {
			h.logger.Error("warehouse inventory request failed", "error", err)
		}
		httpx.Error(w, http.StatusInternalServerError, "The warehouse request could not be completed.")
	}
}

func decodeJSON(w http.ResponseWriter, r *http.Request, target any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<16)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(target); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Invalid JSON request body.")
		return false
	}
	if err := dec.Decode(&struct{}{}); err != io.EOF {
		httpx.Error(w, http.StatusBadRequest, "Invalid JSON request body.")
		return false
	}
	return true
}
