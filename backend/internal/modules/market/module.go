package market

import (
	"net/http"

	buyerhttp "github.com/paari1023/AgriTech/backend/internal/modules/market/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/adapters/outbound/postgres"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/application"
	"github.com/paari1023/AgriTech/backend/internal/shared/moduledeps"
)

type Module struct {
	dependencies  moduledeps.Dependencies
	buyerHandler  *buyerhttp.BuyerHandler
	sellerHandler *buyerhttp.SellerHandler
}

func NewModule(dependencies moduledeps.Dependencies) *Module {
	buyerRepository := postgres.NewBuyerRepository(dependencies.Database)
	buyerService := application.NewBuyerService(buyerRepository)
	sellerRepository := postgres.NewSellerRepository(dependencies.Database)
	sellerService := application.NewSellerService(sellerRepository)
	return &Module{
		dependencies:  dependencies,
		buyerHandler:  buyerhttp.NewBuyerHandler(buyerService),
		sellerHandler: buyerhttp.NewSellerHandler(sellerService),
	}
}

func (m *Module) Register(mux *http.ServeMux) {
	m.buyerHandler.Register(mux, m.dependencies.Identity, m.dependencies.AppOrigin)
	m.sellerHandler.Register(mux, m.dependencies.Identity, m.dependencies.AppOrigin)
}
