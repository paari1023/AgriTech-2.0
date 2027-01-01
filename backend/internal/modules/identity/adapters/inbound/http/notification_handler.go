package identityhttp

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
)

func (h *Handler) SetNotificationService(service *application.NotificationService) {
	h.notifications = service
}

func (h *Handler) registerNotificationRoutes(mux *http.ServeMux) {
	if h.notifications == nil {
		return
	}
	mux.Handle("GET /api/v1/notifications", h.Authenticate(http.HandlerFunc(h.listNotifications)))
	mux.Handle("GET /api/v1/notifications/unread-count", h.Authenticate(http.HandlerFunc(h.unreadNotificationCount)))
	mux.Handle("POST /api/v1/notifications/read-all", h.RequireSameOrigin(h.Authenticate(http.HandlerFunc(h.markAllNotificationsRead))))
	mux.Handle("POST /api/v1/notifications/{id}/read", h.RequireSameOrigin(h.Authenticate(http.HandlerFunc(h.markNotificationRead))))
}

func (h *Handler) listNotifications(w http.ResponseWriter, r *http.Request) {
	principal, ok := CurrentPrincipal(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	filter := domain.NotificationFilter{
		Status:   r.URL.Query().Get("status"),
		Category: r.URL.Query().Get("category"),
		Limit:    application.DefaultNotificationLimit,
		Offset:   0,
	}
	if raw := r.URL.Query().Get("limit"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed <= 0 {
			httpx.Error(w, http.StatusBadRequest, "Invalid limit parameter.")
			return
		}
		filter.Limit = parsed
	}
	if raw := r.URL.Query().Get("offset"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 0 {
			httpx.Error(w, http.StatusBadRequest, "Invalid offset parameter.")
			return
		}
		filter.Offset = parsed
	}
	page, err := h.notifications.ListNotifications(r.Context(), principal.UserID, filter)
	if err != nil {
		h.writeNotificationError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, page)
}

func (h *Handler) unreadNotificationCount(w http.ResponseWriter, r *http.Request) {
	principal, ok := CurrentPrincipal(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	count, err := h.notifications.CountUnread(r.Context(), principal.UserID)
	if err != nil {
		h.writeNotificationError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]int{"unreadCount": count})
}

func (h *Handler) markNotificationRead(w http.ResponseWriter, r *http.Request) {
	principal, ok := CurrentPrincipal(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	id := r.PathValue("id")
	if err := h.notifications.MarkRead(r.Context(), principal.UserID, id); err != nil {
		h.writeNotificationError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) markAllNotificationsRead(w http.ResponseWriter, r *http.Request) {
	principal, ok := CurrentPrincipal(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	updated, err := h.notifications.MarkAllRead(r.Context(), principal.UserID)
	if err != nil {
		h.writeNotificationError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ok": true, "updated": updated})
}

func (h *Handler) writeNotificationError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidNotification):
		httpx.Error(w, http.StatusBadRequest, "Invalid notification request.")
	case errors.Is(err, domain.ErrNotificationNotFound):
		httpx.Error(w, http.StatusNotFound, "Notification not found.")
	default:
		h.writeError(w, err)
	}
}
