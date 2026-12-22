package http

import (
	"errors"
	"net/http"
	"strconv"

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

	mux.Handle("GET /api/market/listings", sharedMarketRoute(h.listListings))
	mux.Handle("GET /api/market/listings/{id}", sharedMarketRoute(h.getListing))
	mux.Handle("GET /api/market/price-history", buyerRoute("buyer.market.read", h.listPriceHistory))
	mux.Handle("GET /api/market/bids", buyerRoute("buyer.market.bid", h.listBids))
	mux.Handle("POST /api/market/bids", unsafe(buyerRoute("buyer.market.bid", h.createBid)))
	mux.Handle("PATCH /api/market/bids/{id}", unsafe(buyerRoute("buyer.market.bid", h.updateBid)))
	mux.Handle("POST /api/market/bids/{id}/withdraw", unsafe(buyerRoute("buyer.market.bid", h.withdrawBid)))
	mux.Handle("POST /api/seller/bids/{id}/decision", unsafe(sellerRoute("seller.market.bids.manage", h.decideBid)))
	mux.Handle("GET /api/market/orders", buyerRoute("buyer.orders.manage", h.listOrders))
	mux.Handle("POST /api/market/orders", unsafe(buyerRoute("buyer.orders.manage", h.createOrder)))
	mux.Handle("POST /api/market/orders/{id}/cancel", unsafe(buyerRoute("buyer.orders.manage", h.cancelOrder)))
	mux.Handle("POST /api/market/orders/{id}/reviews", unsafe(buyerRoute("buyer.orders.manage", h.createReview)))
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
	result, err := h.service.ListListings(r.Context(), principal.UserID, filter)
	if err != nil {
		writeBuyerError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, result)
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
		ListingID       string  `json:"listingId"`
		BidID           string  `json:"bidId"`
		Quantity        float64 `json:"quantityKg"`
		DeliveryAddress string  `json:"deliveryAddress"`
		Notes           string  `json:"notes"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.CreateOrder(r.Context(), principal.UserID, domain.CreateOrder{
		ListingID:       body.ListingID,
		BidID:           body.BidID,
		Quantity:        body.Quantity,
		DeliveryAddress: body.DeliveryAddress,
		Notes:           body.Notes,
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
