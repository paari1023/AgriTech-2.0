package http

import (
	"net/http"

	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/application"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
)

type BuyerHandler struct {
	service *application.BuyerService
}

func NewBuyerHandler(service *application.BuyerService) *BuyerHandler {
	return &BuyerHandler{service: service}
}

func (h *BuyerHandler) Register(mux *http.ServeMux, identity *identityhttp.Handler) {
	mux.Handle("GET /api/payment/transactions",
		identity.Authenticate(identityhttp.RequireRole("buyer",
			identityhttp.RequirePermission("buyer.payment.read", http.HandlerFunc(h.listTransactions)))))
}

func (h *BuyerHandler) listTransactions(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListBuyerTransactions(r.Context(), principal.UserID)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "Transaction information could not be loaded.")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": result})
}
