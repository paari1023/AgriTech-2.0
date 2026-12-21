package http

import (
	"errors"
	"net/http"

	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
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
	buyerRoute := func(permission string, handler http.HandlerFunc) http.Handler {
		return identity.Authenticate(identityhttp.RequireRole("buyer",
			identityhttp.RequirePermission(permission, handler)))
	}
	mux.Handle("GET /api/governance/demand-thresholds", buyerRoute("buyer.insights.read", h.listThresholds))
	mux.Handle("GET /api/governance/disputes", buyerRoute("buyer.disputes.manage", h.listDisputes))
	mux.Handle("POST /api/governance/disputes", middleware.RequireSameOrigin(appOrigin,
		buyerRoute("buyer.disputes.manage", h.createDispute)))
}

func (h *BuyerHandler) listThresholds(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListDemandThresholds(r.Context(), principal.UserID)
	if err != nil {
		writeBuyerGovernanceError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": result})
}

func (h *BuyerHandler) listDisputes(w http.ResponseWriter, r *http.Request) {
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.ListBuyerDisputes(r.Context(), principal.UserID)
	if err != nil {
		writeBuyerGovernanceError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, map[string]any{"items": result})
}

func (h *BuyerHandler) createDispute(w http.ResponseWriter, r *http.Request) {
	var body struct {
		OrderID     string `json:"orderId"`
		DisputeType string `json:"disputeType"`
		Description string `json:"description"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	result, err := h.service.CreateBuyerDispute(r.Context(), principal.UserID, domain.CreateBuyerDispute{
		OrderID:     body.OrderID,
		DisputeType: body.DisputeType,
		Description: body.Description,
	})
	if err != nil {
		writeBuyerGovernanceError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, result)
}

func writeBuyerGovernanceError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrBuyerInvalidInput):
		httpx.Error(w, http.StatusBadRequest, "Check the dispute details.")
	case errors.Is(err, domain.ErrBuyerConflict):
		httpx.Error(w, http.StatusConflict, "The order cannot be used for this dispute.")
	case errors.Is(err, domain.ErrBuyerUnavailable):
		httpx.Error(w, http.StatusServiceUnavailable, "The governance service is not available.")
	default:
		httpx.Error(w, http.StatusInternalServerError, "The governance request could not be completed.")
	}
}
