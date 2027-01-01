package logisticshttp

import (
	"errors"
	"net/http"
	"strings"
	"time"

	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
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
	buyerRead := func(handler http.HandlerFunc) http.Handler {
		return identity.Authenticate(identityhttp.RequireRole("buyer",
			identityhttp.RequirePermission("buyer.logistics.read", handler)))
	}
	unsafe := func(handler http.Handler) http.Handler {
		return middleware.RequireSameOrigin(appOrigin, handler)
	}

	mux.Handle("GET /api/logistics/deliveries", buyerRead(h.listDeliveries))
	mux.Handle("POST /api/logistics/deliveries", unsafe(buyerRead(h.requestDelivery)))
	mux.Handle("PATCH /api/logistics/deliveries/{id}/cancel", unsafe(buyerRead(h.cancelDelivery)))
}

func (h *BuyerHandler) listDeliveries(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListDeliveries(r.Context(), principal.UserID)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "Delivery information could not be loaded.")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": result})
}

func (h *BuyerHandler) requestDelivery(w http.ResponseWriter, r *http.Request) {
	var body struct {
		OrderID       string   `json:"orderId"`
		VehicleType   string   `json:"vehicleType"`
		PickupTime    string   `json:"pickupTime"`
		PickupAddress string   `json:"pickupAddress"`
		DropAddress   string   `json:"dropAddress"`
		OfferedFee    *float64 `json:"offeredFee"`
		Notes         string   `json:"notes"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	var pickupTime *time.Time
	if raw := strings.TrimSpace(body.PickupTime); raw != "" {
		parsed, err := parsePickupTime(raw)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "Pickup time must be a valid date and time.")
			return
		}
		pickupTime = &parsed
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.RequestDelivery(r.Context(), principal.UserID, domain.RequestBuyerDelivery{
		OrderID:       body.OrderID,
		VehicleType:   body.VehicleType,
		PickupTime:    pickupTime,
		PickupAddress: body.PickupAddress,
		DropAddress:   body.DropAddress,
		OfferedFee:    body.OfferedFee,
		Notes:         body.Notes,
	})
	if err != nil {
		if errors.Is(err, domain.ErrInvalidInput) {
			httpx.Error(w, http.StatusBadRequest, "Please enter both pickup and drop-off addresses.")
			return
		}
		httpx.Error(w, http.StatusInternalServerError, "Transport request could not be created.")
		return
	}
	httpx.JSON(w, http.StatusCreated, result)
}

func (h *BuyerHandler) cancelDelivery(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	if err := h.service.CancelDelivery(r.Context(), principal.UserID, r.PathValue("id")); err != nil {
		if errors.Is(err, domain.ErrInvalidInput) {
			httpx.Error(w, http.StatusBadRequest, "Invalid delivery ID.")
			return
		}
		if errors.Is(err, domain.ErrConflict) {
			httpx.Error(w, http.StatusConflict, "Only pending or requested transports can be cancelled.")
			return
		}
		httpx.Error(w, http.StatusInternalServerError, "Transport request could not be cancelled.")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"status": "cancelled"})
}
