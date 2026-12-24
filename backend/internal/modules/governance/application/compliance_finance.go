package application

import (
	"context"
	"fmt"

	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type ComplianceFinanceService struct {
	repo     ports.ComplianceFinanceRepository
	assessor sharedports.CreditRiskAssessor
	auditor  sharedports.AuditRecorder
}

func NewComplianceFinanceService(
	repo ports.ComplianceFinanceRepository,
	assessor sharedports.CreditRiskAssessor,
	auditor sharedports.AuditRecorder,
) *ComplianceFinanceService {
	return &ComplianceFinanceService{
		repo:     repo,
		assessor: assessor,
		auditor:  auditor,
	}
}

// Environmental Officer
func (s *ComplianceFinanceService) GetEnvironmentalOverview(ctx context.Context, actorID string) (domain.EnvironmentalOverview, error) {
	return s.repo.GetEnvironmentalOverview(ctx, actorID)
}

func (s *ComplianceFinanceService) ListEnvironmentalPermits(ctx context.Context, actorID string, filter ports.EnvPermitFilter) ([]domain.EnvironmentalPermit, int64, error) {
	return s.repo.ListEnvironmentalPermits(ctx, actorID, filter)
}

func (s *ComplianceFinanceService) UpdateEnvironmentalPermit(ctx context.Context, actorID, permitID string, in domain.UpdateEnvironmentalPermitInput) (domain.EnvironmentalPermit, error) {
	if !domain.IsValidUUID(permitID) {
		return domain.EnvironmentalPermit{}, fmt.Errorf("%w: permit id must be a valid UUID", domain.ErrGovernanceInvalidInput)
	}
	validated, err := in.Validate()
	if err != nil {
		return domain.EnvironmentalPermit{}, err
	}
	updated, err := s.repo.UpdateEnvironmentalPermit(ctx, actorID, permitID, validated)
	if err != nil {
		return domain.EnvironmentalPermit{}, err
	}
	if s.auditor != nil {
		_ = s.auditor.RecordSubAdminAudit(ctx, actorID, "environmental.permit_updated", "env_permit:"+updated.ID, nil, map[string]any{
			"permitStatus": updated.PermitStatus,
			"district":     updated.District,
		})
	}
	return updated, nil
}

func (s *ComplianceFinanceService) ListEnvironmentalInspections(ctx context.Context, actorID string, filter ports.EnvInspectionFilter) ([]domain.EnvironmentalInspection, int64, error) {
	return s.repo.ListEnvironmentalInspections(ctx, actorID, filter)
}

func (s *ComplianceFinanceService) CreateEnvironmentalInspection(ctx context.Context, actorID string, in domain.CreateEnvironmentalInspectionInput) (domain.EnvironmentalInspection, error) {
	validated, err := in.Validate()
	if err != nil {
		return domain.EnvironmentalInspection{}, err
	}
	created, err := s.repo.CreateEnvironmentalInspection(ctx, actorID, validated)
	if err != nil {
		return domain.EnvironmentalInspection{}, err
	}
	if s.auditor != nil {
		_ = s.auditor.RecordSubAdminAudit(ctx, actorID, "environmental.inspection_scheduled", "env_inspection:"+created.ID, nil, map[string]any{
			"plotLabel":       created.PlotLabel,
			"inspectionScope": created.InspectionScope,
		})
	}
	return created, nil
}

func (s *ComplianceFinanceService) UpdateEnvironmentalInspection(ctx context.Context, actorID, inspectionID string, in domain.UpdateEnvironmentalInspectionInput) (domain.EnvironmentalInspection, error) {
	if !domain.IsValidUUID(inspectionID) {
		return domain.EnvironmentalInspection{}, fmt.Errorf("%w: inspection id must be a valid UUID", domain.ErrGovernanceInvalidInput)
	}
	validated, err := in.Validate()
	if err != nil {
		return domain.EnvironmentalInspection{}, err
	}
	updated, err := s.repo.UpdateEnvironmentalInspection(ctx, actorID, inspectionID, validated)
	if err != nil {
		return domain.EnvironmentalInspection{}, err
	}
	if s.auditor != nil {
		_ = s.auditor.RecordSubAdminAudit(ctx, actorID, "environmental.inspection_updated", "env_inspection:"+updated.ID, nil, map[string]any{
			"inspectionStatus":  updated.InspectionStatus,
			"complianceOutcome": updated.ComplianceOutcome,
		})
	}
	return updated, nil
}

func (s *ComplianceFinanceService) ListEnvironmentalMonitoring(ctx context.Context, actorID string, filter ports.EnvMonitoringFilter) ([]domain.EnvironmentalMonitoringLog, int64, error) {
	return s.repo.ListEnvironmentalMonitoring(ctx, actorID, filter)
}

func (s *ComplianceFinanceService) CreateEnvironmentalMonitoring(ctx context.Context, actorID string, in domain.CreateEnvironmentalMonitoringInput) (domain.EnvironmentalMonitoringLog, error) {
	validated, err := in.Validate()
	if err != nil {
		return domain.EnvironmentalMonitoringLog{}, err
	}
	created, err := s.repo.CreateEnvironmentalMonitoring(ctx, actorID, validated)
	if err != nil {
		return domain.EnvironmentalMonitoringLog{}, err
	}
	if s.auditor != nil {
		_ = s.auditor.RecordSubAdminAudit(ctx, actorID, "environmental.monitoring_logged", "env_monitoring:"+created.ID, nil, map[string]any{
			"metricCategory":   created.MetricCategory,
			"parameterName":    created.ParameterName,
			"complianceStatus": created.ComplianceStatus,
		})
	}
	return created, nil
}

func (s *ComplianceFinanceService) ListEnvironmentalViolations(ctx context.Context, actorID string, filter ports.EnvViolationFilter) ([]domain.EnvironmentalViolation, int64, error) {
	return s.repo.ListEnvironmentalViolations(ctx, actorID, filter)
}

func (s *ComplianceFinanceService) UpdateEnvironmentalViolation(ctx context.Context, actorID, violationID string, in domain.UpdateEnvironmentalViolationInput) (domain.EnvironmentalViolation, error) {
	if !domain.IsValidUUID(violationID) {
		return domain.EnvironmentalViolation{}, fmt.Errorf("%w: violation id must be a valid UUID", domain.ErrGovernanceInvalidInput)
	}
	validated, err := in.Validate()
	if err != nil {
		return domain.EnvironmentalViolation{}, err
	}
	updated, err := s.repo.UpdateEnvironmentalViolation(ctx, actorID, violationID, validated)
	if err != nil {
		return domain.EnvironmentalViolation{}, err
	}
	if s.auditor != nil {
		_ = s.auditor.RecordSubAdminAudit(ctx, actorID, "environmental.violation_updated", "env_violation:"+updated.ID, nil, map[string]any{
			"severity":            updated.Severity,
			"investigationStatus": updated.InvestigationStatus,
		})
	}
	return updated, nil
}

func (s *ComplianceFinanceService) ListEnvironmentalReports(ctx context.Context, actorID string) ([]domain.EnvironmentalReportRow, error) {
	return s.repo.ListEnvironmentalReports(ctx, actorID)
}

// Bank Officer
func (s *ComplianceFinanceService) GetBankOverview(ctx context.Context, actorID string) (domain.BankOfficerOverview, error) {
	return s.repo.GetBankOverview(ctx, actorID)
}

func (s *ComplianceFinanceService) ListFinancialProducts(ctx context.Context, actorID string) ([]domain.FinancialProduct, error) {
	return s.repo.ListFinancialProducts(ctx, actorID)
}

func (s *ComplianceFinanceService) CreateFinancialProduct(ctx context.Context, actorID string, in domain.CreateFinancialProductInput) (domain.FinancialProduct, error) {
	validated, err := in.Validate()
	if err != nil {
		return domain.FinancialProduct{}, err
	}
	created, err := s.repo.CreateFinancialProduct(ctx, actorID, validated)
	if err != nil {
		return domain.FinancialProduct{}, err
	}
	if s.auditor != nil {
		_ = s.auditor.RecordSubAdminAudit(ctx, actorID, "bank.financial_product_created", "financial_plan:"+created.ID, nil, map[string]any{
			"planName":     created.PlanName,
			"interestRate": created.InterestRate,
			"maxAmount":    created.MaxAmount,
		})
	}
	return created, nil
}

func (s *ComplianceFinanceService) ListLoanApplications(ctx context.Context, actorID string, filter ports.LoanApplicationFilter) ([]domain.LoanApplication, int64, error) {
	return s.repo.ListLoanApplications(ctx, actorID, filter)
}

func (s *ComplianceFinanceService) UpdateLoanApplication(ctx context.Context, actorID, applicationID string, in domain.UpdateLoanApplicationInput) (domain.LoanApplication, error) {
	if !domain.IsValidUUID(applicationID) {
		return domain.LoanApplication{}, fmt.Errorf("%w: application id must be a valid UUID", domain.ErrGovernanceInvalidInput)
	}
	validated, err := in.Validate()
	if err != nil {
		return domain.LoanApplication{}, err
	}
	updated, err := s.repo.UpdateLoanApplication(ctx, actorID, applicationID, validated)
	if err != nil {
		return domain.LoanApplication{}, err
	}
	if s.auditor != nil {
		_ = s.auditor.RecordSubAdminAudit(ctx, actorID, "bank.loan_application_updated", "finance_application:"+updated.ID, nil, map[string]any{
			"status":          updated.Status,
			"repaymentStatus": updated.RepaymentStatus,
			"disbursedAmount": updated.DisbursedAmount,
		})
	}
	return updated, nil
}

func (s *ComplianceFinanceService) GetConsentGatedDossier(ctx context.Context, actorID, applicationID string) (domain.ConsentGatedDossier, error) {
	if !domain.IsValidUUID(applicationID) {
		return domain.ConsentGatedDossier{}, fmt.Errorf("%w: application id must be a valid UUID", domain.ErrGovernanceInvalidInput)
	}
	app, err := s.repo.GetLoanApplication(ctx, actorID, applicationID)
	if err != nil {
		return domain.ConsentGatedDossier{}, err
	}
	consent, err := s.repo.GetActiveConsentForApplication(ctx, actorID, applicationID)
	if err != nil {
		return domain.ConsentGatedDossier{}, err
	}
	if consent == nil {
		return domain.ConsentGatedDossier{
			ApplicationID:     app.ID,
			ApplicantName:     app.ApplicantName,
			ConsentGranted:    false,
			LandVerifications: []domain.LandVerificationRecord{},
			Notice:            "Access locked: active farmer data-access consent is required before viewing land or harvest underwriting records.",
		}, nil
	}
	lands, err := s.repo.ListVerifiedLandsForOwner(ctx, actorID, app.UserID)
	if err != nil {
		return domain.ConsentGatedDossier{}, err
	}
	return domain.ConsentGatedDossier{
		ApplicationID:     app.ID,
		ApplicantName:     app.ApplicantName,
		ConsentGranted:    true,
		ConsentScope:      consent.Scope,
		GrantedAt:         &consent.GrantedAt,
		VerifiedLandCount: len(lands),
		LandVerifications: lands,
		Notice:            "Active consent verified. Read-only Land Registry verification records unlocked for underwriting.",
	}, nil
}

func (s *ComplianceFinanceService) RunCreditAssessment(ctx context.Context, actorID, applicationID string) (domain.CreditAssessmentResult, error) {
	if !domain.IsValidUUID(applicationID) {
		return domain.CreditAssessmentResult{}, fmt.Errorf("%w: application id must be a valid UUID", domain.ErrGovernanceInvalidInput)
	}
	app, err := s.repo.GetLoanApplication(ctx, actorID, applicationID)
	if err != nil {
		return domain.CreditAssessmentResult{}, err
	}
	consent, err := s.repo.GetActiveConsentForApplication(ctx, actorID, applicationID)
	if err != nil {
		return domain.CreditAssessmentResult{}, err
	}
	if consent == nil {
		return domain.CreditAssessmentResult{}, domain.ErrGovernanceForbidden
	}
	lands, err := s.repo.ListVerifiedLandsForOwner(ctx, actorID, app.UserID)
	if err != nil {
		return domain.CreditAssessmentResult{}, err
	}
	eval, err := s.assessor.EvaluateCreditRisk(ctx, sharedports.CreditRiskRequest{
		ApplicationID:      app.ID,
		ApplicantUserID:    app.UserID,
		RequestedAmountLKR: app.Amount,
		MaxPlanAmountLKR:   app.PlanMaxAmount,
		TenureMonths:       app.PlanTenureMonths,
		DocumentsVerified:  app.DocumentsVerified,
		VerifiedLandCount:  len(lands),
		ActiveConsentCount: 1,
		District:           app.District,
	})
	if err != nil {
		return domain.CreditAssessmentResult{}, err
	}
	assessmentID, computedAt, err := s.repo.SaveCreditAssessment(
		ctx, actorID, app.ID, app.UserID, eval.ScoreValue, eval.ScoreBand, eval.BasisSummary,
	)
	if err != nil {
		return domain.CreditAssessmentResult{}, err
	}
	if s.auditor != nil {
		_ = s.auditor.RecordSubAdminAudit(ctx, actorID, "bank.credit_assessment_computed", "finance_application:"+app.ID, nil, map[string]any{
			"assessmentId": assessmentID,
			"scoreValue":   eval.ScoreValue,
			"scoreBand":    eval.ScoreBand,
			"modelVersion": eval.ModelVersion,
		})
	}
	return domain.CreditAssessmentResult{
		AssessmentID:      assessmentID,
		ApplicationID:     app.ID,
		ScoreValue:        eval.ScoreValue,
		ScoreBand:         eval.ScoreBand,
		RecommendedAction: eval.RecommendedAction,
		BasisSummary:      eval.BasisSummary,
		ModelVersion:      eval.ModelVersion,
		HumanDecisionNote: eval.HumanDecisionNote,
		ComputedDate:      computedAt,
	}, nil
}

func (s *ComplianceFinanceService) ListDistrictFinancingReports(ctx context.Context, actorID string) ([]domain.DistrictFinancingReportRow, error) {
	return s.repo.ListDistrictFinancingReports(ctx, actorID)
}
