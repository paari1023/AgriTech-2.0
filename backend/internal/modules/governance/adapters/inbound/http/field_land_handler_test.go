package http_test

import (
	"bytes"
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
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/adapters/outbound/registry"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	identityapp "github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	identitydomain "github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type stubFieldLandRepo struct {
	recordedDeed domain.RecordLandVerificationInput
}

func (s *stubFieldLandRepo) GetAgriGovernanceCounts(context.Context, string) (ports.AgriGovernanceCounts, error) {
	return ports.AgriGovernanceCounts{
		AssignedFarmers:      14,
		AwaitingVerification: 3,
		UpcomingInspections:  2,
		PendingRequests:      4,
	}, nil
}

func (s *stubFieldLandRepo) ListFarmerVerifications(context.Context, string, ports.FarmerVerificationFilter) ([]domain.FarmerVerification, int64, error) {
	return []domain.FarmerVerification{
		{
			ID:                 "11111111-1111-4111-8111-111111111111",
			FarmerUserID:       "22222222-2222-4222-8222-222222222222",
			FarmerName:         "Nimal Perera",
			District:           "Anuradhapura",
			VerificationStatus: "pending",
		},
	}, 1, nil
}

func (s *stubFieldLandRepo) UpdateFarmerVerification(_ context.Context, _ string, id string, in domain.UpdateFarmerVerificationInput) (domain.FarmerVerification, error) {
	return domain.FarmerVerification{
		ID:                 id,
		VerificationStatus: in.VerificationStatus,
		District:           in.District,
		AssignedArea:       in.AssignedArea,
		OfficerNotes:       in.OfficerNotes,
	}, nil
}

func (s *stubFieldLandRepo) ListFieldInspections(context.Context, string, ports.FieldInspectionFilter) ([]domain.FieldInspection, int64, error) {
	return []domain.FieldInspection{}, 0, nil
}

func (s *stubFieldLandRepo) CreateFieldInspection(_ context.Context, actorID string, in domain.CreateFieldInspectionInput) (domain.FieldInspection, error) {
	return domain.FieldInspection{
		ID:               "33333333-3333-4333-8333-333333333333",
		PlotLabel:        in.PlotLabel,
		District:         in.District,
		InspectionType:   in.InspectionType,
		ScheduledDate:    in.ScheduledDate,
		InspectionStatus: "scheduled",
		InspectorID:      actorID,
		EvidenceRefs:     in.EvidenceRefs,
	}, nil
}

func (s *stubFieldLandRepo) UpdateFieldInspection(_ context.Context, _ string, id string, in domain.UpdateFieldInspectionInput) (domain.FieldInspection, error) {
	return domain.FieldInspection{
		ID:               id,
		InspectionStatus: in.InspectionStatus,
		Findings:         in.Findings,
		EvidenceRefs:     in.EvidenceRefs,
	}, nil
}

func (s *stubFieldLandRepo) ListAssistanceRequests(context.Context, string, ports.AssistanceRequestFilter) ([]domain.AssistanceRequest, int64, error) {
	return []domain.AssistanceRequest{}, 0, nil
}

func (s *stubFieldLandRepo) UpdateAssistanceRequest(_ context.Context, _ string, id string, in domain.UpdateAssistanceRequestInput) (domain.AssistanceRequest, error) {
	return domain.AssistanceRequest{
		ID:            id,
		RequestStatus: in.RequestStatus,
		DecisionNotes: in.DecisionNotes,
	}, nil
}

func (s *stubFieldLandRepo) ListDistrictGovernanceStats(context.Context, string) ([]ports.DistrictGovernanceAgg, error) {
	return []ports.DistrictGovernanceAgg{{District: "Anuradhapura", VerifiedFarmers: 11, PendingFarmers: 3}}, nil
}

func (s *stubFieldLandRepo) GetLandGovernanceCounts(context.Context, string) (ports.LandGovernanceCounts, error) {
	return ports.LandGovernanceCounts{
		PendingVerifications: 2,
		VerifiedLands:        7,
		PendingTransfers:     1,
	}, nil
}

