package ports

import (
	"context"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
)

type EnvPermitFilter struct {
	Status     string
	PermitType string
	District   string
	Search     string
	Limit      int
	Offset     int
}

type EnvInspectionFilter struct {
	Status   string
	Scope    string
	District string
	Search   string
	Limit    int
	Offset   int
}

type EnvMonitoringFilter struct {
	Category         string
	ComplianceStatus string
	District         string
	Search           string
	Limit            int
	Offset           int
}

type EnvViolationFilter struct {
	Status        string
	Category      string
	Severity      string
	ComplaintOnly bool
	Search        string
	Limit         int
	Offset        int
}

type LoanApplicationFilter struct {
	Status          string
	RepaymentStatus string
	District        string
	Search          string
	Limit           int
	Offset          int
}

type ActiveConsentRecord struct {
	ID        string
	Scope     string
	GrantedAt time.Time
}

type ComplianceFinanceRepository interface {
	// Environmental Officer
	GetEnvironmentalOverview(ctx context.Context, actorID string) (domain.EnvironmentalOverview, error)
	ListEnvironmentalPermits(ctx context.Context, actorID string, filter EnvPermitFilter) ([]domain.EnvironmentalPermit, int64, error)
	UpdateEnvironmentalPermit(ctx context.Context, actorID, permitID string, in domain.UpdateEnvironmentalPermitInput) (domain.EnvironmentalPermit, error)
	ListEnvironmentalInspections(ctx context.Context, actorID string, filter EnvInspectionFilter) ([]domain.EnvironmentalInspection, int64, error)
	CreateEnvironmentalInspection(ctx context.Context, actorID string, in domain.CreateEnvironmentalInspectionInput) (domain.EnvironmentalInspection, error)
	UpdateEnvironmentalInspection(ctx context.Context, actorID, inspectionID string, in domain.UpdateEnvironmentalInspectionInput) (domain.EnvironmentalInspection, error)
	ListEnvironmentalMonitoring(ctx context.Context, actorID string, filter EnvMonitoringFilter) ([]domain.EnvironmentalMonitoringLog, int64, error)
	CreateEnvironmentalMonitoring(ctx context.Context, actorID string, in domain.CreateEnvironmentalMonitoringInput) (domain.EnvironmentalMonitoringLog, error)
	ListEnvironmentalViolations(ctx context.Context, actorID string, filter EnvViolationFilter) ([]domain.EnvironmentalViolation, int64, error)
	UpdateEnvironmentalViolation(ctx context.Context, actorID, violationID string, in domain.UpdateEnvironmentalViolationInput) (domain.EnvironmentalViolation, error)
	ListEnvironmentalReports(ctx context.Context, actorID string) ([]domain.EnvironmentalReportRow, error)

	// Bank Officer
	GetBankOverview(ctx context.Context, actorID string) (domain.BankOfficerOverview, error)
	ListFinancialProducts(ctx context.Context, actorID string) ([]domain.FinancialProduct, error)
	CreateFinancialProduct(ctx context.Context, actorID string, in domain.CreateFinancialProductInput) (domain.FinancialProduct, error)
	ListLoanApplications(ctx context.Context, actorID string, filter LoanApplicationFilter) ([]domain.LoanApplication, int64, error)
	GetLoanApplication(ctx context.Context, actorID, applicationID string) (domain.LoanApplication, error)
	UpdateLoanApplication(ctx context.Context, actorID, applicationID string, in domain.UpdateLoanApplicationInput) (domain.LoanApplication, error)
	GetActiveConsentForApplication(ctx context.Context, actorID, applicationID string) (*ActiveConsentRecord, error)
	ListVerifiedLandsForOwner(ctx context.Context, actorID, ownerUserID string) ([]domain.LandVerificationRecord, error)
	SaveCreditAssessment(ctx context.Context, actorID, applicationID, applicantUserID string, score float64, band, basis string) (string, time.Time, error)
	ListDistrictFinancingReports(ctx context.Context, actorID string) ([]domain.DistrictFinancingReportRow, error)
}
