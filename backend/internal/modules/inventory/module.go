package inventory

import (
	"net/http"

	"github.com/paari1023/AgriTech/backend/internal/shared/moduledeps"
)

type Module struct{}

func NewModule(_ moduledeps.Dependencies) *Module {
	return &Module{}
}

func (m *Module) Register(_ *http.ServeMux) {}
