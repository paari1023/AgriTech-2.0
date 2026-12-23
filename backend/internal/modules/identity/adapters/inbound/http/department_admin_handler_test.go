package identityhttp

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
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type stubDeptIdentityRepo struct {
	sessions map[string]string
}

func (s *stubDeptIdentityRepo) IsPhoneRegistered(context.Context, string) (bool, error) {
	return false, nil
}
func (s *stubDeptIdentityRepo) CreateFirebaseChallenge(context.Context, string, string, string, []byte, bool) error {
	return nil
}
func (s *stubDeptIdentityRepo) RegisterWithChallenge(context.Context, []byte, string, string, []domain.Role, []byte) (ports.RegistrationSession, error) {
	return ports.RegistrationSession{}, nil
}
func (s *stubDeptIdentityRepo) FindPasswordCredential(context.Context, string) (ports.PasswordCredential, error) {
	return ports.PasswordCredential{}, ports.ErrInvalidCredentials
}
func (s *stubDeptIdentityRepo) CreateSession(context.Context, string, int64, []byte) (time.Time, error) {
	return time.Now().Add(time.Hour), nil
}
func (s *stubDeptIdentityRepo) LookupSession(_ context.Context, hash []byte) (string, time.Time, error) {
	if uid, ok := s.sessions[string(hash)]; ok {
		return uid, time.Now().Add(time.Hour), nil
	}
	return "", time.Time{}, ports.ErrInvalidSession
}
func (s *stubDeptIdentityRepo) RotateSession(context.Context, []byte, []byte) (time.Time, error) {
	return time.Now().Add(time.Hour), nil
}
func (s *stubDeptIdentityRepo) RevokeSession(context.Context, []byte) error { return nil }
func (s *stubDeptIdentityRepo) CompletePasswordRecovery(context.Context, []byte, string) (bool, error) {
	return false, nil
}

type stubDeptProfileRepo struct {
	profiles map[string]domain.Profile
}

func (s *stubDeptProfileRepo) GetProfile(_ context.Context, userID string) (domain.Profile, error) {
	if p, ok := s.profiles[userID]; ok {
		return p, nil
	}
	return domain.Profile{}, domain.ErrAccountUnavailable
}

type stubDeptAdminRepo struct {
	lastStatusAssignment string
	lastStatusAction     string
	lastReviewDecision   string
}

func (s *stubDeptAdminRepo) ResolveActors(_ context.Context, _ string, userIDs []string) (map[string]sharedports.ActorSummary, error) {
	out := make(map[string]sharedports.ActorSummary, len(userIDs))
	for _, id := range userIDs {
		out[id] = sharedports.ActorSummary{UserID: id, DisplayName: "Actor " + id}
	}
	return out, nil
}

func (s *stubDeptAdminRepo) GetDepartmentOverview(_ context.Context, _ string) (domain.DepartmentAdminOverview, error) {
	return domain.DepartmentAdminOverview{
		ActiveUnits:         3,
		TotalStaff:          12,
		ActiveStaff:         11,
		SuspendedStaff:      1,
		PendingRequests:     2,
		ReviewedRequests30d: 8,
	}, nil
}

func (s *stubDeptAdminRepo) ListDepartmentUnits(_ context.Context, _ string) ([]domain.DepartmentUnitSummary, error) {
	return []domain.DepartmentUnitSummary{
		{ID: "u-1", SectorID: "sec-1", SectorCode: "agriculture", SectorName: "Agriculture", UnitType: "Regional Office", Code: "kandy-ro", Name: "Kandy Regional Office", Status: "active", StaffCount: 5},
	}, nil
}

func (s *stubDeptAdminRepo) ListDepartmentStaff(_ context.Context, _ string, _ ports.DepartmentStaffFilter) ([]domain.DepartmentStaffMember, int, error) {
	return []domain.DepartmentStaffMember{
		{
			AssignmentID:     "asg-1",
			UserID:           "staff-1",
			Name:             "Nimal Perera",
			Email:            "nimal@agri.gov.lk",
			RoleCode:         "agriculture_officer",
			SectorName:       "Agriculture",
			UnitName:         "Kandy Regional Office",
			ScopeLevel:       "unit",
			Permissions:      []string{"records.read"},
			AccountStatus:    "active",
			AssignmentStatus: "active",
			AssignedAt:       time.Now().UTC(),
		},
	}, 1, nil
}

func (s *stubDeptAdminRepo) SetDepartmentStaffStatus(_ context.Context, _, assignmentID, action, _ string) error {
	s.lastStatusAssignment = assignmentID
	s.lastStatusAction = action
	return nil
}

func (s *stubDeptAdminRepo) ListDepartmentAccessRequests(_ context.Context, _ string, _ ports.DepartmentRequestFilter) ([]domain.AccessRequest, int, error) {
	return []domain.AccessRequest{
		{
			ID:                  "req-1",
			UserID:              "applicant-1",
			RequesterName:       "Kasun Silva",
			RequesterEmail:      "kasun@agri.gov.lk",
			RequestedSectorID:   "sec-1",
			RequestedSectorName: "Agriculture",
			RequestedRoleCode:   "agriculture_officer",
			Status:              "pending",
			CreatedAt:           time.Now().UTC(),
		},
	}, 1, nil
}

