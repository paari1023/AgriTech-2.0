package logisticshttp

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
)

type VehicleOwnerHandler struct {
	service   *application.VehicleOwnerService
	auth      AuthMiddleware
	appOrigin string
	logger    *slog.Logger
}

func NewVehicleOwnerHandler(service *application.VehicleOwnerService, auth AuthMiddleware, appOrigin string) *VehicleOwnerHandler {
	return &VehicleOwnerHandler{
		service:   service,
		auth:      auth,
		appOrigin: strings.TrimSpace(appOrigin),
		logger:    slog.Default(),
	}
}

func (h *VehicleOwnerHandler) WithLogger(logger *slog.Logger) *VehicleOwnerHandler {
	if logger != nil {
		h.logger = logger
	}
	return h
}

func (h *VehicleOwnerHandler) Register(mux *http.ServeMux) {
	owner := func(fn http.HandlerFunc) http.Handler {
		return h.auth.Authenticate(identityhttp.RequireRole("vehicle_owner", fn))
	}

	mux.Handle("GET /api/logistics/vehicle-owner/overview", owner(h.overview))
	mux.Handle("GET /api/logistics/vehicle-owner/vehicles", owner(h.listVehicles))
	mux.Handle("POST /api/logistics/vehicle-owner/vehicles", owner(h.createVehicle))
	mux.Handle("PUT /api/logistics/vehicle-owner/vehicles/{id}", owner(h.updateVehicle))
	mux.Handle("PUT /api/logistics/vehicle-owner/vehicles/{id}/availability", owner(h.setVehicleAvailability))
	mux.Handle("GET /api/logistics/vehicle-owner/rentals", owner(h.listRentals))
	mux.Handle("POST /api/logistics/vehicle-owner/rentals/{id}/approve", owner(h.approveRental))
	mux.Handle("POST /api/logistics/vehicle-owner/rentals/{id}/decline", owner(h.declineRental))
	mux.Handle("POST /api/logistics/vehicle-owner/rentals/{id}/complete-return", owner(h.completeReturn))
	mux.Handle("GET /api/logistics/vehicle-owner/transactions", owner(h.listTransactions))
	mux.Handle("GET /api/logistics/vehicle-owner/profile", owner(h.getProfile))
	mux.Handle("PUT /api/logistics/vehicle-owner/profile", owner(h.updateProfile))
	mux.Handle("PUT /api/logistics/vehicle-owner/act-as-driver", owner(h.setActAsDriver))
	mux.Handle("GET /api/logistics/vehicle-owner/notifications", owner(h.listNotifications))
	mux.Handle("POST /api/logistics/vehicle-owner/notifications/{id}/read", owner(h.markNotificationRead))
}

func (h *VehicleOwnerHandler) overview(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	res, err := h.service.GetOverview(r.Context(), principal.UserID)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (h *VehicleOwnerHandler) listVehicles(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	vehicles, err := h.service.ListVehicles(r.Context(), principal.UserID)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"vehicles": vehicles})
}

func (h *VehicleOwnerHandler) createVehicle(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body domain.VehicleUpsertInput
	if !decodeJSON(w, r, &body) {
		return
	}
	created, err := h.service.CreateVehicle(r.Context(), principal.UserID, body)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"vehicle": created})
}

func (h *VehicleOwnerHandler) updateVehicle(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body domain.VehicleUpsertInput
	if !decodeJSON(w, r, &body) {
		return
	}
	updated, err := h.service.UpdateVehicle(r.Context(), principal.UserID, r.PathValue("id"), body)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"vehicle": updated})
}

func (h *VehicleOwnerHandler) setVehicleAvailability(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body struct {
		Available bool `json:"available"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	updated, err := h.service.SetVehicleAvailability(r.Context(), principal.UserID, r.PathValue("id"), body.Available)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"vehicle": updated})
}

func (h *VehicleOwnerHandler) listRentals(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	res, err := h.service.ListRentals(r.Context(), principal.UserID)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (h *VehicleOwnerHandler) approveRental(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	id := r.PathValue("id")
	if err := h.service.ApproveRental(r.Context(), principal.UserID, id); err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true, "rentalId": id, "status": "active"})
}

func (h *VehicleOwnerHandler) declineRental(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	if r.ContentLength > 0 {
		if !decodeJSON(w, r, &body) {
			return
		}
	}
	id := r.PathValue("id")
	if err := h.service.DeclineRental(r.Context(), principal.UserID, id, body.Reason); err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true, "rentalId": id, "status": "declined"})
}

func (h *VehicleOwnerHandler) completeReturn(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body domain.CompleteReturnInput
	if r.ContentLength > 0 {
		if !decodeJSON(w, r, &body) {
			return
		}
	}
	id := r.PathValue("id")
	if err := h.service.CompleteRentalReturn(r.Context(), principal.UserID, id, body); err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true, "rentalId": id, "status": "completed"})
}

func (h *VehicleOwnerHandler) listTransactions(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	res, err := h.service.ListTransactions(
		r.Context(),
		principal.UserID,
		r.URL.Query().Get("q"),
		r.URL.Query().Get("status"),
		r.URL.Query().Get("range"),
	)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (h *VehicleOwnerHandler) getProfile(w http.ResponseWriter, r *http.Request) {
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

func (h *VehicleOwnerHandler) updateProfile(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body domain.OwnerProfileUpdateInput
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

func (h *VehicleOwnerHandler) setActAsDriver(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body struct {
		Enabled bool `json:"enabled"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	enabled, err := h.service.SetActAsDriver(r.Context(), principal.UserID, body.Enabled)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true, "alsoActAsDriver": enabled})
}