func (s *stubFieldLandRepo) ListLandVerifications(context.Context, string, ports.LandVerificationFilter) ([]domain.LandVerificationRecord, int64, error) {
	return []domain.LandVerificationRecord{
		{
			ID:                "44444444-4444-4444-8444-444444444444",
			PlotID:            "55555555-5555-4555-8555-555555555555",
			PlotLabel:         "North Paddy Block",
			DeedNumber:        "DEED-ANR-0091",
			DecisionStatus:    "verified",
			RegistryReference: "LRO-SIM-ABCD1234",
			VerifiedAt:        time.Now().UTC(),
		},
	}, 1, nil
}

func (s *stubFieldLandRepo) RecordLandVerification(_ context.Context, actorID, registryRef string, in domain.RecordLandVerificationInput) (domain.LandVerificationRecord, error) {
	s.recordedDeed = in
	return domain.LandVerificationRecord{
		ID:                "66666666-6666-4666-8666-666666666666",
		PlotID:            in.PlotID,
		PlotLabel:         in.PlotLabel,
		DeedNumber:        in.DeedNumber,
		ExtentAcres:       in.ExtentAcres,
		BoundaryVerified:  in.BoundaryVerified,
		DecisionStatus:    in.DecisionStatus,
		RegistryReference: registryRef,
		OfficerNotes:      in.OfficerNotes,
		VerifiedBy:        actorID,
		VerifiedAt:        time.Now().UTC(),
	}, nil
}

func (s *stubFieldLandRepo) ListLandTransfers(context.Context, string, ports.LandTransferFilter) ([]domain.LandOwnershipTransfer, int64, error) {
	return []domain.LandOwnershipTransfer{}, 0, nil
}

func (s *stubFieldLandRepo) UpdateLandTransfer(_ context.Context, _ string, id string, in domain.UpdateLandTransferInput) (domain.LandOwnershipTransfer, error) {
	return domain.LandOwnershipTransfer{
		ID:             id,
		TransferStatus: in.TransferStatus,
		DisputeFlag:    in.DisputeFlag,
		DisputeSummary: in.DisputeSummary,
		OfficerNotes:   in.OfficerNotes,
	}, nil
}

type stubCroplandSummary struct{}

func (stubCroplandSummary) GetCroplandVerificationSummary(context.Context, string, []string) (sharedports.CroplandOverviewSummary, error) {
	return sharedports.CroplandOverviewSummary{
		TotalPlots:               9,
		ActiveCultivations:       6,
		PendingPlanReviews:       2,
		ReportedCropDiseases:     1,
		PendingLandVerifications: 4,
		VerifiedLandPlots:        8,
	}, nil
}

func newFieldLandTestMux(t *testing.T) (*http.ServeMux, *stubFieldLandRepo, map[string]string) {
	t.Helper()
	tokens := map[string]string{
		"agri": base64.RawURLEncoding.EncodeToString([]byte("agri-officer-token-1234567890abc")),
		"land": base64.RawURLEncoding.EncodeToString([]byte("land-officer-token-1234567890abc")),
		"bank": base64.RawURLEncoding.EncodeToString([]byte("bank-officer-token-1234567890abc")),
	}
	sessions := map[string]string{}
	hashToken := func(tok string) string {
		h := sha256.Sum256([]byte(tok))
		return string(h[:])
	}
	sessions[hashToken(tokens["agri"])] = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
	sessions[hashToken(tokens["land"])] = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
	sessions[hashToken(tokens["bank"])] = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"

	profiles := map[string]identitydomain.Profile{
		"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa": {
			ID:          "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
			DisplayName: "Agri Officer",
			Status:      "active",
			Roles:       []string{"agriculture_officer"},
			Permissions: []string{"records.read", "records.update", "requests.review", "reports.read"},
		},
		"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb": {
			ID:          "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
			DisplayName: "Land Officer",
			Status:      "active",
			Roles:       []string{"land_registry_officer"},
			Permissions: []string{"records.read", "requests.review"},
		},
		"cccccccc-cccc-4ccc-8ccc-cccccccccccc": {
			ID:          "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
			DisplayName: "Bank Officer",
			Status:      "active",
			Roles:       []string{"bank_officer"},
			Permissions: []string{"records.read"},
		},
	}

	idSvc := identityapp.New(
		nil,
		&stubGovIdentityRepo{sessions: sessions},
		&stubGovProfileRepo{profiles: profiles},
		identityapp.DevelopmentRoleAuthorization{},
	)
	cfg := config.Config{AppOrigin: "http://localhost:3000"}
	idHandler := identityhttp.NewHandler(idSvc, cfg, slog.New(slog.NewTextHandler(io.Discard, nil)))

	repo := &stubFieldLandRepo{}
	svc := application.NewFieldLandGovernanceService(
		repo,
		nil,
		stubCroplandSummary{},
		registry.NewSimulatedDeedRegistryVerifier(),
		nil,
	)
	handler := govhttp.NewFieldLandHandler(svc, slog.New(slog.NewTextHandler(io.Discard, nil)))
	mux := http.NewServeMux()
	handler.Register(mux, idHandler, cfg.AppOrigin)
	return mux, repo, tokens
}

