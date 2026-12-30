package logisticshttp

import (
	"errors"
	"net/http"

	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/application"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
	"github.com/paari1023/AgriTech/backend/internal/shared/middleware"
)

type MapsHandler struct {
	service *application.GoogleMapsService
}

func NewMapsHandler(service *application.GoogleMapsService) *MapsHandler {
	return &MapsHandler{service: service}
}

func (h *MapsHandler) Register(mux *http.ServeMux, identity *identityhttp.Handler, appOrigin string) {
	authed := func(handler http.HandlerFunc) http.Handler {
		return identity.Authenticate(handler)
	}
	unsafe := func(handler http.Handler) http.Handler {
		return middleware.RequireSameOrigin(appOrigin, handler)
	}

	mux.Handle("GET /api/maps/status", authed(h.status))
	mux.Handle("POST /api/maps/autocomplete", unsafe(authed(h.autocomplete)))
	mux.Handle("POST /api/maps/place-details", unsafe(authed(h.placeDetails)))
	mux.Handle("POST /api/maps/geocode", unsafe(authed(h.geocode)))
	mux.Handle("POST /api/maps/route", unsafe(authed(h.computeRoute)))
}

func (h *MapsHandler) status(w http.ResponseWriter, _ *http.Request) {
	httpx.JSON(w, http.StatusOK, map[string]any{
		"enabled": h.service != nil && h.service.IsEnabled(),
	})
}

func (h *MapsHandler) autocomplete(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Input        string `json:"input"`
		SessionToken string `json:"sessionToken"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	suggestions, err := h.service.Autocomplete(r.Context(), principal.UserID, body.Input, body.SessionToken)
	if err != nil {
		writeMapsError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"suggestions": suggestions})
}

func (h *MapsHandler) placeDetails(w http.ResponseWriter, r *http.Request) {
	var body struct {
		PlaceID      string `json:"placeId"`
		SessionToken string `json:"sessionToken"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	res, err := h.service.PlaceDetails(r.Context(), principal.UserID, body.PlaceID, body.SessionToken)
	if err != nil {
		writeMapsError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (h *MapsHandler) geocode(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Address string   `json:"address"`
		Lat     *float64 `json:"lat"`
		Lng     *float64 `json:"lng"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	res, err := h.service.Geocode(r.Context(), principal.UserID, body.Address, body.Lat, body.Lng)
	if err != nil {
		writeMapsError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (h *MapsHandler) computeRoute(w http.ResponseWriter, r *http.Request) {
	var body struct {
		DeliveryID string  `json:"deliveryId"`
		OriginLat  float64 `json:"originLat"`
		OriginLng  float64 `json:"originLng"`
		DestLat    float64 `json:"destLat"`
		DestLng    float64 `json:"destLng"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	res, err := h.service.ComputeRouteForDriver(
		r.Context(),
		principal.UserID,
		body.DeliveryID,
		application.LatLng{Lat: body.OriginLat, Lng: body.OriginLng},
		application.LatLng{Lat: body.DestLat, Lng: body.DestLng},
	)
	if err != nil {
		writeMapsError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func writeMapsError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, application.ErrMapsInvalidInput):
		httpx.Error(w, http.StatusBadRequest, "Invalid location or route request.")
	case errors.Is(err, application.ErrMapsRateLimited):
		httpx.Error(w, http.StatusTooManyRequests, "Too many map requests. Please wait a moment.")
	case errors.Is(err, application.ErrMapsRouteForbidden):
		httpx.Error(w, http.StatusForbidden, "You are not assigned to this delivery.")
	case errors.Is(err, application.ErrMapsUnavailable):
		httpx.Error(w, http.StatusServiceUnavailable, "Maps unavailable.")
	default:
		httpx.Error(w, http.StatusServiceUnavailable, "Maps unavailable.")
	}
}