func (s *stubDeptAdminRepo) ReviewDepartmentAccessRequest(_ context.Context, _ string, input ports.DepartmentReviewRequestInput) error {
	s.lastReviewDecision = input.Decision
	return nil
}

func TestDepartmentAdminRoutesEnforceRolePermissionAndSameOrigin(t *testing.T) {
	deptToken := base64.RawURLEncoding.EncodeToString([]byte("dept-admin-token-1234567890abcde"))
	auditorToken := base64.RawURLEncoding.EncodeToString([]byte("auditor-token-1234567890abcdef12"))
	deptHash := sha256.Sum256([]byte(deptToken))
	auditorHash := sha256.Sum256([]byte(auditorToken))

	idRepo := &stubDeptIdentityRepo{
		sessions: map[string]string{
			string(deptHash[:]):    "dept-user-1",
			string(auditorHash[:]): "auditor-user-1",
		},
	}
	profRepo := &stubDeptProfileRepo{
		profiles: map[string]domain.Profile{
			"dept-user-1": {
				ID:          "dept-user-1",
				DisplayName: "Dept Lead",
				Status:      "active",
				Roles:       []string{"department_admin"},
				Permissions: []string{"records.read", "users.unit.manage", "requests.review"},
			},
			"auditor-user-1": {
				ID:          "auditor-user-1",
				DisplayName: "Gov Auditor",
				Status:      "active",
				Roles:       []string{"auditor"},
				Permissions: []string{"records.read", "audit.logs.read", "reports.read"},
			},
		},
	}
	deptRepo := &stubDeptAdminRepo{}

	authSvc := application.New(nil, idRepo, profRepo, application.DevelopmentRoleAuthorization{})
	handler := NewHandler(authSvc, config.Config{AppOrigin: "http://localhost:3000"}, slog.New(slog.NewTextHandler(io.Discard, nil)))
	handler.SetDepartmentAdminService(application.NewDepartmentAdminService(deptRepo))

	mux := http.NewServeMux()
	handler.Register(mux)

	// 1. Auditor cannot access Department Admin overview
	auditorReq := httptest.NewRequest(http.MethodGet, "/api/v1/identity/department-admin/overview", nil)
	auditorReq.Header.Set("Authorization", "Bearer "+auditorToken)
	auditorRec := httptest.NewRecorder()
	mux.ServeHTTP(auditorRec, auditorReq)
	if auditorRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for auditor on department-admin overview, got %d", auditorRec.Code)
	}

	// 2. Department Admin gets scoped overview KPIs
	ovReq := httptest.NewRequest(http.MethodGet, "/api/v1/identity/department-admin/overview", nil)
	ovReq.Header.Set("Authorization", "Bearer "+deptToken)
	ovRec := httptest.NewRecorder()
	mux.ServeHTTP(ovRec, ovReq)
	if ovRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on department-admin overview, got %d", ovRec.Code)
	}

	// 3. Mutating staff status fails closed without Origin header
	noOriginReq := httptest.NewRequest(
		http.MethodPatch,
		"/api/v1/identity/department-admin/staff/asg-1",
		bytes.NewBufferString(`{"action":"suspend","note":"leave"}`),
	)
	noOriginReq.Header.Set("Authorization", "Bearer "+deptToken)
	noOriginRec := httptest.NewRecorder()
	mux.ServeHTTP(noOriginRec, noOriginReq)
	if noOriginRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 without same-origin header, got %d", noOriginRec.Code)
	}

	// 4. Mutating staff status succeeds with valid Origin + role + permission
	patchReq := httptest.NewRequest(
		http.MethodPatch,
		"/api/v1/identity/department-admin/staff/asg-1",
		bytes.NewBufferString(`{"action":"suspend","note":"leave"}`),
	)
	patchReq.Header.Set("Authorization", "Bearer "+deptToken)
	patchReq.Header.Set("Origin", "http://localhost:3000")
	patchRec := httptest.NewRecorder()
	mux.ServeHTTP(patchRec, patchReq)
	if patchRec.Code != http.StatusOK {
		t.Fatalf("expected 200 suspending staff assignment, got %d: %s", patchRec.Code, patchRec.Body.String())
	}
	if deptRepo.lastStatusAssignment != "asg-1" || deptRepo.lastStatusAction != "suspend" {
		t.Fatalf("unexpected repository call state: %+v", deptRepo)
	}

	// 5. Rejecting institutional request requires minimum rejectionReason length
	badRejectBody, _ := json.Marshal(map[string]any{"decision": "reject", "rejectionReason": "no"})
	badRejectReq := httptest.NewRequest(
		http.MethodPatch,
		"/api/v1/identity/department-admin/requests/req-1",
		bytes.NewReader(badRejectBody),
	)
	badRejectReq.Header.Set("Authorization", "Bearer "+deptToken)
	badRejectReq.Header.Set("Origin", "http://localhost:3000")
	badRejectRec := httptest.NewRecorder()
	mux.ServeHTTP(badRejectRec, badRejectReq)
	if badRejectRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for short rejection reason, got %d", badRejectRec.Code)
	}
}
