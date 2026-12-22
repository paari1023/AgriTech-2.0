package inventory

import (
	"net/http"

	inventoryhttp "github.com/paari1023/AgriTech/backend/internal/modules/inventory/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/adapters/outbound/postgres"
	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/application"
	"github.com/paari1023/AgriTech/backend/internal/shared/moduledeps"
)

type Module struct {
	dependencies moduledeps.Dependencies
	HTTP         *inventoryhttp.Handler
	buyerHandler *inventoryhttp.BuyerHandler
}

func NewModule(dependencies moduledeps.Dependencies) *Module {
	warehouseRepo := postgres.NewWarehouseRepository(dependencies.Database)
	warehouseService := application.NewWarehouseService(warehouseRepo)
	warehouseHandler := inventoryhttp.NewHandler(warehouseService, dependencies.Identity, dependencies.AppOrigin).WithLogger(dependencies.Logger)

	buyerRepo := postgres.NewBuyerRepository(dependencies.Database)
	buyerService := application.NewBuyerService(buyerRepo)

	return &Module{
		dependencies: dependencies,
		HTTP:         warehouseHandler,
		buyerHandler: inventoryhttp.NewBuyerHandler(buyerService),
	}
}

func (m *Module) Register(mux *http.ServeMux) {
	if m.HTTP != nil {
		m.HTTP.Register(mux)
	}
	if m.buyerHandler != nil {
		m.buyerHandler.Register(mux, m.dependencies.Identity, m.dependencies.AppOrigin)
	}
}
