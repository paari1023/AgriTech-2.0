package governance

import (
	"net/http"

	buyerhttp "github.com/paari1023/AgriTech/backend/internal/modules/governance/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/adapters/outbound/postgres"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application"
	"github.com/paari1023/AgriTech/backend/internal/shared/moduledeps"
)

type Module struct {
	dependencies moduledeps.Dependencies
	handler      *buyerhttp.BuyerHandler
}

func NewModule(dependencies moduledeps.Dependencies) *Module {
	repository := postgres.NewBuyerRepository(dependencies.Database)
	service := application.NewBuyerService(repository)
	return &Module{
		dependencies: dependencies,
		handler:      buyerhttp.NewBuyerHandler(service),
	}
}

func (m *Module) Register(mux *http.ServeMux) {
	m.handler.Register(mux, m.dependencies.Identity, m.dependencies.AppOrigin)
}
