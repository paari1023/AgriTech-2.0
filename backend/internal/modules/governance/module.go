package governance

import (
	"context"
	"net/http"

	buyerhttp "github.com/paari1023/AgriTech/backend/internal/modules/governance/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/adapters/outbound/credit"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/adapters/outbound/postgres"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/adapters/outbound/registry"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application"
	"github.com/paari1023/AgriTech/backend/internal/shared/moduledeps"
)

type Module struct {
	dependencies             moduledeps.Dependencies
	handler                  *buyerhttp.BuyerHandler
	subAdminService          *application.SubAdminGovernanceService
	subAdminHandler          *buyerhttp.SubAdminHandler
	fieldLandHandler         *buyerhttp.FieldLandHandler
	complianceFinanceHandler *buyerhttp.ComplianceFinanceHandler
}

func NewModule(dependencies moduledeps.Dependencies) *Module {
	repository := postgres.NewBuyerRepository(dependencies.Database)
	service := application.NewBuyerService(repository)
	subAdminRepo := postgres.NewSubAdminRepository(dependencies.Database)
	subAdminService := application.NewSubAdminGovernanceService(
		subAdminRepo,
		dependencies.Actors,
		dependencies.MarketPrices,
		dependencies.PaymentLedger,
	)
	fieldLandRepo := postgres.NewFieldLandRepository(dependencies.Database)
	fieldLandService := application.NewFieldLandGovernanceService(
		fieldLandRepo,
		dependencies.Actors,
		dependencies.Cropland,
		registry.NewSimulatedDeedRegistryVerifier(),
		subAdminService,
	)
	complianceFinanceRepo := postgres.NewComplianceFinanceRepository(dependencies.Database)
	complianceFinanceService := application.NewComplianceFinanceService(
		complianceFinanceRepo,
		credit.NewStubCreditRiskAssessor(),
		subAdminService,
	)
	return &Module{
		dependencies:             dependencies,
		handler:                  buyerhttp.NewBuyerHandler(service),
		subAdminService:          subAdminService,
		subAdminHandler:          buyerhttp.NewSubAdminHandler(subAdminService, dependencies.Logger),
		fieldLandHandler:         buyerhttp.NewFieldLandHandler(fieldLandService, dependencies.Logger),
		complianceFinanceHandler: buyerhttp.NewComplianceFinanceHandler(complianceFinanceService, dependencies.Logger),
	}
}

func (m *Module) RecordSubAdminAudit(
	ctx context.Context,
	actorID, actionType, entityReference string,
	oldValue, newValue map[string]any,
) error {
	return m.subAdminService.RecordSubAdminAudit(ctx, actorID, actionType, entityReference, oldValue, newValue)
}

func (m *Module) Register(mux *http.ServeMux) {
	m.handler.Register(mux, m.dependencies.Identity, m.dependencies.AppOrigin)
	m.subAdminHandler.Register(mux, m.dependencies.Identity, m.dependencies.AppOrigin)
	m.fieldLandHandler.Register(mux, m.dependencies.Identity, m.dependencies.AppOrigin)
	m.complianceFinanceHandler.Register(mux, m.dependencies.Identity, m.dependencies.AppOrigin)
}
