package http

import (
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"

	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/domain"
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
	sharedMarketRoute := func(handler http.HandlerFunc) http.Handler {
		protected := identityhttp.RequireAnyRole([]string{"buyer", "seller"},
			identityhttp.RequireAnyPermission([]string{"buyer.market.read", "seller.market.read"}, handler))
		return identity.Authenticate(protected)
	}
	marketParticipantRoute := func(permissions []string, handler http.HandlerFunc) http.Handler {
		protected := identityhttp.RequireAnyRole([]string{"buyer", "seller"},
			identityhttp.RequireAnyPermission(permissions, handler))
		return identity.Authenticate(protected)
	}
	buyerRoute := func(permission string, handler http.HandlerFunc) http.Handler {
		protected := identityhttp.RequireRole("buyer",
			identityhttp.RequirePermission(permission, handler))
		return identity.Authenticate(protected)
	}
	sellerRoute := func(permission string, handler http.HandlerFunc) http.Handler {
		protected := identityhttp.RequireRole("seller",
			identityhttp.RequirePermission(permission, handler))
		return identity.Authenticate(protected)
	}
	unsafe := func(handler http.Handler) http.Handler {
		return middleware.RequireSameOrigin(appOrigin, handler)
	}

	mux.Handle("GET /api/v1/market/locations/search", sharedMarketRoute(h.searchLocations))
	mux.Handle("GET /api/v1/market/locations/reverse", sharedMarketRoute(h.reverseLocation))
	mux.Handle("GET /api/market/locations/search", sharedMarketRoute(h.searchLocations))
	mux.Handle("GET /api/market/locations/reverse", sharedMarketRoute(h.reverseLocation))
	mux.Handle("GET /api/market/listings", sharedMarketRoute(h.listListings))
	mux.Handle("GET /api/market/listings/{id}", sharedMarketRoute(h.getListing))
	mux.Handle("GET /api/market/price-history", buyerRoute("buyer.market.read", h.listPriceHistory))
	mux.Handle("GET /api/market/bids", marketParticipantRoute([]string{"buyer.market.bid", "seller.market.read"}, h.listBids))
	mux.Handle("POST /api/market/bids", unsafe(marketParticipantRoute([]string{"buyer.market.bid", "seller.market.read"}, h.createBid)))
	mux.Handle("PATCH /api/market/bids/{id}", unsafe(marketParticipantRoute([]string{"buyer.market.bid", "seller.market.read"}, h.updateBid)))
	mux.Handle("POST /api/market/bids/{id}/withdraw", unsafe(marketParticipantRoute([]string{"buyer.market.bid", "seller.market.read"}, h.withdrawBid)))
	mux.Handle("POST /api/seller/bids/{id}/decision", unsafe(sellerRoute("seller.market.bids.manage", h.decideBid)))
	mux.Handle("GET /api/market/orders", marketParticipantRoute([]string{"buyer.orders.manage", "seller.market.read"}, h.listOrders))
	mux.Handle("POST /api/market/orders", unsafe(marketParticipantRoute([]string{"buyer.orders.manage", "seller.market.read"}, h.createOrder)))
	mux.Handle("POST /api/market/orders/{id}/cancel", unsafe(marketParticipantRoute([]string{"buyer.orders.manage", "seller.market.read"}, h.cancelOrder)))
	mux.Handle("POST /api/market/orders/{id}/reviews", unsafe(marketParticipantRoute([]string{"buyer.orders.manage", "seller.market.read"}, h.createReview)))
}

func (h *BuyerHandler) searchLocations(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query().Get("q")
	limit := 10
	if rawLimit := r.URL.Query().Get("limit"); rawLimit != "" {
		parsed, err := strconv.Atoi(rawLimit)
		if err != nil || parsed <= 0 {
			writeBuyerError(w, domain.ErrInvalidInput)
			return
		}
		limit = parsed
	}
	payload, err := h.service.SearchLocations(r.Context(), query, limit)
	if err != nil {
		writeBuyerError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "private, max-age=120")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(payload)
}

func (h *BuyerHandler) reverseLocation(w http.ResponseWriter, r *http.Request) {
	rawLat := r.URL.Query().Get("lat")
	rawLon := r.URL.Query().Get("lon")
	if rawLon == "" {
		rawLon = r.URL.Query().Get("lng")
	}
	if rawLat == "" || rawLon == "" {
		writeBuyerError(w, domain.ErrInvalidInput)
		return
	}
	lat, errLat := strconv.ParseFloat(rawLat, 64)
	lng, errLng := strconv.ParseFloat(rawLon, 64)
	if errLat != nil || errLng != nil {
		writeBuyerError(w, domain.ErrInvalidInput)
		return
	}
	payload, err := h.service.ReverseGeocode(r.Context(), lat, lng)
	if err != nil {
		writeBuyerError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "private, max-age=120")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(payload)
}

