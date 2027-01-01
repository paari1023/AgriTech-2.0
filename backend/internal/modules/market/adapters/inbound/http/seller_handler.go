package http

import (
	"errors"
	"net/http"

	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/domain"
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
	sellerRoute := func(permission string, handler http.HandlerFunc) http.Handler {
		protected := identityhttp.RequireRole("seller",
			identityhttp.RequirePermission(permission, handler))
		return identity.Authenticate(protected)
	}
	unsafe := func(handler http.Handler) http.Handler {
		return middleware.RequireSameOrigin(appOrigin, handler)
	}

	mux.Handle("GET /api/seller/listings", sellerRoute("seller.market.listings.manage", h.listListings))
	mux.Handle("POST /api/seller/listings", unsafe(sellerRoute("seller.market.listings.manage", h.createListing)))
	mux.Handle("PATCH /api/seller/listings/{id}", unsafe(sellerRoute("seller.market.listings.manage", h.updateListing)))
	mux.Handle("DELETE /api/seller/listings/{id}", unsafe(sellerRoute("seller.market.listings.manage", h.deleteListing)))
	mux.Handle("GET /api/seller/bids", sellerRoute("seller.market.bids.manage", h.listBids))
	mux.Handle("GET /api/seller/orders", sellerRoute("seller.orders.manage", h.listOrders))
	mux.Handle("PATCH /api/seller/orders/{id}/status", unsafe(sellerRoute("seller.orders.manage", h.updateOrderStatus)))
	mux.Handle("GET /api/seller/reviews", sellerRoute("seller.market.read", h.listReviews))
}

func (h *SellerHandler) listListings(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListListings(r.Context(), principal.UserID)
	if err != nil {
		writeSellerError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": result})
}

func (h *SellerHandler) createListing(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Product       string   `json:"product"`
		Category      string   `json:"category"`
		Variety       string   `json:"variety"`
		Quality       string   `json:"quality"`
		Description   string   `json:"description"`
		Location      string   `json:"location"`
		NearestTown   string   `json:"nearestTown"`
		PickupAddress string   `json:"pickupAddress"`
		PickupLat     *float64 `json:"pickupLat"`
		PickupLng     *float64 `json:"pickupLng"`
		Quantity      float64  `json:"quantityKg"`
		MinimumOrder  *float64 `json:"minimumOrderKg"`
		PricePerKg    float64  `json:"pricePerKg"`
		SaleType      string   `json:"saleType"`
		Status        string   `json:"status"`
		HarvestDate   string   `json:"harvestDate"`
		ExpiresAt     string   `json:"expiresAt"`
		ImageURL      string   `json:"imageUrl"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.CreateListing(r.Context(), principal.UserID, domain.CreateSellerListing{
		Product:       body.Product,
		Category:      body.Category,
		Variety:       body.Variety,
		Quality:       body.Quality,
		Description:   body.Description,
		Location:      body.Location,
		NearestTown:   body.NearestTown,
		PickupAddress: body.PickupAddress,
		PickupLat:     body.PickupLat,
		PickupLng:     body.PickupLng,
		Quantity:      body.Quantity,
		MinimumOrder:  body.MinimumOrder,
		PricePerKg:    body.PricePerKg,
		SaleType:      body.SaleType,
		Status:        body.Status,
		HarvestDate:   body.HarvestDate,
		ExpiresAt:     body.ExpiresAt,
		ImageURL:      body.ImageURL,
	})
	if err != nil {
		writeSellerError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, result)
}

func (h *SellerHandler) updateListing(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Product       *string  `json:"product"`
		Category      *string  `json:"category"`
		Variety       *string  `json:"variety"`
		Quality       *string  `json:"quality"`
		Description   *string  `json:"description"`
		Location      *string  `json:"location"`
		NearestTown   *string  `json:"nearestTown"`
		PickupAddress *string  `json:"pickupAddress"`
		PickupLat     *float64 `json:"pickupLat"`
		PickupLng     *float64 `json:"pickupLng"`
		Quantity      *float64 `json:"quantityKg"`
		MinimumOrder  *float64 `json:"minimumOrderKg"`
		PricePerKg    *float64 `json:"pricePerKg"`
		SaleType      *string  `json:"saleType"`
		Status        *string  `json:"status"`
		HarvestDate   *string  `json:"harvestDate"`
		ExpiresAt     *string  `json:"expiresAt"`
		ImageURL      *string  `json:"imageUrl"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.UpdateListing(r.Context(), principal.UserID, r.PathValue("id"), domain.UpdateSellerListing{
		Product:       body.Product,
		Category:      body.Category,
		Variety:       body.Variety,
		Quality:       body.Quality,
		Description:   body.Description,
		Location:      body.Location,
		NearestTown:   body.NearestTown,
		PickupAddress: body.PickupAddress,
		PickupLat:     body.PickupLat,
		PickupLng:     body.PickupLng,
		Quantity:      body.Quantity,
		MinimumOrder:  body.MinimumOrder,
		PricePerKg:    body.PricePerKg,
		SaleType:      body.SaleType,
		Status:        body.Status,
		HarvestDate:   body.HarvestDate,
		ExpiresAt:     body.ExpiresAt,
		ImageURL:      body.ImageURL,
	})
	if err != nil {
		writeSellerError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, result)
}

func (h *SellerHandler) deleteListing(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	if err := h.service.DeleteListing(r.Context(), principal.UserID, r.PathValue("id")); err != nil {
		writeSellerError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *SellerHandler) listBids(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListBids(r.Context(), principal.UserID)
	if err != nil {
		writeSellerError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": result})
}

func (h *SellerHandler) listOrders(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListOrders(r.Context(), principal.UserID)
	if err != nil {
		writeSellerError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": result})
}

func (h *SellerHandler) updateOrderStatus(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Status string `json:"status"`
		Note   string `json:"note"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.UpdateOrderStatus(r.Context(), principal.UserID, r.PathValue("id"), body.Status, body.Note)
	if err != nil {
		writeSellerError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, result)
}

func (h *SellerHandler) listReviews(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListReviews(r.Context(), principal.UserID)
	if err != nil {
		writeSellerError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, result)
}

func writeSellerError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidInput):
		httpx.Error(w, http.StatusBadRequest, "Check the submitted Seller information.")
	case errors.Is(err, domain.ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "The requested Seller record was not found.")
	case errors.Is(err, domain.ErrConflict):
		httpx.Error(w, http.StatusConflict, "The record cannot be changed in its current state.")
	case errors.Is(err, domain.ErrUnavailable):
		httpx.Error(w, http.StatusServiceUnavailable, "The Seller service is not available.")
	default:
		httpx.Error(w, http.StatusInternalServerError, "The Seller request could not be completed.")
	}
}
