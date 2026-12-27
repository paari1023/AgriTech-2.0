package http_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/config"
	govhttp "github.com/paari1023/AgriTech/backend/internal/modules/governance/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	identityapp "github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	identityports "github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	identitydomain "github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type stubGovIdentityRepo struct{ sessions map[string]string }

func (s *stubGovIdentityRepo) IsPhoneRegistered(context.Context, string) (bool, error) {
	return false, nil
}
func (s *stubGovIdentityRepo) CreateFirebaseChallenge(context.Context, string, string, string, []byte, bool) error {
	return nil
}
func (s *stubGovIdentityRepo) RegisterWithChallenge(context.Context, []byte, string, string, []identitydomain.Role, []byte) (identityports.RegistrationSession, error) {
	return identityports.RegistrationSession{}, nil
}
func (s *stubGovIdentityRepo) FindPasswordCredential(context.Context, string) (identityports.PasswordCredential, error) {
	return identityports.PasswordCredential{}, identityports.ErrInvalidCredentials
}
func (s *stubGovIdentityRepo) CreateSession(context.Context, string, int64, []byte) (time.Time, error) {
	return time.Now().Add(time.Hour), nil
}
func (s *stubGovIdentityRepo) LookupSession(_ context.Context, hash []byte) (string, time.Time, error) {
	if uid, ok := s.sessions[string(hash)]; ok {
		return uid, time.Now().Add(time.Hour), nil
	}
	return "", time.Time{}, identityports.ErrInvalidSession
}
func (s *stubGovIdentityRepo) RotateSession(context.Context, []byte, []byte) (time.Time, error) {
	return time.Now().Add(time.Hour), nil
}
func (s *stubGovIdentityRepo) RevokeSession(context.Context, []byte) error { return nil }
func (s *stubGovIdentityRepo) CompletePasswordRecovery(context.Context, []byte, string) (bool, error) {
	return false, nil
}

type stubGovProfileRepo struct {
	profiles map[string]identitydomain.Profile
}

func (s *stubGovProfileRepo) GetProfile(_ context.Context, id string) (identitydomain.Profile, error) {
	if p, ok := s.profiles[id]; ok {
		return p, nil
	}
	return identitydomain.Profile{}, identitydomain.ErrAccountUnavailable
}

type stubSubAdminGovRepo struct {
	resolvedDispute domain.ResolveDisputeInput
}

func (s *stubSubAdminGovRepo) RecordSubAdminAudit(context.Context, string, string, string, map[string]any, map[string]any) error {
	return nil
}
func (s *stubSubAdminGovRepo) GetConsumerAffairsCounts(context.Context, string) (ports.GovernanceSubAdminCounts, error) {
	return ports.GovernanceSubAdminCounts{OpenDisputes: 3, ActiveDemandThresholds: 5}, nil
}
func (s *stubSubAdminGovRepo) ListDemandThresholdsPage(context.Context, string, ports.DemandThresholdFilter) ([]domain.DemandThresholdRecord, int, error) {
	return []domain.DemandThresholdRecord{
		{ID: "dt-1", CropType: "Potato", Region: "Nuwara Eliya", ThresholdQty: 15000, EffectiveFrom: time.Now().UTC()},
	}, 1, nil
}
func (s *stubSubAdminGovRepo) CreateDemandThreshold(_ context.Context, officerID string, input domain.CreateDemandThresholdInput) (domain.DemandThresholdRecord, error) {
	return domain.DemandThresholdRecord{
		ID: "dt-2", CropType: input.CropType, Region: input.Region, ThresholdQty: input.ThresholdQty, SetBy: officerID, EffectiveFrom: time.Now().UTC(),
	}, nil
}
func (s *stubSubAdminGovRepo) ListDisputesPage(context.Context, string, ports.DisputeQueueFilter) ([]domain.GovernanceDisputeRecord, int, error) {
	return []domain.GovernanceDisputeRecord{
		{ID: "disp-1", RaisedBy: "buyer-1", SubjectRef: "order:ord-1", DisputeType: "quality", ResolutionStatus: "open", RaisedDate: time.Now().UTC()},
	}, 1, nil
}
func (s *stubSubAdminGovRepo) UpdateDisputeResolution(_ context.Context, officerID string, input domain.ResolveDisputeInput) (domain.GovernanceDisputeRecord, error) {
	s.resolvedDispute = input
	return domain.GovernanceDisputeRecord{
		ID: input.ID, AssignedTo: officerID, SubjectRef: "order:ord-1", ResolutionStatus: input.ResolutionStatus, RaisedDate: time.Now().UTC(),
	}, nil
}
func (s *stubSubAdminGovRepo) GetAuditorCounts(context.Context, string) (ports.AuditorGovernanceCounts, error) {
	return ports.AuditorGovernanceCounts{TotalAuditEvents: 42, AuditEvents24h: 7, OpenAnomalies: 1, PublishedReports: 3}, nil
}
func (s *stubSubAdminGovRepo) ListAuditLogsPage(context.Context, string, ports.AuditLogFilter) ([]domain.GovernanceAuditEvent, int, error) {
	return []domain.GovernanceAuditEvent{
		{ID: "al-1", ActorName: "Root Admin", ActionType: "sector.created", EntityReference: "sector:1", ActionTime: time.Now().UTC()},
	}, 1, nil
}
func (s *stubSubAdminGovRepo) ListComplianceReportsPage(context.Context, string, ports.ReportFilter) ([]domain.ComplianceAssuranceReport, int, error) {
	return []domain.ComplianceAssuranceReport{
		{ID: "rep-1", ReportType: "quarterly_assurance", SubjectRef: "governance", ReportStatus: "published", GeneratedDate: time.Now().UTC()},
	}, 1, nil
}
func (s *stubSubAdminGovRepo) ListAnomaliesPage(context.Context, string, ports.AnomalyFilter) ([]domain.GovernanceAnomaly, int, error) {
	return []domain.GovernanceAnomaly{
		{ID: "anom-1", AnomalyType: "price_spike", SubjectRef: "crop:onion", Severity: "high", ResolutionStatus: "open", DetectedDate: time.Now().UTC()},
	}, 1, nil
}

