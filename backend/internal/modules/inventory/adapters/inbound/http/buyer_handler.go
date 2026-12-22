package inventoryhttp

import (
	"errors"
	"net/http"
	"time"

	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/domain"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
	"github.com/paari1023/AgriTech/backend/internal/shared/middleware"
)

type BuyerHandler struct {
	service *application.BuyerService
}

func NewBuyerHandler(service *application.BuyerService) *BuyerHandler {
	return &BuyerHandler{service: service}
}

func (h *BuyerHandler) Register(mux *http.ServeMux, identity *identityhttp.Handler, appOrigin string) {
	buyerRoute := func(permission string, handler http.HandlerFunc) http.Handler {
		return identity.Authenticate(identityhttp.RequireRole("buyer",
			identityhttp.RequirePermission(permission, handler)))
	}
	mux.Handle("GET /api/inventory/warehouses", buyerRoute("buyer.storage.read", h.listFacilities))
	mux.Handle("GET /api/inventory/bookings", buyerRoute("buyer.storage.read", h.listBookings))
	mux.Handle("GET /api/inventory/stock-movements", buyerRoute("buyer.storage.read", h.listMovements))
	mux.Handle("POST /api/inventory/bookings", middleware.RequireSameOrigin(appOrigin,
		buyerRoute("buyer.storage.manage", h.createBooking)))
	mux.Handle("POST /api/inventory/bookings/{id}/cancel", middleware.RequireSameOrigin(appOrigin,
		buyerRoute("buyer.storage.manage", h.cancelBooking)))
}

func (h *BuyerHandler) listFacilities(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListFacilities(r.Context(), principal.UserID)
	if err != nil {
		writeBuyerInventoryError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": result})
}

func (h *BuyerHandler) listBookings(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListBookings(r.Context(), principal.UserID)
	if err != nil {
		writeBuyerInventoryError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": result})
}

func (h *BuyerHandler) listMovements(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListMovements(r.Context(), principal.UserID)
	if err != nil {
		writeBuyerInventoryError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": result})
}

func (h *BuyerHandler) createBooking(w http.ResponseWriter, r *http.Request) {
	var body struct {
		WarehouseID string  `json:"warehouseId"`
		QuantityKg  float64 `json:"quantityKg"`
		FromDate    string  `json:"fromDate"`
		ToDate      string  `json:"toDate"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	fromDate, fromErr := time.Parse("2006-01-02", body.FromDate)
	toDate, toErr := time.Parse("2006-01-02", body.ToDate)
	if fromErr != nil || toErr != nil {
		writeBuyerInventoryError(w, domain.ErrInvalidBuyerInput)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.CreateBooking(r.Context(), principal.UserID, domain.CreateBooking{
		WarehouseID: body.WarehouseID,
		QuantityKg:  body.QuantityKg,
		FromDate:    fromDate,
		ToDate:      toDate,
	})
	if err != nil {
		writeBuyerInventoryError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, result)
}

func (h *BuyerHandler) cancelBooking(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	if err := h.service.CancelBooking(r.Context(), principal.UserID, r.PathValue("id")); err != nil {
		writeBuyerInventoryError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func writeBuyerInventoryError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidBuyerInput):
		httpx.Error(w, http.StatusBadRequest, "Check the storage details and requested dates.")
	case errors.Is(err, domain.ErrBuyerNotFound):
		httpx.Error(w, http.StatusNotFound, "The storage record was not found.")
	case errors.Is(err, domain.ErrBuyerConflict):
		httpx.Error(w, http.StatusConflict, "The requested capacity is unavailable or the record has changed.")
	case errors.Is(err, domain.ErrBuyerUnavailable):
		httpx.Error(w, http.StatusServiceUnavailable, "The storage service is not available.")
	default:
		httpx.Error(w, http.StatusInternalServerError, "The storage request could not be completed.")
	}
}
