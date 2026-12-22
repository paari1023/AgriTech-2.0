package cropland

import (
	"log/slog"
	"net/http"

	croplandhttp "github.com/paari1023/AgriTech/backend/internal/modules/cropland/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/adapters/outbound/postgres"
	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/application"
	"github.com/paari1023/AgriTech/backend/internal/shared/moduledeps"
)

type Module struct {
	HTTP *croplandhttp.Handler
}

func NewModule(dependencies moduledeps.Dependencies) *Module {
	repo := postgres.New(dependencies.Database)
	service := application.NewService(repo)
	logger := dependencies.Logger
	if logger == nil {
		logger = slog.Default()
	}
	return &Module{
		HTTP: croplandhttp.NewHandler(service, dependencies.Identity, logger),
	}
}

func (m *Module) Register(mux *http.ServeMux) {
	if m == nil || m.HTTP == nil {
		return
	}
	m.HTTP.Register(mux)
}