func TestAgricultureOfficerOverviewAndRBAC(t *testing.T) {
	mux, _, tokens := newFieldLandTestMux(t)

	// Agriculture officer succeeds and merges cropland KPIs
	req := httptest.NewRequest(http.MethodGet, "/api/v1/governance/agriculture-officer/overview", nil)
	req.Header.Set("Authorization", "Bearer "+tokens["agri"])
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var resp struct {
		Data domain.AgricultureOfficerOverview `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if resp.Data.AssignedFarmers != 14 || resp.Data.ActiveCultivations != 6 || resp.Data.ReportedCropDiseases != 1 {
		t.Fatalf("unexpected overview payload: %+v", resp.Data)
	}

	// Land registry officer cannot access Agriculture Officer overview
	reqForbidden := httptest.NewRequest(http.MethodGet, "/api/v1/governance/agriculture-officer/overview", nil)
	reqForbidden.Header.Set("Authorization", "Bearer "+tokens["land"])
	recForbidden := httptest.NewRecorder()
	mux.ServeHTTP(recForbidden, reqForbidden)
	if recForbidden.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for wrong role, got %d", recForbidden.Code)
	}
}

func TestLandVerificationHistorySharedReadAndSimulatedApproval(t *testing.T) {
	mux, repo, tokens := newFieldLandTestMux(t)

	// Bank officer can read land verification history (read-only exposure)
	reqRead := httptest.NewRequest(http.MethodGet, "/api/v1/governance/land-verifications/history", nil)
	reqRead.Header.Set("Authorization", "Bearer "+tokens["bank"])
	recRead := httptest.NewRecorder()
	mux.ServeHTTP(recRead, reqRead)
	if recRead.Code != http.StatusOK {
		t.Fatalf("expected 200 for bank officer reading land verification history, got %d: %s", recRead.Code, recRead.Body.String())
	}

	// Bank officer cannot record land verification
	payload := []byte(`{"plotLabel":"Block A","deedNumber":"DEED-101","extentAcres":2.5,"boundaryVerified":true,"decisionStatus":"verified","officerNotes":"Checked"}`)
	reqBankPost := httptest.NewRequest(http.MethodPost, "/api/v1/governance/land-verifications/55555555-5555-4555-8555-555555555555/review", bytes.NewReader(payload))
	reqBankPost.Header.Set("Authorization", "Bearer "+tokens["bank"])
	reqBankPost.Header.Set("Origin", "http://localhost:3000")
	recBankPost := httptest.NewRecorder()
	mux.ServeHTTP(recBankPost, reqBankPost)
	if recBankPost.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for bank officer mutating land verification, got %d", recBankPost.Code)
	}

	// Land registry officer records simulated deed verification with same-origin header
	reqLandPost := httptest.NewRequest(http.MethodPost, "/api/v1/governance/land-verifications/55555555-5555-4555-8555-555555555555/review", bytes.NewReader(payload))
	reqLandPost.Header.Set("Authorization", "Bearer "+tokens["land"])
	reqLandPost.Header.Set("Origin", "http://localhost:3000")
	recLandPost := httptest.NewRecorder()
	mux.ServeHTTP(recLandPost, reqLandPost)
	if recLandPost.Code != http.StatusCreated {
		t.Fatalf("expected 201 for land registry officer verification, got %d: %s", recLandPost.Code, recLandPost.Body.String())
	}
	if repo.recordedDeed.DeedNumber != "DEED-101" {
		t.Fatalf("expected recorded deed DEED-101, got %q", repo.recordedDeed.DeedNumber)
	}
}
