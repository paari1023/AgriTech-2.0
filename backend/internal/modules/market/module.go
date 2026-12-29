package market

import (
	"context"
	"net/http"

	buyerhttp "github.com/paari1023/AgriTech/backend/internal/modules/market/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/adapters/outbound/nominatim"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/adapters/outbound/postgres"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/application"
	"github.com/paari1023/AgriTech/backend/internal/shared/moduledeps"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type Module struct {
	dependencies           moduledeps.Dependencies
	buyerHandler           *buyerhttp.BuyerHandler
	sellerHandler          *buyerhttp.SellerHandler
	consumerAffairsService *application.ConsumerAffairsService
	consumerAffairsHandler *buyerhttp.ConsumerAffairsHandler
}

func NewModule(dependencies moduledeps.Dependencies) *Module {
	buyerRepository := postgres.NewBuyerRepository(dependencies.Database)
	geocoder := nominatim.NewClient()
	buyerService := application.NewBuyerService(buyerRepository).WithGeocoder(geocoder)
	sellerRepository := postgres.NewSellerRepository(dependencies.Database)
	sellerService := application.NewSellerService(sellerRepository)
	caRepository := postgres.NewConsumerAffairsRepository(dependencies.Database)
	caService := application.NewConsumerAffairsService(caRepository, dependencies.Actors, dependencies.Auditor)
	return &Module{
		dependencies:           dependencies,
		buyerHandler:           buyerhttp.NewBuyerHandler(buyerService),
		sellerHandler:          buyerhttp.NewSellerHandler(sellerService),
		consumerAffairsService: caService,
		consumerAffairsHandler: buyerhttp.NewConsumerAffairsHandler(caService, dependencies.Logger),
	}
}

func (m *Module) SetAuditRecorder(auditor sharedports.AuditRecorder) {
	if m.consumerAffairsService != nil {
		m.consumerAffairsService.SetAuditRecorder(auditor)
	}
}

func (m *Module) GetPriceRecordsSummary(ctx context.Context, principalID string) (sharedports.MarketPriceSummary, error) {
	return m.consumerAffairsService.GetPriceRecordsSummary(ctx, principalID)
}

func (m *Module) Register(mux *http.ServeMux) {
	m.buyerHandler.Register(mux, m.dependencies.Identity, m.dependencies.AppOrigin)
	m.sellerHandler.Register(mux, m.dependencies.Identity, m.dependencies.AppOrigin)
	m.consumerAffairsHandler.Register(mux, m.dependencies.Identity, m.dependencies.AppOrigin)
}
