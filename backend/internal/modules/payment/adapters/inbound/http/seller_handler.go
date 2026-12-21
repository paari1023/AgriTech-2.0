package http

import (
	"net/http"

	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/application"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
)

type SellerHandler struct {
	service *application.SellerService
}

func NewSellerHandler(service *application.SellerService) *SellerHandler {
	return &SellerHandler{service: service}
}

func (h *SellerHandler) Register(mux *http.ServeMux, identity *identityhttp.Handler) {
	mux.Handle("GET /api/seller/transactions",
		identity.Authenticate(identityhttp.RequireRole("seller",
			identityhttp.RequirePermission("seller.payment.read", http.HandlerFunc(h.listTransactions)))))
}

func (h *SellerHandler) listTransactions(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListSellerTransactions(r.Context(), principal.UserID)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "Seller transaction information could not be loaded.")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": result})
}
