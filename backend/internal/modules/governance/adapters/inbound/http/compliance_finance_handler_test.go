package http_test

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/config"
	govhttp "github.com/paari1023/AgriTech/backend/internal/modules/governance/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/adapters/outbound/credit"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	identityapp "github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	identitydomain "github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

type stubComplianceFinanceRepo struct {
	consentGranted bool
}

func (s *stubComplianceFinanceRepo) GetEnvironmentalOverview(context.Context, string) (domain.EnvironmentalOverview, error) {
	return domain.EnvironmentalOverview{PendingInspections: 3, ComplianceRatePct: 87.5, ReportedViolations: 2, PendingPermits: 4, ActiveComplaints: 1}, nil
}
func (s *stubComplianceFinanceRepo) ListEnvironmentalPermits(context.Context, string, ports.EnvPermitFilter) ([]domain.EnvironmentalPermit, int64, error) {
	return []domain.EnvironmentalPermit{}, 0, nil
}
func (s *stubComplianceFinanceRepo) UpdateEnvironmentalPermit(_ context.Context, _, id string, in domain.UpdateEnvironmentalPermitInput) (domain.EnvironmentalPermit, error) {
	return domain.EnvironmentalPermit{ID: id, PermitStatus: in.PermitStatus}, nil
}
func (s *stubComplianceFinanceRepo) ListEnvironmentalInspections(context.Context, string, ports.EnvInspectionFilter) ([]domain.EnvironmentalInspection, int64, error) {
	return []domain.EnvironmentalInspection{}, 0, nil
}
func (s *stubComplianceFinanceRepo) CreateEnvironmentalInspection(_ context.Context, actorID string, in domain.CreateEnvironmentalInspectionInput) (domain.EnvironmentalInspection, error) {
	return domain.EnvironmentalInspection{ID: "11111111-1111-4111-8111-111111111111", PlotLabel: in.PlotLabel, InspectorID: actorID}, nil
}
func (s *stubComplianceFinanceRepo) UpdateEnvironmentalInspection(_ context.Context, _, id string, in domain.UpdateEnvironmentalInspectionInput) (domain.EnvironmentalInspection, error) {
	return domain.EnvironmentalInspection{ID: id, InspectionStatus: in.InspectionStatus}, nil
}
func (s *stubComplianceFinanceRepo) ListEnvironmentalMonitoring(context.Context, string, ports.EnvMonitoringFilter) ([]domain.EnvironmentalMonitoringLog, int64, error) {
	return []domain.EnvironmentalMonitoringLog{}, 0, nil
}
func (s *stubComplianceFinanceRepo) CreateEnvironmentalMonitoring(_ context.Context, actorID string, in domain.CreateEnvironmentalMonitoringInput) (domain.EnvironmentalMonitoringLog, error) {
	return domain.EnvironmentalMonitoringLog{ID: "22222222-2222-4222-8222-222222222222", ParameterName: in.ParameterName, RecordedBy: actorID}, nil
}
func (s *stubComplianceFinanceRepo) ListEnvironmentalViolations(context.Context, string, ports.EnvViolationFilter) ([]domain.EnvironmentalViolation, int64, error) {
	return []domain.EnvironmentalViolation{}, 0, nil
}
func (s *stubComplianceFinanceRepo) UpdateEnvironmentalViolation(_ context.Context, _, id string, in domain.UpdateEnvironmentalViolationInput) (domain.EnvironmentalViolation, error) {
	return domain.EnvironmentalViolation{ID: id, InvestigationStatus: in.InvestigationStatus}, nil
}
func (s *stubComplianceFinanceRepo) ListEnvironmentalReports(context.Context, string) ([]domain.EnvironmentalReportRow, error) {
	return []domain.EnvironmentalReportRow{}, nil
}
func (s *stubComplianceFinanceRepo) GetBankOverview(context.Context, string) (domain.BankOfficerOverview, error) {
	return domain.BankOfficerOverview{TotalLoans: 12, PendingLoans: 3, ApprovedLoans: 7, RejectedLoans: 2, TotalFinancingValue: 4500000}, nil
}
func (s *stubComplianceFinanceRepo) ListFinancialProducts(context.Context, string) ([]domain.FinancialProduct, error) {
	return []domain.FinancialProduct{}, nil
}
func (s *stubComplianceFinanceRepo) CreateFinancialProduct(_ context.Context, _ string, in domain.CreateFinancialProductInput) (domain.FinancialProduct, error) {
	return domain.FinancialProduct{ID: "33333333-3333-4333-8333-333333333333", PlanName: in.PlanName}, nil
}
func (s *stubComplianceFinanceRepo) ListLoanApplications(context.Context, string, ports.LoanApplicationFilter) ([]domain.LoanApplication, int64, error) {
	return []domain.LoanApplication{}, 0, nil
}
func (s *stubComplianceFinanceRepo) GetLoanApplication(_ context.Context, _, id string) (domain.LoanApplication, error) {
	return domain.LoanApplication{
		ID:                id,
		UserID:            "99999999-9999-4999-8999-999999999999",
		ApplicantName:     "Kamal Bandara",
		Amount:            450000,
		PlanMaxAmount:     1500000,
		PlanTenureMonths:  12,
		DocumentsVerified: true,
		District:          "Anuradhapura",
	}, nil
}
func (s *stubComplianceFinanceRepo) UpdateLoanApplication(_ context.Context, _, id string, in domain.UpdateLoanApplicationInput) (domain.LoanApplication, error) {
	return domain.LoanApplication{ID: id, Status: in.Status}, nil
}
func (s *stubComplianceFinanceRepo) GetActiveConsentForApplication(context.Context, string, string) (*ports.ActiveConsentRecord, error) {
	if !s.consentGranted {
		return nil, nil
	}
	return &ports.ActiveConsentRecord{ID: "consent-1", Scope: "farmer_profile,land_verification", GrantedAt: time.Now().UTC()}, nil
}
func (s *stubComplianceFinanceRepo) ListVerifiedLandsForOwner(context.Context, string, string) ([]domain.LandVerificationRecord, error) {
	return []domain.LandVerificationRecord{{ID: "lv-1", PlotLabel: "North Paddy Block", DecisionStatus: "verified"}}, nil
}
func (s *stubComplianceFinanceRepo) SaveCreditAssessment(context.Context, string, string, string, float64, string, string) (string, time.Time, error) {
	return "assess-1", time.Now().UTC(), nil
}
func (s *stubComplianceFinanceRepo) ListDistrictFinancingReports(context.Context, string) ([]domain.DistrictFinancingReportRow, error) {
	return []domain.DistrictFinancingReportRow{}, nil
}