type stubLedgerReader struct{}

func (stubLedgerReader) GetAuditorLedgerSummary(context.Context, string) (sharedports.PaymentLedgerSummary, error) {
	return sharedports.PaymentLedgerSummary{TotalTransactions: 18, SettledVolumeLKR: 425000, HeldEscrowCount: 2}, nil
}

func TestSubAdminGovernanceAndReadOnlyAuditorHandlers(t *testing.T) {
	caToken := base64.RawURLEncoding.EncodeToString([]byte("ca-officer-token-1234567890abcde"))
	audToken := base64.RawURLEncoding.EncodeToString([]byte("auditor-ro-token-1234567890abcde"))
	caHash := sha256.Sum256([]byte(caToken))
	audHash := sha256.Sum256([]byte(audToken))

	idRepo := &stubGovIdentityRepo{
		sessions: map[string]string{
			string(caHash[:]):  "ca-user",
			string(audHash[:]): "aud-user",
		},
	}
	profRepo := &stubGovProfileRepo{
		profiles: map[string]identitydomain.Profile{
			"ca-user": {
				ID:          "ca-user",
				DisplayName: "Consumer Officer",
				Status:      "active",
				Roles:       []string{"consumer_affairs_officer"},
				Permissions: []string{"records.read", "records.update", "requests.review"},
			},
			"aud-user": {
				ID:          "aud-user",
				DisplayName: "Platform Auditor",
				Status:      "active",
				Roles:       []string{"auditor"},
				Permissions: []string{"records.read", "reports.read", "audit.logs.read"},
			},
		},
	}
	authSvc := identityapp.New(nil, idRepo, profRepo, identityapp.DevelopmentRoleAuthorization{})
	idHandler := identityhttp.NewHandler(authSvc, config.Config{AppOrigin: "http://localhost:3000"}, slog.New(slog.NewTextHandler(io.Discard, nil)))

	repo := &stubSubAdminGovRepo{}
	svc := application.NewSubAdminGovernanceService(repo, nil, nil, stubLedgerReader{})
	handler := govhttp.NewSubAdminHandler(svc, nil)

	mux := http.NewServeMux()
	handler.Register(mux, idHandler, "http://localhost:3000")

	// 1. Auditor can read audit-logs, overview, and compliance reports
	for _, path := range []string{
		"/api/v1/governance/auditor/overview",
		"/api/v1/governance/audit-logs?page=1&limit=10",
		"/api/v1/governance/reports",
		"/api/v1/governance/anomalies",
	} {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		req.Header.Set("Authorization", "Bearer "+audToken)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200 for auditor on GET %s, got %d: %s", path, rec.Code, rec.Body.String())
		}
	}

	// 2. Auditor is strictly blocked from every mutating Consumer Affairs endpoint
	audMutateDispute := httptest.NewRequest(
		http.MethodPatch,
		"/api/v1/governance/disputes/disp-1",
		bytes.NewBufferString(`{"resolutionStatus":"resolved","resolutionNote":"attempt"}`),
	)
	audMutateDispute.Header.Set("Authorization", "Bearer "+audToken)
	audMutateDispute.Header.Set("Origin", "http://localhost:3000")
	audMutateRec := httptest.NewRecorder()
	mux.ServeHTTP(audMutateRec, audMutateDispute)
	if audMutateRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when auditor attempts dispute mutation, got %d", audMutateRec.Code)
	}

	audCreateThreshold := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/governance/demand-thresholds",
		bytes.NewBufferString(`{"cropType":"Rice","thresholdQty":5000}`),
	)
	audCreateThreshold.Header.Set("Authorization", "Bearer "+audToken)
	audCreateThreshold.Header.Set("Origin", "http://localhost:3000")
	audThresholdRec := httptest.NewRecorder()
	mux.ServeHTTP(audThresholdRec, audCreateThreshold)
	if audThresholdRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when auditor attempts threshold creation, got %d", audThresholdRec.Code)
	}

	// 3. Consumer Affairs Officer cannot access Auditor audit logs
	caAuditReq := httptest.NewRequest(http.MethodGet, "/api/v1/governance/audit-logs", nil)
	caAuditReq.Header.Set("Authorization", "Bearer "+caToken)
	caAuditRec := httptest.NewRecorder()
	mux.ServeHTTP(caAuditRec, caAuditReq)
	if caAuditRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when non-auditor reads auditor logs, got %d", caAuditRec.Code)
	}

	// 4. Consumer Affairs Officer adjudicates dispute successfully
	resolveReq := httptest.NewRequest(
		http.MethodPatch,
		"/api/v1/governance/disputes/disp-1",
		bytes.NewBufferString(`{"resolutionStatus":"resolved","resolutionNote":"Verified buyer evidence and issued partial escrow release."}`),
	)
	resolveReq.Header.Set("Authorization", "Bearer "+caToken)
	resolveReq.Header.Set("Origin", "http://localhost:3000")
	resolveRec := httptest.NewRecorder()
	mux.ServeHTTP(resolveRec, resolveReq)
	if resolveRec.Code != http.StatusOK {
		t.Fatalf("expected 200 resolving dispute, got %d: %s", resolveRec.Code, resolveRec.Body.String())
	}
	if repo.resolvedDispute.ResolutionStatus != "resolved" {
		t.Fatalf("expected resolved status, got %+v", repo.resolvedDispute)
	}
}
