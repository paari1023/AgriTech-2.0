package logisticshttp

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"

	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
)

type AuthMiddleware interface {
	Authenticate(http.Handler) http.Handler
}

type Handler struct {
	service   *application.DriverService
	auth      AuthMiddleware
	appOrigin string
	logger    *slog.Logger
}

func NewHandler(service *application.DriverService, auth AuthMiddleware, appOrigin string) *Handler {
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
	driver := func(fn http.HandlerFunc) http.Handler {
		return h.auth.Authenticate(identityhttp.RequireRole("driver", fn))
	}

	mux.Handle("GET /api/logistics/driver/overview", driver(h.overview))
	mux.Handle("GET /api/logistics/driver/routes", driver(h.routes))
	mux.Handle("GET /api/logistics/driver/jobs", driver(h.jobs))
	mux.Handle("POST /api/logistics/driver/jobs/{id}/accept", driver(h.acceptOffer))
	mux.Handle("POST /api/logistics/driver/jobs/{id}/decline", driver(h.declineOffer))
	mux.Handle("PATCH /api/logistics/driver/jobs/{id}/status", driver(h.updateDeliveryStatus))
	mux.Handle("GET /api/logistics/driver/tracking", driver(h.tracking))
	mux.Handle("PUT /api/logistics/driver/tracking/sharing", driver(h.setLocationSharing))
	mux.Handle("POST /api/logistics/driver/tracking/ping", driver(h.recordTrackingPing))
	mux.Handle("POST /api/logistics/driver/tracking/issues", driver(h.reportGPSIssue))
	mux.Handle("GET /api/logistics/driver/earnings", driver(h.earnings))
	mux.Handle("GET /api/logistics/driver/profile", driver(h.profile))
	mux.Handle("PUT /api/logistics/driver/profile", driver(h.updateProfile))
	mux.Handle("PUT /api/logistics/driver/availability", driver(h.setAvailability))
	mux.Handle("GET /api/logistics/driver/notifications", driver(h.notifications))
	mux.Handle("POST /api/logistics/driver/notifications/{id}/read", driver(h.markNotificationRead))
}

func (h *Handler) overview(w http.ResponseWriter, r *http.Request) {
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

func (h *Handler) routes(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	routes, err := h.service.ListRoutes(r.Context(), principal.UserID)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"routes": routes})
}

func (h *Handler) jobs(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	jobs, err := h.service.ListJobs(r.Context(), principal.UserID)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, jobs)
}

func (h *Handler) acceptOffer(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	id := r.PathValue("id")
	if err := h.service.AcceptOffer(r.Context(), principal.UserID, id); err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true, "deliveryId": id, "status": "assigned"})
}

func (h *Handler) declineOffer(w http.ResponseWriter, r *http.Request) {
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
	if err := h.service.DeclineOffer(r.Context(), principal.UserID, id, body.Reason); err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true, "deliveryId": id})
}

func (h *Handler) updateDeliveryStatus(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body domain.UpdateStatusInput
	if !decodeJSON(w, r, &body) {
		return
	}
	id := r.PathValue("id")
	status, err := h.service.UpdateDeliveryStatus(r.Context(), principal.UserID, id, body)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true, "deliveryId": id, "status": status})
}

func (h *Handler) tracking(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	res, err := h.service.GetTracking(r.Context(), principal.UserID)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (h *Handler) setLocationSharing(w http.ResponseWriter, r *http.Request) {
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
	enabled, err := h.service.SetLocationSharing(r.Context(), principal.UserID, body.Enabled)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true, "sharingEnabled": enabled})
}

func (h *Handler) recordTrackingPing(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body domain.TrackingPingInput
	if !decodeJSON(w, r, &body) {
		return
	}
	res, err := h.service.RecordTrackingPing(r.Context(), principal.UserID, body)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (h *Handler) reportGPSIssue(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	var body domain.GPSIssueInput
	if !decodeJSON(w, r, &body) {
		return
	}
	issueID, err := h.service.ReportGPSIssue(r.Context(), principal.UserID, body)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"ok": true, "issueId": issueID})
}

func (h *Handler) earnings(w http.ResponseWriter, r *http.Request) {
	principal, ok := h.principal(w, r)
	if !ok {
		return
	}
	query := r.URL.Query().Get("q")
	status := r.URL.Query().Get("status")
	res, err := h.service.GetEarnings(r.Context(), principal.UserID, query, status)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (h *Handler) profile(w http.ResponseWriter, r *http.Request) {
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
	var body domain.ProfileUpdateInput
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

func (h *Handler) setAvailability(w http.ResponseWriter, r *http.Request) {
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
	available, err := h.service.SetAvailability(r.Context(), principal.UserID, body.Available)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true, "isAvailable": available})
}

func (h *Handler) notifications(w http.ResponseWriter, r *http.Request) {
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
	id := r.PathValue("id")
	if err := h.service.MarkNotificationRead(r.Context(), principal.UserID, id); err != nil {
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

func (h *Handler) sameOrigin(w http.ResponseWriter, r *http.Request) bool {
	if h.appOrigin == "" || r.Header.Get("Origin") == "" || r.Header.Get("Origin") != h.appOrigin {
		httpx.Error(w, http.StatusForbidden, "Request origin is not permitted.")
		return false
	}
	return true
}

func (h *Handler) writeError(w http.ResponseWriter, err error) {
	if errors.Is(err, context.Canceled) {
		if h.logger != nil {
			h.logger.Info("driver logistics request cancelled by client")
		}
		return
	}
	switch {
	case errors.Is(err, domain.ErrLicenceExpiryInPast):
		httpx.Error(w, http.StatusBadRequest, "License expiry date cannot be in the past.")
	case errors.Is(err, domain.ErrInvalidInput):
		httpx.Error(w, http.StatusBadRequest, "Please check your driver logistics details and try again.")
	case errors.Is(err, domain.ErrForbidden):
		httpx.Error(w, http.StatusForbidden, "This driver operation is not permitted.")
	case errors.Is(err, domain.ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "The requested delivery or logistics record was not found.")
	case errors.Is(err, domain.ErrOfferUnavailable):
		httpx.Error(w, http.StatusConflict, "This transport offer is no longer available.")
	case errors.Is(err, domain.ErrInvalidStatusTransition):
		httpx.Error(w, http.StatusConflict, "This delivery cannot move to the requested status.")
	case errors.Is(err, domain.ErrDriverNotVerified):
		httpx.Error(w, http.StatusConflict, "Your commercial driver's license must be verified before accepting jobs.")
	case errors.Is(err, domain.ErrDriverLicenceExpired):
		httpx.Error(w, http.StatusConflict, "Your driver's license has expired. Renew and update it before accepting jobs.")
	case errors.Is(err, domain.ErrDriverHasActiveDelivery):
		httpx.Error(w, http.StatusConflict, "Complete your active delivery before accepting another job.")
	case errors.Is(err, domain.ErrDriverUnavailableForJobs):
		httpx.Error(w, http.StatusConflict, "Switch your status to Available before accepting new delivery jobs.")
	case errors.Is(err, domain.ErrActiveDeliveryBlocksOffDuty):
		httpx.Error(w, http.StatusConflict, "You cannot go Off Duty while an active delivery is in progress.")
	case errors.Is(err, domain.ErrBackendUnavailable):
		httpx.Error(w, http.StatusServiceUnavailable, "Driver logistics database migration 008 has not been applied yet.")
	default:
		if h.logger != nil {
			h.logger.Error("driver logistics request failed", "error", err)
		}
		httpx.Error(w, http.StatusInternalServerError, "The driver logistics request could not be completed.")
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
