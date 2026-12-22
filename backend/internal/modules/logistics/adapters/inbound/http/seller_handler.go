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

type SellerHandler struct {
	service *application.SellerService
}

func NewSellerHandler(service *application.SellerService) *SellerHandler {
	return &SellerHandler{service: service}
}

func (h *SellerHandler) Register(mux *http.ServeMux, identity *identityhttp.Handler, appOrigin string) {
	sellerRoute := func(handler http.HandlerFunc) http.Handler {
		protected := identityhttp.RequireRole("seller",
			identityhttp.RequirePermission("seller.logistics.manage", handler))
		return identity.Authenticate(protected)
	}
	unsafe := func(handler http.Handler) http.Handler {
		return middleware.RequireSameOrigin(appOrigin, handler)
	}

	mux.Handle("GET /api/seller/deliveries", sellerRoute(h.listDeliveries))
	mux.Handle("POST /api/seller/orders/{id}/delivery", unsafe(sellerRoute(h.requestDelivery)))
	mux.Handle("PATCH /api/seller/deliveries/{id}/status", unsafe(sellerRoute(h.updateDeliveryStatus)))
}

func (h *SellerHandler) listDeliveries(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListDeliveries(r.Context(), principal.UserID)
	if err != nil {
		writeSellerLogisticsError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": result})
}

func (h *SellerHandler) requestDelivery(w http.ResponseWriter, r *http.Request) {
	var body struct {
		VehicleType   string `json:"vehicleType"`
		PickupTime    string `json:"pickupTime"`
		PickupAddress string `json:"pickupAddress"`
		DropAddress   string `json:"dropAddress"`
		Notes         string `json:"notes"`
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
	result, err := h.service.RequestDelivery(r.Context(), principal.UserID, r.PathValue("id"), domain.RequestSellerDelivery{
		VehicleType:   body.VehicleType,
		PickupTime:    pickupTime,
		PickupAddress: body.PickupAddress,
		DropAddress:   body.DropAddress,
		Notes:         body.Notes,
	})
	if err != nil {
		writeSellerLogisticsError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, result)
}

func (h *SellerHandler) updateDeliveryStatus(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Status string `json:"status"`
		Note   string `json:"note"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.UpdateDeliveryStatus(r.Context(), principal.UserID, r.PathValue("id"), body.Status, body.Note)
	if err != nil {
		writeSellerLogisticsError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, result)
}

func parsePickupTime(raw string) (time.Time, error) {
	for _, layout := range []string{time.RFC3339, "2006-01-02T15:04", "2006-01-02T15:04:05"} {
		if parsed, err := time.Parse(layout, raw); err == nil {
			return parsed, nil
		}
	}
	return time.Time{}, domain.ErrInvalidInput
}

func writeSellerLogisticsError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidInput):
		httpx.Error(w, http.StatusBadRequest, "Check the submitted transport details.")
	case errors.Is(err, domain.ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "The requested order or delivery record was not found.")
	case errors.Is(err, domain.ErrConflict):
		httpx.Error(w, http.StatusConflict, "The delivery cannot be updated in its current state.")
	default:
		httpx.Error(w, http.StatusInternalServerError, "Transport request could not be completed.")
	}
}