func (h *BuyerHandler) listListings(w http.ResponseWriter, r *http.Request) {
	filter := domain.ListingFilter{
		Query:        r.URL.Query().Get("q"),
		Category:     r.URL.Query().Get("category"),
		Location:     r.URL.Query().Get("location"),
		Availability: r.URL.Query().Get("availability"),
		Sort:         r.URL.Query().Get("sort"),
		Page:         1,
		PageSize:     20,
	}
	if value := r.URL.Query().Get("minPrice"); value != "" {
		parsed, err := strconv.ParseFloat(value, 64)
		if err != nil {
			writeBuyerError(w, domain.ErrInvalidInput)
			return
		}
		filter.MinPrice = &parsed
	}
	if value := r.URL.Query().Get("maxPrice"); value != "" {
		parsed, err := strconv.ParseFloat(value, 64)
		if err != nil {
			writeBuyerError(w, domain.ErrInvalidInput)
			return
		}
		filter.MaxPrice = &parsed
	}
	if value := r.URL.Query().Get("page"); value != "" {
		parsed, err := strconv.Atoi(value)
		if err != nil {
			writeBuyerError(w, domain.ErrInvalidInput)
			return
		}
		filter.Page = parsed
	}
	if value := r.URL.Query().Get("pageSize"); value != "" {
		parsed, err := strconv.Atoi(value)
		if err != nil {
			writeBuyerError(w, domain.ErrInvalidInput)
			return
		}
		filter.PageSize = parsed
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	includeOwn := strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("includeOwn")), "true")
	// Fail-closed default: exclude the authenticated user's own listings unless an authorized
	// Seller explicitly requests includeOwn=true (e.g., Seller Workspace marketplace preview).
	// Never trust frontend-supplied user or seller IDs for filtering.
	if !(includeOwn && principalHasSellerRead(principal)) {
		filter.ExcludeSellerID = principal.UserID
	}
	result, err := h.service.ListListings(r.Context(), principal.UserID, filter)
	if err != nil {
		writeBuyerError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, result)
}

func principalHasSellerRead(principal identityhttp.Principal) bool {
	return slices.Contains(principal.Roles, "seller") || slices.Contains(principal.Permissions, "seller.market.read")
}

func (h *BuyerHandler) getListing(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.GetListing(r.Context(), principal.UserID, r.PathValue("id"))
	if err != nil {
		writeBuyerError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, result)
}

func (h *BuyerHandler) listPriceHistory(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListPriceHistory(r.Context(), principal.UserID)
	if err != nil {
		writeBuyerError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": result})
}

func (h *BuyerHandler) listBids(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListBids(r.Context(), principal.UserID)
	if err != nil {
		writeBuyerError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": result})
}

func (h *BuyerHandler) createBid(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ListingID string  `json:"listingId"`
		Quantity  float64 `json:"quantityKg"`
		Price     float64 `json:"pricePerKg"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.CreateBid(r.Context(), principal.UserID, domain.CreateBid{
		ListingID: body.ListingID,
		Quantity:  body.Quantity,
		Price:     body.Price,
	})
	if err != nil {
		writeBuyerError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, result)
}

func (h *BuyerHandler) updateBid(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Quantity float64 `json:"quantityKg"`
		Price    float64 `json:"pricePerKg"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.UpdateBid(r.Context(), principal.UserID, r.PathValue("id"), domain.UpdateBid{
		Quantity: body.Quantity,
		Price:    body.Price,
	})
	if err != nil {
		writeBuyerError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, result)
}

func (h *BuyerHandler) withdrawBid(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	if err := h.service.WithdrawBid(r.Context(), principal.UserID, r.PathValue("id")); err != nil {
		writeBuyerError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *BuyerHandler) decideBid(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Decision string `json:"decision"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	if err := h.service.DecideBid(r.Context(), principal.UserID, r.PathValue("id"), body.Decision); err != nil {
		writeBuyerError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *BuyerHandler) listOrders(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListOrders(r.Context(), principal.UserID)
	if err != nil {
		writeBuyerError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": result})
}

func (h *BuyerHandler) createOrder(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ListingID           string   `json:"listingId"`
		BidID               string   `json:"bidId"`
		Quantity            float64  `json:"quantityKg"`
		DeliveryAddress     string   `json:"deliveryAddress"`
		DeliveryNearestTown string   `json:"deliveryNearestTown"`
		DeliveryLat         *float64 `json:"deliveryLat"`
		DeliveryLng         *float64 `json:"deliveryLng"`
		Notes               string   `json:"notes"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.CreateOrder(r.Context(), principal.UserID, domain.CreateOrder{
		ListingID:           body.ListingID,
		BidID:               body.BidID,
		Quantity:            body.Quantity,
		DeliveryAddress:     body.DeliveryAddress,
		DeliveryNearestTown: body.DeliveryNearestTown,
		DeliveryLat:         body.DeliveryLat,
		DeliveryLng:         body.DeliveryLng,
		Notes:               body.Notes,
	})
	if err != nil {
		writeBuyerError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, result)
}

func (h *BuyerHandler) cancelOrder(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	if err := h.service.CancelOrder(r.Context(), principal.UserID, r.PathValue("id")); err != nil {
		writeBuyerError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *BuyerHandler) createReview(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Rating  int    `json:"rating"`
		Comment string `json:"comment"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	if err := h.service.CreateReview(r.Context(), principal.UserID, r.PathValue("id"), body.Rating, body.Comment); err != nil {
		writeBuyerError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]bool{"ok": true})
}

func writeBuyerError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidInput):
		httpx.Error(w, http.StatusBadRequest, "Check the submitted Buyer information.")
	case errors.Is(err, domain.ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "The requested Buyer record was not found.")
	case errors.Is(err, domain.ErrConflict):
		httpx.Error(w, http.StatusConflict, "The record changed or does not meet current availability rules.")
	case errors.Is(err, domain.ErrUnavailable):
		httpx.Error(w, http.StatusServiceUnavailable, "The Buyer service is not available.")
	default:
		httpx.Error(w, http.StatusInternalServerError, "The Buyer request could not be completed.")
	}
}
