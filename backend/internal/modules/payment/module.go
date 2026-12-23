package payment

import (
	"context"
	"net/http"

	buyerhttp "github.com/paari1023/AgriTech/backend/internal/modules/payment/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/adapters/outbound/postgres"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/application"
	"github.com/paari1023/AgriTech/backend/internal/shared/moduledeps"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type Module struct {
	dependencies   moduledeps.Dependencies
	buyerHandler   *buyerhttp.BuyerHandler
	sellerHandler  *buyerhttp.SellerHandler
	auditorService *application.AuditorLedgerService
	auditorHandler *buyerhttp.AuditorHandler
}

func NewModule(dependencies moduledeps.Dependencies) *Module {
	buyerRepository := postgres.NewBuyerRepository(dependencies.Database)
	buyerService := application.NewBuyerService(buyerRepository)
	sellerRepository := postgres.NewSellerRepository(dependencies.Database)
	sellerService := application.NewSellerService(sellerRepository)
	auditorRepository := postgres.NewAuditorRepository(dependencies.Database)
	auditorService := application.NewAuditorLedgerService(auditorRepository, dependencies.Actors)
	return &Module{
		dependencies:   dependencies,
		buyerHandler:   buyerhttp.NewBuyerHandler(buyerService),
		sellerHandler:  buyerhttp.NewSellerHandler(sellerService),
		auditorService: auditorService,
		auditorHandler: buyerhttp.NewAuditorHandler(auditorService, dependencies.Logger),
	}
}

func (m *Module) GetAuditorLedgerSummary(ctx context.Context, principalID string) (sharedports.PaymentLedgerSummary, error) {
	return m.auditorService.GetAuditorLedgerSummary(ctx, principalID)
}

func (m *Module) Register(mux *http.ServeMux) {
	m.buyerHandler.Register(mux, m.dependencies.Identity)
	m.sellerHandler.Register(mux, m.dependencies.Identity)
	m.auditorHandler.Register(mux, m.dependencies.Identity)
}