func (h *VehicleOwnerHandler) listNotifications(w http.ResponseWriter, r *http.Request) {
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

func (h *VehicleOwnerHandler) markNotificationRead(w http.ResponseWriter, r *http.Request) {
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

func (h *VehicleOwnerHandler) principal(w http.ResponseWriter, r *http.Request) (identityhttp.Principal, bool) {
	principal, ok := identityhttp.CurrentPrincipal(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return identityhttp.Principal{}, false
	}
	return principal, true
}

func (h *VehicleOwnerHandler) sameOrigin(w http.ResponseWriter, r *http.Request) bool {
	if h.appOrigin == "" || r.Header.Get("Origin") == "" || r.Header.Get("Origin") != h.appOrigin {
		httpx.Error(w, http.StatusForbidden, "Request origin is not permitted.")
		return false
	}
	return true
}

func (h *VehicleOwnerHandler) writeError(w http.ResponseWriter, err error) {
	if errors.Is(err, context.Canceled) {
		if h.logger != nil {
			h.logger.Info("vehicle owner logistics request cancelled by client")
		}
		return
	}
	switch {
	case errors.Is(err, domain.ErrInvalidPlate):
		httpx.Error(w, http.StatusBadRequest, "Enter a valid Sri Lankan registration plate (e.g. WP LF-4821, CAB-1234, or 19-1234).")
	case errors.Is(err, domain.ErrMissingRegion):
		httpx.Error(w, http.StatusBadRequest, "Operating region is required.")
	case errors.Is(err, domain.ErrDailyRateRequired):
		httpx.Error(w, http.StatusBadRequest, "Set a daily rate above LKR 0 before listing this vehicle.")
	case errors.Is(err, domain.ErrInvalidInput):
		httpx.Error(w, http.StatusBadRequest, "Please check your vehicle or rental details and try again.")
	case errors.Is(err, domain.ErrForbidden):
		httpx.Error(w, http.StatusForbidden, "This vehicle owner operation is not permitted.")
	case errors.Is(err, domain.ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "The requested vehicle or rental record was not found.")
	case errors.Is(err, domain.ErrDuplicateVehicleNo):
		httpx.Error(w, http.StatusConflict, "A vehicle with this registration number is already registered.")
	case errors.Is(err, domain.ErrVehicleNotVerified):
		httpx.Error(w, http.StatusConflict, "Vehicle documents must be verified before listing or approving rentals.")
	case errors.Is(err, domain.ErrRentalConflict):
		httpx.Error(w, http.StatusConflict, "This rental cannot move to the requested state.")
	case errors.Is(err, domain.ErrActiveDeliveryBlocksDriverMode):
		var activeErr *domain.ActiveDeliveryError
		if errors.As(err, &activeErr) {
			httpx.JSON(w, http.StatusConflict, map[string]any{
				"error":        activeErr.Error(),
				"code":         "ACTIVE_DELIVERY_IN_PROGRESS",
				"shipmentCode": activeErr.DeliveryCode,
			})
		} else {
			httpx.JSON(w, http.StatusConflict, map[string]any{
				"error": "Cannot disable Driver Access while an active delivery is in progress. Complete it first.",
				"code":  "ACTIVE_DELIVERY_IN_PROGRESS",
			})
		}
	case errors.Is(err, domain.ErrOwnerSchemaNotReady), errors.Is(err, domain.ErrBackendUnavailable):
		httpx.Error(w, http.StatusServiceUnavailable, "Vehicle owner logistics migration 009 has not been applied yet.")
	default:
		if h.logger != nil {
			h.logger.Error("vehicle owner logistics request failed", "error", err)
		}
		httpx.Error(w, http.StatusInternalServerError, "The vehicle owner request could not be completed.")
	}
}