func TestConsentGatedCreditAssessmentAndRBAC(t *testing.T) {
	envToken := base64.RawURLEncoding.EncodeToString([]byte("env-officer-token-1234567890abcd"))
	bankToken := base64.RawURLEncoding.EncodeToString([]byte("bank-officer-token-1234567890abc"))
	envHash := sha256.Sum256([]byte(envToken))
	bankHash := sha256.Sum256([]byte(bankToken))

	idSvc := identityapp.New(
		nil,
		&stubGovIdentityRepo{sessions: map[string]string{
			string(envHash[:]):  "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
			string(bankHash[:]): "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
		}},
		&stubGovProfileRepo{profiles: map[string]identitydomain.Profile{
			"dddddddd-dddd-4ddd-8ddd-dddddddddddd": {
				ID:          "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
				DisplayName: "Env Officer",
				Status:      "active",
				Roles:       []string{"environmental_officer"},
				Permissions: []string{"records.read", "records.update", "requests.review", "reports.read"},
			},
			"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee": {
				ID:          "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
				DisplayName: "Bank Officer",
				Status:      "active",
				Roles:       []string{"bank_officer"},
				Permissions: []string{"records.read", "records.update", "requests.review", "reports.read"},
			},
		}},
		identityapp.DevelopmentRoleAuthorization{},
	)
	cfg := config.Config{AppOrigin: "http://localhost:3000"}
	idHandler := identityhttp.NewHandler(idSvc, cfg, slog.New(slog.NewTextHandler(io.Discard, nil)))

	repo := &stubComplianceFinanceRepo{consentGranted: false}
	svc := application.NewComplianceFinanceService(repo, credit.NewStubCreditRiskAssessor(), nil)
	handler := govhttp.NewComplianceFinanceHandler(svc, slog.New(slog.NewTextHandler(io.Discard, nil)))
	mux := http.NewServeMux()
	handler.Register(mux, idHandler, cfg.AppOrigin)

	// 1. Environmental officer gets overview
	reqEnv := httptest.NewRequest(http.MethodGet, "/api/v1/governance/environmental/overview", nil)
	reqEnv.Header.Set("Authorization", "Bearer "+envToken)
	recEnv := httptest.NewRecorder()
	mux.ServeHTTP(recEnv, reqEnv)
	if recEnv.Code != http.StatusOK {
		t.Fatalf("expected 200 for env officer overview, got %d", recEnv.Code)
	}

	// 2. Bank officer cannot run AI credit assessment when consent is missing (fail-closed 403)
	appID := "77777777-7777-4777-8777-777777777777"
	reqDenied := httptest.NewRequest(http.MethodPost, "/api/v1/governance/bank/applications/"+appID+"/credit-assessment", nil)
	reqDenied.Header.Set("Authorization", "Bearer "+bankToken)
	reqDenied.Header.Set("Origin", "http://localhost:3000")
	recDenied := httptest.NewRecorder()
	mux.ServeHTTP(recDenied, reqDenied)
	if recDenied.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when farmer consent is absent, got %d", recDenied.Code)
	}

	// 3. Once consent is active, Bank officer can run stubbed AI credit assessment
	repo.consentGranted = true
	reqAllowed := httptest.NewRequest(http.MethodPost, "/api/v1/governance/bank/applications/"+appID+"/credit-assessment", nil)
	reqAllowed.Header.Set("Authorization", "Bearer "+bankToken)
	reqAllowed.Header.Set("Origin", "http://localhost:3000")
	recAllowed := httptest.NewRecorder()
	mux.ServeHTTP(recAllowed, reqAllowed)
	if recAllowed.Code != http.StatusCreated {
		t.Fatalf("expected 201 when farmer consent is active, got %d: %s", recAllowed.Code, recAllowed.Body.String())
	}
	var resp struct {
		Data domain.CreditAssessmentResult `json:"data"`
	}
	if err := json.Unmarshal(recAllowed.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if resp.Data.ScoreValue < 700 || resp.Data.ModelVersion != "agritech-credit-stub-v1" {
		t.Fatalf("unexpected credit assessment payload: %+v", resp.Data)
	}
}
