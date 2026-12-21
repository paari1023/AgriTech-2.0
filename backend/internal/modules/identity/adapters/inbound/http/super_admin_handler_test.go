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
	"net/url"
	"strings"
	"testing"
	"time"

	"golang.org/x/crypto/argon2"

	"github.com/paari1023/AgriTech/backend/internal/config"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	"github.com/paari1023/AgriTech/backend/internal/shared/middleware"
)

type fakeEmailSender struct {
	configured                bool
	channel                   string
	requiresEmailVerification bool
	sent                      []ports.InvitationEmail
	err                       error
}

func (f *fakeEmailSender) Configured() bool { return f.configured }
func (f *fakeEmailSender) Channel() string {
	if f.channel != "" {
		return f.channel
	}
	return ports.DeliveryChannelSMTP
}
func (f *fakeEmailSender) RequiresEmailVerification() bool { return f.requiresEmailVerification }
func (f *fakeEmailSender) SendInvitation(_ context.Context, msg ports.InvitationEmail) error {
	f.sent = append(f.sent, msg)
	return f.err
}

type fakeEmailLinkVerifier struct {
	identity ports.FirebaseEmailIdentity
	err      error
}

func (f fakeEmailLinkVerifier) VerifyEmailLinkIDToken(context.Context, string) (ports.FirebaseEmailIdentity, error) {
	if f.err != nil {
		return ports.FirebaseEmailIdentity{}, f.err
	}
	return f.identity, nil
}

type acceptNewCall struct {
	tokenHash     []byte
	expectedEmail string
	challengeHash []byte
	passwordHash  string
	displayName   string
	sessionHash   []byte
}

type fakeSuperAdminRepo struct {
	credential      ports.PasswordCredential
	credentialErr   error
	securityEvents  []string
	createdInvite   ports.CreateInvitationInput
	createHasDeadl  bool
	listSectorsCnt  int
	listUnitsCnt    int
	invitePreview   domain.InvitationPreview
	inviteErr       error
	acceptNewErr    error
	statusTargetID  string
	statusAction    string
	overviewStats   domain.AdminOverviewStats
	auditLogs       []domain.AuditLogEntry
	sectors         []domain.AdminSector
	units           []domain.AdminUnit
	acceptNewCalled bool
	acceptNewInput  acceptNewCall
	acceptExtCalled bool
}

func (r *fakeSuperAdminRepo) FindSuperAdminCredential(context.Context, string) (ports.PasswordCredential, error) {
	return r.credential, r.credentialErr
}
func (r *fakeSuperAdminRepo) RecordSecurityEvent(_ context.Context, _, actionType, _ string, _ map[string]any) error {
	r.securityEvents = append(r.securityEvents, actionType)
	return nil
}
func (r *fakeSuperAdminRepo) GetOverviewStats(context.Context, string) (domain.AdminOverviewStats, error) {
	return r.overviewStats, nil
}
func (r *fakeSuperAdminRepo) ListSectors(context.Context, string) ([]domain.AdminSector, error) {
	r.listSectorsCnt++
	return r.sectors, nil
}
func (r *fakeSuperAdminRepo) CreateSector(context.Context, string, ports.CreateSectorInput) (string, error) {
	return "sector-1", nil
}
func (r *fakeSuperAdminRepo) UpdateSector(context.Context, string, ports.UpdateSectorInput) error {
	return nil
}
func (r *fakeSuperAdminRepo) ListUnits(context.Context, string, string) ([]domain.AdminUnit, error) {
	r.listUnitsCnt++
	return r.units, nil
}
func (r *fakeSuperAdminRepo) CreateUnit(context.Context, string, ports.CreateUnitInput) (string, error) {
	return "unit-1", nil
}
func (r *fakeSuperAdminRepo) UpdateUnit(context.Context, string, ports.UpdateUnitInput) error {
	return nil
}
func (r *fakeSuperAdminRepo) ListRolesAndPermissions(context.Context, string) (domain.RolesAndPermissionsCatalog, error) {
	return domain.RolesAndPermissionsCatalog{}, nil
}
func (r *fakeSuperAdminRepo) SetRolePermissions(context.Context, string, string, []string) error {
	return nil
}
func (r *fakeSuperAdminRepo) CreateInvitation(ctx context.Context, _ string, input ports.CreateInvitationInput) (string, error) {
	_, r.createHasDeadl = ctx.Deadline()
	r.createdInvite = input
	return "inv-1", r.inviteErr
}
func (r *fakeSuperAdminRepo) ListInvitations(context.Context, string, string) ([]domain.AdminInvitation, error) {
	return []domain.AdminInvitation{}, nil
}
func (r *fakeSuperAdminRepo) ResendInvitation(context.Context, string, string, []byte, time.Time) (ports.ResendInvitationResult, error) {
	return ports.ResendInvitationResult{Email: "admin@bank.example", RoleCode: "department_admin", SectorName: "Banking"}, nil
}
func (r *fakeSuperAdminRepo) RevokeInvitation(context.Context, string, string) error { return nil }
func (r *fakeSuperAdminRepo) LookupInvitation(context.Context, []byte) (domain.InvitationPreview, error) {
	return r.invitePreview, r.inviteErr
}
func (r *fakeSuperAdminRepo) AcceptInvitationNewUser(
	_ context.Context,
	tokenHash []byte,
	expectedEmail string,
	challengeHash []byte,
	passwordHash, displayName string,
	sessionHash []byte,
) (ports.RegistrationSession, error) {
	r.acceptNewCalled = true
	r.acceptNewInput = acceptNewCall{
		tokenHash:     append([]byte(nil), tokenHash...),
		expectedEmail: expectedEmail,
		challengeHash: append([]byte(nil), challengeHash...),
		passwordHash:  passwordHash,
		displayName:   displayName,
		sessionHash:   append([]byte(nil), sessionHash...),
	}
	if r.acceptNewErr != nil {
		return ports.RegistrationSession{}, r.acceptNewErr
	}
	return ports.RegistrationSession{UserID: handlerUserID, ExpiresAt: time.Now().Add(8 * time.Hour)}, r.inviteErr
}
func (r *fakeSuperAdminRepo) AcceptInvitationExistingUser(context.Context, []byte, string, string) error {
	r.acceptExtCalled = true
	return r.inviteErr
}
func (r *fakeSuperAdminRepo) ListAdministrators(context.Context, string, ports.DirectoryFilter) ([]domain.AdminDirectoryEntry, error) {
	return []domain.AdminDirectoryEntry{}, nil
}
func (r *fakeSuperAdminRepo) UpdateAssignment(context.Context, string, ports.UpdateAssignmentInput) error {
	return nil
}
func (r *fakeSuperAdminRepo) SetAdministratorAccessStatus(_ context.Context, _, targetID, _, action string) error {
	r.statusTargetID, r.statusAction = targetID, action
	return nil
}
func (r *fakeSuperAdminRepo) SubmitAccessRequest(context.Context, string, ports.SubmitAccessRequestInput) (string, error) {
	return "req-1", nil
}
func (r *fakeSuperAdminRepo) ListActiveSectorsForRequest(context.Context) ([]domain.ActiveSectorOption, error) {
	return []domain.ActiveSectorOption{}, nil
}
func (r *fakeSuperAdminRepo) ListAccessRequests(context.Context, string, string) ([]domain.AccessRequest, error) {
	return []domain.AccessRequest{}, nil
}
func (r *fakeSuperAdminRepo) ReviewAccessRequest(context.Context, string, ports.ReviewAccessRequestInput) error {
	return nil
}
func (r *fakeSuperAdminRepo) ListAuditLogs(context.Context, string, string, int) ([]domain.AuditLogEntry, error) {
	return r.auditLogs, nil
}

func testArgonHash(password string) string {
	salt := []byte("0123456789abcdef")
	key := argon2.IDKey([]byte(password), salt, 3, 64*1024, 1, 32)
	return "$argon2id$v=19$m=65536,t=3,p=1$" +
		base64.RawStdEncoding.EncodeToString(salt) + "$" +
		base64.RawStdEncoding.EncodeToString(key)
}

func newSuperAdminTestHandler(env string, roles []string, mailer *fakeEmailSender) (*Handler, *handlerIdentityRepository, *fakeSuperAdminRepo, *handlerProfiles) {
	idRepo := &handlerIdentityRepository{
		registration:  ports.RegistrationSession{UserID: handlerUserID, ExpiresAt: time.Now().Add(8 * time.Hour)},
		sessionExpiry: time.Now().Add(8 * time.Hour),
		lookupUser:    handlerUserID,
		lookupExpiry:  time.Now().Add(8 * time.Hour),
		rotateExpiry:  time.Now().Add(8 * time.Hour),
	}
	profiles := &handlerProfiles{profile: domain.Profile{
		ID: handlerUserID, Phone: "+94771234567", Email: "root@agritech.example",
		DisplayName: "Platform Super Admin", Status: "active", Roles: roles,
	}}
	saRepo := &fakeSuperAdminRepo{
		credential: ports.PasswordCredential{
			UserID: handlerUserID, PasswordHash: testArgonHash("SuperAdminPassphrase123!"), AuthVersion: 1,
		},
		overviewStats: domain.AdminOverviewStats{TotalAdministrators: 4, ActiveSectors: 8},
		sectors:       []domain.AdminSector{{ID: "sec-1", Code: "banking", Name: "Banking & Financial Services", Status: "active"}},
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	cfg := config.Config{Environment: env, AppOrigin: "http://localhost:3000", FirebaseProjectID: "agritech-test"}
	svc := application.New(handlerVerifier{}, idRepo, profiles, application.DevelopmentRoleAuthorization{})
	saSvc := application.NewSuperAdminService(idRepo, profiles, saRepo, mailer, cfg.AppOrigin, cfg.Environment)
	h := NewHandler(svc, cfg, logger)
	h.SetSuperAdminService(saSvc)
	return h, idRepo, saRepo, profiles
}

func TestSuperAdminLoginSetsSessionAndRedirectsToSuperAdminDashboard(t *testing.T) {
	h, _, saRepo, _ := newSuperAdminTestHandler("test", []string{"super_admin"}, &fakeEmailSender{})
	res := request(h, http.MethodPost, "/api/super-admin/auth/login",
		`{"identifier":"root@agritech.example","password":"SuperAdminPassphrase123!"}`,
		"http://localhost:3000", "")
	if res.Code != http.StatusOK {
		t.Fatalf("super admin login status=%d body=%s", res.Code, res.Body.String())
	}
	if !strings.Contains(res.Body.String(), `"/super-admin/dashboard"`) {
		t.Fatalf("expected redirect to /super-admin/dashboard, got %s", res.Body.String())
	}
	if !strings.Contains(res.Header().Get("Set-Cookie"), "agri_session=") {
		t.Fatal("expected HttpOnly session cookie")
	}
	if len(saRepo.securityEvents) != 1 || saRepo.securityEvents[0] != "super_admin.login" {
		t.Fatalf("expected super_admin.login audit event, got %#v", saRepo.securityEvents)
	}
}

func TestSuperAdminLoginRejectsNonSuperAdminStaff(t *testing.T) {
	h, _, _, _ := newSuperAdminTestHandler("test", []string{"department_admin"}, &fakeEmailSender{})
	res := request(h, http.MethodPost, "/api/super-admin/auth/login",
		`{"identifier":"root@agritech.example","password":"SuperAdminPassphrase123!"}`,
		"http://localhost:3000", "")
	if res.Code != http.StatusForbidden {
		t.Fatalf("non-super-admin login status=%d; want 403", res.Code)
	}
}

func TestSuperAdminRoutesBlockOrdinaryStaffAndUnauthenticatedUsers(t *testing.T) {
	token := challengeToken()
	hStaff, _, _, _ := newSuperAdminTestHandler("test", []string{"bank_officer"}, &fakeEmailSender{})
	resUnauth := request(hStaff, http.MethodGet, "/api/super-admin/overview", "", "", "")
	if resUnauth.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated overview status=%d; want 401", resUnauth.Code)
	}
	resStaff := request(hStaff, http.MethodGet, "/api/super-admin/overview", "", "", "agri_session="+token)
	if resStaff.Code != http.StatusForbidden {
		t.Fatalf("ordinary staff overview status=%d; want 403", resStaff.Code)
	}

	hAdmin, _, _, _ := newSuperAdminTestHandler("test", []string{"super_admin"}, &fakeEmailSender{})
	resAdmin := request(hAdmin, http.MethodGet, "/api/super-admin/overview", "", "", "agri_session="+token)
	if resAdmin.Code != http.StatusOK || !strings.Contains(resAdmin.Body.String(), `"totalAdministrators":4`) {
		t.Fatalf("super admin overview status=%d body=%s", resAdmin.Code, resAdmin.Body.String())
	}
}

func TestInvitationCreationHashesTokenBlocksEscalationAndDispatchesEmail(t *testing.T) {
	mailer := &fakeEmailSender{configured: true}
	h, _, saRepo, _ := newSuperAdminTestHandler("production", []string{"super_admin"}, mailer)
	cookie := "__Host-agri_session=" + challengeToken()

	// Block inviting super_admin role.
	escalateRole := request(h, http.MethodPost, "/api/super-admin/invitations",
		`{"email":"bad@org.example","roleCode":"super_admin","sectorId":"sec-1","scopeLevel":"sector"}`,
		"http://localhost:3000", cookie)
	if escalateRole.Code != http.StatusBadRequest {
		t.Fatalf("super_admin invite status=%d; want 400", escalateRole.Code)
	}

	// Block assigning platform admin.* permissions to invited staff.
	escalatePerm := request(h, http.MethodPost, "/api/super-admin/invitations",
		`{"email":"bad@org.example","roleCode":"department_admin","sectorId":"sec-1","scopeLevel":"sector","permissions":["admin.users.manage"]}`,
		"http://localhost:3000", cookie)
	if escalatePerm.Code != http.StatusForbidden {
		t.Fatalf("admin.* permission invite status=%d; want 403", escalatePerm.Code)
	}

	// Valid invitation sends email and stores only 32-byte SHA-256 token hash.
	okRes := request(h, http.MethodPost, "/api/super-admin/invitations",
		`{"email":"Admin@Bank.Example","roleCode":"department_admin","sectorId":"sec-1","scopeLevel":"sector","permissions":["records.read","reports.read"]}`,
		"http://localhost:3000", cookie)
	if okRes.Code != http.StatusCreated {
		t.Fatalf("valid invite status=%d body=%s", okRes.Code, okRes.Body.String())
	}
	if saRepo.createdInvite.Email != "admin@bank.example" || len(saRepo.createdInvite.TokenHash) != 32 {
		t.Fatalf("unexpected persisted invite: %#v", saRepo.createdInvite)
	}
	if len(mailer.sent) != 1 || !strings.Contains(mailer.sent[0].OnboardingURL, "/invite/accept?token=") {
		t.Fatalf("expected invitation email with onboarding link, got %#v", mailer.sent)
	}
	if strings.Contains(okRes.Body.String(), "onboardingUrl") {
		t.Fatalf("production response must not leak raw onboarding URL: %s", okRes.Body.String())
	}
}

func TestSuperAdminCannotSuspendSelf(t *testing.T) {
	h, _, _, _ := newSuperAdminTestHandler("test", []string{"super_admin"}, &fakeEmailSender{})
	cookie := "agri_session=" + challengeToken()
	res := request(h, http.MethodPost, "/api/super-admin/administrators/"+handlerUserID+"/status",
		`{"action":"suspend"}`, "http://localhost:3000", cookie)
	if res.Code != http.StatusForbidden {
		t.Fatalf("self-suspend status=%d; want 403", res.Code)
	}
}

func TestNormalStaffLoginRedirectsByAssignedRole(t *testing.T) {
	cases := []struct {
		role     string
		expected string
	}{
		{"farmer", "/dashboard"},
		{"landowner", "/dashboard"},
		{"buyer", "/dashboard"},
		{"input_manufacturer", "/dashboard"},
		{"department_admin", "/dashboard/governance"},
		{"agriculture_officer", "/dashboard/cropland"},
		{"land_registry_officer", "/dashboard/cropland"},
		{"environmental_officer", "/dashboard/cropland"},
		{"consumer_affairs_officer", "/dashboard/market"},
		{"bank_officer", "/dashboard/payment"},
		{"financial_institution", "/dashboard/payment"},
		{"auditor", "/dashboard/governance"},
		{"regulatory_authority", "/dashboard/governance"},
		{"driver", "/dashboard/logistics"},
		{"vehicle_owner", "/dashboard/logistics"},
		{"transport_requester", "/dashboard/logistics"},
		{"warehouse_operator", "/dashboard/inventory"},
	}
	for _, tc := range cases {
		h, idRepo, _, _ := newSuperAdminTestHandler("test", []string{tc.role}, &fakeEmailSender{})
		idRepo.credential = ports.PasswordCredential{
			UserID: handlerUserID, PasswordHash: testArgonHash("StaffPassphrase123!"), AuthVersion: 1,
		}
		res := request(h, http.MethodPost, "/api/auth/login",
			`{"mobile":"+94771234567","password":"StaffPassphrase123!"}`, "http://localhost:3000", "")
		if res.Code != http.StatusOK {
			t.Fatalf("role %s login status=%d body=%s", tc.role, res.Code, res.Body.String())
		}
		var body struct {
			Redirect string `json:"redirect"`
		}
		if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		if body.Redirect != tc.expected {
			t.Errorf("role %s redirect = %q; want %q", tc.role, body.Redirect, tc.expected)
		}
	}
}

func TestSuperAdminLoginRevokesPriorSessionAndLogoutRecordsAudit(t *testing.T) {
	h, idRepo, saRepo, _ := newSuperAdminTestHandler("test", []string{"super_admin"}, &fakeEmailSender{})
	priorCookie := "agri_session=" + challengeToken()

	res := request(h, http.MethodPost, "/api/super-admin/auth/login",
		`{"identifier":"root@agritech.example","password":"SuperAdminPassphrase123!"}`,
		"http://localhost:3000", priorCookie)
	if res.Code != http.StatusOK {
		t.Fatalf("super admin login status=%d body=%s", res.Code, res.Body.String())
	}
	if idRepo.revokeCalls != 1 {
		t.Fatalf("expected prior session revocation on super admin login, got %d", idRepo.revokeCalls)
	}

	logoutRes := request(h, http.MethodPost, "/api/auth/logout", `{}`, "http://localhost:3000", priorCookie)
	if logoutRes.Code != http.StatusOK {
		t.Fatalf("super admin logout status=%d", logoutRes.Code)
	}
	if len(saRepo.securityEvents) != 2 || saRepo.securityEvents[1] != "super_admin.logout" {
		t.Fatalf("expected super_admin.logout audit event, got %#v", saRepo.securityEvents)
	}
}

func TestStaffLoginRecordsAuditEventForAdminRolesOnly(t *testing.T) {
	hOfficer, idRepo, saRepo, _ := newSuperAdminTestHandler("test", []string{"bank_officer"}, &fakeEmailSender{})
	idRepo.credential = ports.PasswordCredential{
		UserID: handlerUserID, PasswordHash: testArgonHash("StaffPassphrase123!"), AuthVersion: 1,
	}
	res := request(hOfficer, http.MethodPost, "/api/auth/login",
		`{"mobile":"+94771234567","password":"StaffPassphrase123!"}`, "http://localhost:3000", "")
	if res.Code != http.StatusOK {
		t.Fatalf("bank officer login status=%d", res.Code)
	}
	if len(saRepo.securityEvents) != 1 || saRepo.securityEvents[0] != "staff.login" {
		t.Fatalf("expected staff.login event, got %#v", saRepo.securityEvents)
	}

	hFarmer, idRepo2, saRepo2, _ := newSuperAdminTestHandler("test", []string{"farmer"}, &fakeEmailSender{})
	idRepo2.credential = ports.PasswordCredential{
		UserID: handlerUserID, PasswordHash: testArgonHash("StaffPassphrase123!"), AuthVersion: 1,
	}
	res2 := request(hFarmer, http.MethodPost, "/api/auth/login",
		`{"mobile":"+94771234567","password":"StaffPassphrase123!"}`, "http://localhost:3000", "")
	if res2.Code != http.StatusOK || len(saRepo2.securityEvents) != 0 {
		t.Fatalf("public farmer login should not emit staff.login audit event: status=%d events=%#v", res2.Code, saRepo2.securityEvents)
	}
}

func newFirebaseEmailLinkTestHandler(
	t *testing.T,
	mailer *fakeEmailSender,
	emailVerifier ports.FirebaseEmailLinkVerifier,
	logger *slog.Logger,
) (*Handler, *fakeSuperAdminRepo) {
	t.Helper()
	if logger == nil {
		logger = slog.New(slog.NewTextHandler(io.Discard, nil))
	}
	idRepo := &handlerIdentityRepository{
		registration:  ports.RegistrationSession{UserID: handlerUserID, ExpiresAt: time.Now().Add(8 * time.Hour)},
		sessionExpiry: time.Now().Add(8 * time.Hour),
		lookupUser:    handlerUserID,
		lookupExpiry:  time.Now().Add(8 * time.Hour),
		rotateExpiry:  time.Now().Add(8 * time.Hour),
	}
	profiles := &handlerProfiles{profile: domain.Profile{
		ID: handlerUserID, Phone: "+94771234567", Email: "admin@bank.example",
		DisplayName: "Bank Dept Admin", Status: "active", Roles: []string{"department_admin"},
	}}
	saRepo := &fakeSuperAdminRepo{
		overviewStats: domain.AdminOverviewStats{TotalAdministrators: 2, ActiveSectors: 3},
		sectors:       []domain.AdminSector{{ID: "sec-1", Code: "banking", Name: "Banking", Status: "active"}},
		invitePreview: domain.InvitationPreview{
			ID:         "inv-1",
			Email:      "admin@bank.example",
			RoleCode:   "department_admin",
			SectorName: "Banking",
			ScopeLevel: "sector",
			Status:     "pending",
			ExpiresAt:  time.Now().Add(48 * time.Hour),
		},
	}
	cfg := config.Config{Environment: "production", AppOrigin: "http://localhost:3000", FirebaseProjectID: "agritech-test"}
	svc := application.New(handlerVerifier{}, idRepo, profiles, application.DevelopmentRoleAuthorization{})
	saSvc := application.NewSuperAdminService(idRepo, profiles, saRepo, mailer, cfg.AppOrigin, cfg.Environment)
	saSvc.SetEmailLinkVerifier(emailVerifier)
	h := NewHandler(svc, cfg, logger)
	h.SetSuperAdminService(saSvc)
	return h, saRepo
}

func TestFirebaseEmailLinkNewAndExistingUserAcceptanceAndReplayProtection(t *testing.T) {
	rawToken := challengeToken()
	mailer := &fakeEmailSender{
		configured:                true,
		channel:                   ports.DeliveryChannelFirebaseEmailLink,
		requiresEmailVerification: true,
	}
	emailVerifier := fakeEmailLinkVerifier{
		identity: ports.FirebaseEmailIdentity{
			UID:            "fb-email-uid-1",
			Email:          "admin@bank.example",
			EmailVerified:  true,
			SignInProvider: "emailLink",
			AuthTime:       time.Now(),
		},
	}

	t.Run("new user requires email proof, succeeds once, and blocks replay", func(t *testing.T) {
		h, saRepo := newFirebaseEmailLinkTestHandler(t, mailer, emailVerifier, nil)

		// Preview exposes emailVerificationRequired=true.
		prevRes := request(h, http.MethodGet, "/api/auth/invitations/preview?token="+url.QueryEscape(rawToken), "", "", "")
		if prevRes.Code != http.StatusOK || !strings.Contains(prevRes.Body.String(), `"emailVerificationRequired":true`) {
			t.Fatalf("preview status=%d body=%s", prevRes.Code, prevRes.Body.String())
		}

		// Accepting without emailProof is forbidden.
		noProofRes := request(h, http.MethodPost, "/api/auth/invitations/accept-new",
			`{"token":"`+rawToken+`","email":"admin@bank.example","challenge":"`+challengeToken()+`","name":"Nimal Perera","password":"StrongPassword123!","confirmPassword":"StrongPassword123!"}`,
			"http://localhost:3000", "")
		if noProofRes.Code != http.StatusForbidden {
			t.Fatalf("accept-new without proof status=%d; want 403", noProofRes.Code)
		}

		// Exchange verified Firebase email token for short-lived proof + HttpOnly cookie.
		verifyRes := request(h, http.MethodPost, "/api/auth/invitations/verify-email",
			`{"token":"`+rawToken+`","firebaseIdToken":"firebase-email-jwt"}`,
			"http://localhost:3000", "")
		if verifyRes.Code != http.StatusOK {
			t.Fatalf("verify-email status=%d body=%s", verifyRes.Code, verifyRes.Body.String())
		}
		if !strings.Contains(verifyRes.Header().Get("Set-Cookie"), "__Host-agri_invite_proof=") {
			t.Fatalf("expected HttpOnly __Host-agri_invite_proof cookie, got %q", verifyRes.Header().Get("Set-Cookie"))
		}
		var verified domain.InvitationEmailVerification
		if err := json.Unmarshal(verifyRes.Body.Bytes(), &verified); err != nil {
			t.Fatal(err)
		}
		if verified.EmailProof == "" || verified.Email != "admin@bank.example" {
			t.Fatalf("unexpected verified payload: %#v", verified)
		}

		// begin-onboarding must be rejected when Firebase Email Link mode is active.
		bypassRes := request(h, http.MethodPost, "/api/auth/invitations/begin-onboarding",
			`{"token":"`+rawToken+`","email":"admin@bank.example"}`,
			"http://localhost:3000", "")
		if bypassRes.Code != http.StatusForbidden {
			t.Fatalf("begin-onboarding bypass in Firebase mode status=%d; want 403", bypassRes.Code)
		}

		// GET /api/auth/invitations/context resolves authoritative invitation from HttpOnly cookie.
		inviteCookie := "__Host-agri_invite_proof=" + verified.EmailProof
		ctxRes := request(h, http.MethodGet, "/api/auth/invitations/context", "", "", inviteCookie)
		if ctxRes.Code != http.StatusOK || !strings.Contains(ctxRes.Body.String(), `"email":"admin@bank.example"`) {
			t.Fatalf("invitation context status=%d body=%s", ctxRes.Code, ctxRes.Body.String())
		}

		// Mismatched email payload rejected even with valid proof.
		mismatchRes := request(h, http.MethodPost, "/api/auth/invitations/accept-new",
			`{"token":"`+rawToken+`","email":"other@bank.example","emailProof":"`+verified.EmailProof+`","challenge":"`+challengeToken()+`","name":"Nimal Perera","password":"StrongPassword123!","confirmPassword":"StrongPassword123!"}`,
			"http://localhost:3000", "")
		if mismatchRes.Code != http.StatusForbidden {
			t.Fatalf("mismatched email status=%d; want 403", mismatchRes.Code)
		}

		// Invalid or empty phone OTP challenge must be rejected before creating an account.
		badOtpRes := request(h, http.MethodPost, "/api/auth/invitations/accept-new",
			`{"challenge":"not-a-valid-otp-challenge","name":"Nimal Perera","password":"StrongPassword123!","confirmPassword":"StrongPassword123!"}`,
			"http://localhost:3000", inviteCookie)
		if badOtpRes.Code != http.StatusUnauthorized {
			t.Fatalf("invalid phone challenge status=%d; want 401 body=%s", badOtpRes.Code, badOtpRes.Body.String())
		}

		// Valid cookie-backed acceptance succeeds without auto-login and redirects to /login?registered=1.
		okRes := request(h, http.MethodPost, "/api/auth/invitations/accept-new",
			`{"challenge":"`+challengeToken()+`","name":"Nimal Perera","password":"StrongPassword123!","confirmPassword":"StrongPassword123!"}`,
			"http://localhost:3000", inviteCookie)
		if okRes.Code != http.StatusCreated || !saRepo.acceptNewCalled {
			t.Fatalf("accept-new status=%d called=%v body=%s", okRes.Code, saRepo.acceptNewCalled, okRes.Body.String())
		}
		if !strings.Contains(okRes.Body.String(), `"/login?registered=1"`) {
			t.Fatalf("expected redirect to /login?registered=1, got %s", okRes.Body.String())
		}
		for _, cookieHeader := range okRes.Header().Values("Set-Cookie") {
			if strings.Contains(cookieHeader, "agri_session=") && !strings.Contains(cookieHeader, "agri_session=;") {
				t.Fatalf("invited registration must clear, never issue, a session cookie: %q", cookieHeader)
			}
		}

		// Replaying the same proof is rejected.
		replayRes := request(h, http.MethodPost, "/api/auth/invitations/accept-new",
			`{"challenge":"`+challengeToken()+`","name":"Nimal Perera","password":"StrongPassword123!","confirmPassword":"StrongPassword123!"}`,
			"http://localhost:3000", inviteCookie)
		if replayRes.Code != http.StatusUnauthorized {
			t.Fatalf("replayed proof status=%d; want 401", replayRes.Code)
		}
	})

	t.Run("existing user requires email proof, succeeds once, and rejects resent-token mismatch", func(t *testing.T) {
		h, saRepo := newFirebaseEmailLinkTestHandler(t, mailer, emailVerifier, nil)
		sessionCookie := "__Host-agri_session=" + challengeToken()

		verifyRes := request(h, http.MethodPost, "/api/auth/invitations/verify-email",
			`{"token":"`+rawToken+`","firebaseIdToken":"firebase-email-jwt"}`,
			"http://localhost:3000", "")
		if verifyRes.Code != http.StatusOK {
			t.Fatalf("verify-email status=%d body=%s", verifyRes.Code, verifyRes.Body.String())
		}
		var verified domain.InvitationEmailVerification
		_ = json.Unmarshal(verifyRes.Body.Bytes(), &verified)

		// Simulating a resent invitation with a rotated token: proof bound to old token fails.
		rotatedToken := "rotatedInvitationToken0123456789abcdef01234"
		resentMismatch := request(h, http.MethodPost, "/api/auth/invitations/accept-existing",
			`{"token":"`+rotatedToken+`","email":"admin@bank.example","emailProof":"`+verified.EmailProof+`"}`,
			"http://localhost:3000", sessionCookie)
		if resentMismatch.Code != http.StatusUnauthorized {
			t.Fatalf("proof bound to old token status=%d; want 401", resentMismatch.Code)
		}

		// Accepting original token with matching proof succeeds.
		okRes := request(h, http.MethodPost, "/api/auth/invitations/accept-existing",
			`{"token":"`+rawToken+`","email":"admin@bank.example","emailProof":"`+verified.EmailProof+`"}`,
			"http://localhost:3000", sessionCookie)
		if okRes.Code != http.StatusOK || !saRepo.acceptExtCalled {
			t.Fatalf("accept-existing status=%d called=%v body=%s", okRes.Code, saRepo.acceptExtCalled, okRes.Body.String())
		}

		// Replaying consumed proof fails.
		replayRes := request(h, http.MethodPost, "/api/auth/invitations/accept-existing",
			`{"token":"`+rawToken+`","email":"admin@bank.example","emailProof":"`+verified.EmailProof+`"}`,
			"http://localhost:3000", sessionCookie)
		if replayRes.Code != http.StatusUnauthorized {
			t.Fatalf("replayed existing-user proof status=%d; want 401", replayRes.Code)
		}
	})
}

func TestVerifyInvitationEmailRejectsExpiredRevokedAndMismatchedInvitations(t *testing.T) {
	rawToken := challengeToken()
	mailer := &fakeEmailSender{
		configured:                true,
		channel:                   ports.DeliveryChannelFirebaseEmailLink,
		requiresEmailVerification: true,
	}

	t.Run("expired invitation rejected", func(t *testing.T) {
		h, saRepo := newFirebaseEmailLinkTestHandler(t, mailer, fakeEmailLinkVerifier{
			identity: ports.FirebaseEmailIdentity{UID: "u1", Email: "admin@bank.example", EmailVerified: true},
		}, nil)
		saRepo.invitePreview.ExpiresAt = time.Now().Add(-time.Hour)
		res := request(h, http.MethodPost, "/api/auth/invitations/verify-email",
			`{"token":"`+rawToken+`","firebaseIdToken":"jwt"}`, "http://localhost:3000", "")
		if res.Code != http.StatusGone {
			t.Fatalf("expired invitation verify status=%d; want 410", res.Code)
		}
	})

	t.Run("revoked invitation rejected", func(t *testing.T) {
		h, saRepo := newFirebaseEmailLinkTestHandler(t, mailer, fakeEmailLinkVerifier{
			identity: ports.FirebaseEmailIdentity{UID: "u1", Email: "admin@bank.example", EmailVerified: true},
		}, nil)
		saRepo.invitePreview.Status = "revoked"
		res := request(h, http.MethodPost, "/api/auth/invitations/verify-email",
			`{"token":"`+rawToken+`","firebaseIdToken":"jwt"}`, "http://localhost:3000", "")
		if res.Code != http.StatusGone {
			t.Fatalf("revoked invitation verify status=%d; want 410", res.Code)
		}
	})

	t.Run("mismatched Firebase email rejected", func(t *testing.T) {
		h, _ := newFirebaseEmailLinkTestHandler(t, mailer, fakeEmailLinkVerifier{
			identity: ports.FirebaseEmailIdentity{UID: "u1", Email: "intruder@evil.example", EmailVerified: true},
		}, nil)
		res := request(h, http.MethodPost, "/api/auth/invitations/verify-email",
			`{"token":"`+rawToken+`","firebaseIdToken":"jwt"}`, "http://localhost:3000", "")
		if res.Code != http.StatusForbidden {
			t.Fatalf("mismatched firebase email status=%d; want 403", res.Code)
		}
	})
}

func TestInvitationQuotaExceededAndSMTPFallbackAndLogRedaction(t *testing.T) {
	t.Run("Spark quota exceeded returns quota_exceeded without leaking raw onboarding URL", func(t *testing.T) {
		mailer := &fakeEmailSender{
			configured:                true,
			channel:                   ports.DeliveryChannelFirebaseEmailLink,
			requiresEmailVerification: true,
			err:                       ports.ErrEmailQuotaExceeded,
		}
		h, _, _, _ := newSuperAdminTestHandler("development", []string{"super_admin"}, mailer)
		cookie := "agri_session=" + challengeToken()

		res := request(h, http.MethodPost, "/api/super-admin/invitations",
			`{"email":"admin@bank.example","roleCode":"department_admin","sectorId":"sec-1","scopeLevel":"sector"}`,
			"http://localhost:3000", cookie)
		if res.Code != http.StatusCreated {
			t.Fatalf("quota invite status=%d body=%s", res.Code, res.Body.String())
		}
		var result domain.InvitationDispatchResult
		if err := json.Unmarshal(res.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		if result.DeliveryStatus != "quota_exceeded" || result.DeliveryChannel != ports.DeliveryChannelFirebaseEmailLink {
			t.Fatalf("unexpected quota dispatch result: %#v", result)
		}
		if !strings.Contains(result.DeliveryDetail, "5 sign-in emails/day") {
			t.Fatalf("expected actionable Spark quota detail, got %q", result.DeliveryDetail)
		}
		if result.OnboardingURL != "" {
			t.Fatalf("must not leak raw onboardingUrl when Firebase Email Link mode failed on quota")
		}
	})

	t.Run("SMTP fallback continues accepting without Firebase email proof", func(t *testing.T) {
		smtpMailer := &fakeEmailSender{
			configured:                true,
			channel:                   ports.DeliveryChannelSMTP,
			requiresEmailVerification: false,
		}
		h, _, saRepo, _ := newSuperAdminTestHandler("test", []string{"department_admin"}, smtpMailer)
		saRepo.invitePreview = domain.InvitationPreview{
			ID: "inv-smtp", Email: "admin@bank.example", Status: "pending", ExpiresAt: time.Now().Add(48 * time.Hour),
		}
		rawToken := challengeToken()
		prevRes := request(h, http.MethodGet, "/api/auth/invitations/preview?token="+url.QueryEscape(rawToken), "", "", "")
		if prevRes.Code != http.StatusOK || !strings.Contains(prevRes.Body.String(), `"emailVerificationRequired":false`) {
			t.Fatalf("SMTP preview status=%d body=%s", prevRes.Code, prevRes.Body.String())
		}
		acceptRes := request(h, http.MethodPost, "/api/auth/invitations/accept-existing",
			`{"token":"`+rawToken+`","email":"admin@bank.example"}`, "http://localhost:3000", "agri_session="+challengeToken())
		if acceptRes.Code != http.StatusOK || !saRepo.acceptExtCalled {
			t.Fatalf("SMTP accept-existing status=%d body=%s", acceptRes.Code, acceptRes.Body.String())
		}
	})

	t.Run("HTTP request logging never logs raw invitation tokens or Firebase action codes", func(t *testing.T) {
		var logBuf bytes.Buffer
		logger := slog.New(slog.NewJSONHandler(&logBuf, nil))
		mailer := &fakeEmailSender{
			configured:                true,
			channel:                   ports.DeliveryChannelFirebaseEmailLink,
			requiresEmailVerification: true,
		}
		h, _ := newFirebaseEmailLinkTestHandler(t, mailer, fakeEmailLinkVerifier{
			identity: ports.FirebaseEmailIdentity{UID: "u1", Email: "admin@bank.example", EmailVerified: true},
		}, logger)
		mux := http.NewServeMux()
		h.Register(mux)
		loggedHandler := middleware.Logging(logger, mux)

		secretToken := challengeToken()
		secretOob := "firebase-oob-action-code-secret-112233"
		secretJWT := "firebase-id-token-secret-445566"

		rec1 := httptest.NewRecorder()
		req1 := httptest.NewRequest(http.MethodGet, "/api/auth/invitations/preview?token="+secretToken+"&oobCode="+secretOob, nil)
		loggedHandler.ServeHTTP(rec1, req1)

		rec2 := httptest.NewRecorder()
		req2 := httptest.NewRequest(http.MethodPost, "/api/auth/invitations/verify-email",
			strings.NewReader(`{"token":"`+secretToken+`","firebaseIdToken":"`+secretJWT+`"}`))
		req2.Header.Set("Origin", "http://localhost:3000")
		req2.Header.Set("Content-Type", "application/json")
		loggedHandler.ServeHTTP(rec2, req2)
		if rec2.Code != http.StatusOK {
			t.Fatalf("verify-email status=%d body=%s", rec2.Code, rec2.Body.String())
		}

		// Forward the Set-Cookie proof cookie to /api/auth/invitations/context and confirm existingAccount=false.
		rec3 := httptest.NewRecorder()
		req3 := httptest.NewRequest(http.MethodGet, "/api/auth/invitations/context", nil)
		for _, c := range rec2.Result().Cookies() {
			req3.AddCookie(c)
		}
		loggedHandler.ServeHTTP(rec3, req3)
		if rec3.Code != http.StatusOK || !strings.Contains(rec3.Body.String(), `"existingAccount":false`) {
			t.Fatalf("context status=%d body=%s", rec3.Code, rec3.Body.String())
		}

		logs := logBuf.String()
		for _, secret := range []string{secretToken, secretOob, secretJWT, "admin@bank.example"} {
			if strings.Contains(logs, secret) {
				t.Fatalf("HTTP logs leaked secret %q: %s", secret, logs)
			}
		}
		if !strings.Contains(logs, `"stage":"verify_email"`) ||
			!strings.Contains(logs, `"proof_cookie_set":true`) ||
			!strings.Contains(logs, `"stage":"context"`) ||
			!strings.Contains(logs, `"proof_cookie_present":true`) {
			t.Fatalf("expected structured stage diagnostic log without secrets, got %s", logs)
		}
		// Sanity check SHA-256 hash is 32 bytes (avoid unused import if refactored).
		if len(sha256.Sum256([]byte(secretToken))) != 32 {
			t.Fatal("unexpected hash size")
		}
	})
}

func TestCreateInvitationTimeoutDuplicateEmailFailureAndZeroExtraLabelQueries(t *testing.T) {
	t.Run("successful Firebase Email Link creation bounds DB deadline and skips extra label queries", func(t *testing.T) {
		mailer := &fakeEmailSender{
			configured:                true,
			channel:                   ports.DeliveryChannelFirebaseEmailLink,
			requiresEmailVerification: true,
		}
		h, _, saRepo, _ := newSuperAdminTestHandler("production", []string{"super_admin"}, mailer)
		cookie := "__Host-agri_session=" + challengeToken()

		res := request(h, http.MethodPost, "/api/super-admin/invitations",
			`{"email":"officer@bank.example","roleCode":"bank_officer","sectorId":"sec-1","scopeLevel":"sector"}`,
			"http://localhost:3000", cookie)
		if res.Code != http.StatusCreated {
			t.Fatalf("status=%d body=%s", res.Code, res.Body.String())
		}
		if !saRepo.createHasDeadl {
			t.Fatal("CreateInvitation must pass a bounded context deadline to the database")
		}
		if saRepo.listSectorsCnt != 0 || saRepo.listUnitsCnt != 0 {
			t.Fatalf("Firebase Email Link mode should skip unnecessary label queries, got sectors=%d units=%d",
				saRepo.listSectorsCnt, saRepo.listUnitsCnt)
		}
		var result domain.InvitationDispatchResult
		if err := json.Unmarshal(res.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		if result.DeliveryStatus != "sent" || result.DeliveryChannel != ports.DeliveryChannelFirebaseEmailLink {
			t.Fatalf("unexpected dispatch result: %#v", result)
		}
	})

	t.Run("duplicate invitation returns 409 without dispatching email", func(t *testing.T) {
		mailer := &fakeEmailSender{
			configured:                true,
			channel:                   ports.DeliveryChannelFirebaseEmailLink,
			requiresEmailVerification: true,
		}
		h, _, saRepo, _ := newSuperAdminTestHandler("test", []string{"super_admin"}, mailer)
		saRepo.inviteErr = domain.ErrResourceConflict

		res := request(h, http.MethodPost, "/api/super-admin/invitations",
			`{"email":"dup@bank.example","roleCode":"bank_officer","sectorId":"sec-1","scopeLevel":"sector"}`,
			"http://localhost:3000", "agri_session="+challengeToken())
		if res.Code != http.StatusConflict {
			t.Fatalf("duplicate invite status=%d; want 409", res.Code)
		}
		if len(mailer.sent) != 0 {
			t.Fatalf("duplicate invite must not dispatch email, sent=%d", len(mailer.sent))
		}
	})

	t.Run("database timeout returns 504 with safe structured logs and no email dispatch", func(t *testing.T) {
		var logBuf bytes.Buffer
		logger := slog.New(slog.NewJSONHandler(&logBuf, nil))
		mailer := &fakeEmailSender{
			configured:                true,
			channel:                   ports.DeliveryChannelFirebaseEmailLink,
			requiresEmailVerification: true,
		}
		h, _, saRepo, _ := newSuperAdminTestHandler("test", []string{"super_admin"}, mailer)
		h.logger = logger
		saRepo.inviteErr = &ports.DatabaseOperationError{
			Operation: "admin_create_invitation",
			Category:  "statement_timeout",
			SQLState:  "57014",
			Cause:     ports.ErrDatabaseTimeout,
		}

		res := request(h, http.MethodPost, "/api/super-admin/invitations",
			`{"email":"timeout@bank.example","roleCode":"bank_officer","sectorId":"sec-1","scopeLevel":"sector"}`,
			"http://localhost:3000", "agri_session="+challengeToken())
		if res.Code != http.StatusGatewayTimeout {
			t.Fatalf("timeout status=%d; want 504 body=%s", res.Code, res.Body.String())
		}
		if len(mailer.sent) != 0 {
			t.Fatalf("timed-out DB create must not send email")
		}
		logs := logBuf.String()
		if !strings.Contains(logs, `"operation":"admin_create_invitation"`) ||
			!strings.Contains(logs, `"category":"statement_timeout"`) ||
			!strings.Contains(logs, `"sqlstate":"57014"`) {
			t.Fatalf("expected structured DB timeout log fields, got %s", logs)
		}
		if strings.Contains(logs, "timeout@bank.example") {
			t.Fatalf("structured DB error log must not leak user email: %s", logs)
		}
	})

	t.Run("failed or timed-out email delivery still returns 201 with saved invitation and delivery_failed", func(t *testing.T) {
		mailer := &fakeEmailSender{
			configured:                true,
			channel:                   ports.DeliveryChannelFirebaseEmailLink,
			requiresEmailVerification: true,
			err:                       context.DeadlineExceeded,
		}
		h, _, _, _ := newSuperAdminTestHandler("test", []string{"super_admin"}, mailer)

		res := request(h, http.MethodPost, "/api/super-admin/invitations",
			`{"email":"slowmail@bank.example","roleCode":"bank_officer","sectorId":"sec-1","scopeLevel":"sector"}`,
			"http://localhost:3000", "agri_session="+challengeToken())
		if res.Code != http.StatusCreated {
			t.Fatalf("failed email delivery must still return 201 for saved invitation, got %d body=%s", res.Code, res.Body.String())
		}
		var result domain.InvitationDispatchResult
		if err := json.Unmarshal(res.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		if result.InvitationID != "inv-1" || result.DeliveryStatus != "delivery_failed" || !strings.Contains(result.DeliveryDetail, "timed out") {
			t.Fatalf("unexpected failed-email dispatch result: %#v", result)
		}
	})
}

func TestAcceptInvitationNewUserPreservesRoleContactsRejectsInvalidDuplicateAndLogsSafePGDiagnostics(t *testing.T) {
	mailer := &fakeEmailSender{
		configured:                true,
		channel:                   ports.DeliveryChannelFirebaseEmailLink,
		requiresEmailVerification: true,
	}
	emailVerifier := fakeEmailLinkVerifier{
		identity: ports.FirebaseEmailIdentity{
			UID:            "fb-email-uid-accept",
			Email:          "officer@agritech.example",
			EmailVerified:  true,
			SignInProvider: "emailLink",
			AuthTime:       time.Now(),
		},
	}

	setupVerifiedInvite := func(t *testing.T, logger *slog.Logger) (*Handler, *handlerIdentityRepository, *fakeSuperAdminRepo, string, string) {
		t.Helper()
		if logger == nil {
			logger = slog.New(slog.NewTextHandler(io.Discard, nil))
		}
		idRepo := &handlerIdentityRepository{
			registration:  ports.RegistrationSession{UserID: handlerUserID, ExpiresAt: time.Now().Add(8 * time.Hour)},
			sessionExpiry: time.Now().Add(8 * time.Hour),
			lookupUser:    handlerUserID,
			lookupExpiry:  time.Now().Add(8 * time.Hour),
			rotateExpiry:  time.Now().Add(8 * time.Hour),
		}
		profiles := &handlerProfiles{profile: domain.Profile{
			ID:          handlerUserID,
			Phone:       "+94771234567",
			Email:       "officer@agritech.example",
			DisplayName: "Nimal Officer",
			Status:      "active",
			Roles:       []string{"agriculture_officer"},
			Permissions: []string{"records.read", "reports.read"},
		}}
		saRepo := &fakeSuperAdminRepo{
			invitePreview: domain.InvitationPreview{
				ID:          "inv-ag-1",
				Email:       "officer@agritech.example",
				RoleCode:    "agriculture_officer",
				SectorName:  "Agriculture",
				ScopeLevel:  "sector",
				Permissions: []string{"records.read", "reports.read"},
				Status:      "pending",
				ExpiresAt:   time.Now().Add(48 * time.Hour),
			},
		}
		cfg := config.Config{Environment: "production", AppOrigin: "http://localhost:3000", FirebaseProjectID: "agritech-test"}
		svc := application.New(handlerVerifier{}, idRepo, profiles, application.DevelopmentRoleAuthorization{})
		saSvc := application.NewSuperAdminService(idRepo, profiles, saRepo, mailer, cfg.AppOrigin, cfg.Environment)
		saSvc.SetEmailLinkVerifier(emailVerifier)
		h := NewHandler(svc, cfg, logger)
		h.SetSuperAdminService(saSvc)

		rawToken := challengeToken()
		verifyRes := request(h, http.MethodPost, "/api/auth/invitations/verify-email",
			`{"token":"`+rawToken+`","firebaseIdToken":"firebase-email-jwt-secret"}`,
			"http://localhost:3000", "")
		if verifyRes.Code != http.StatusOK {
			t.Fatalf("verify-email status=%d body=%s", verifyRes.Code, verifyRes.Body.String())
		}
		var verified domain.InvitationEmailVerification
		if err := json.Unmarshal(verifyRes.Body.Bytes(), &verified); err != nil {
			t.Fatal(err)
		}
		return h, idRepo, saRepo, rawToken, "__Host-agri_invite_proof=" + verified.EmailProof
	}

	t.Run("valid invitation succeeds, preserves assigned role, email, and mobile, and revokes temp session", func(t *testing.T) {
		h, idRepo, saRepo, rawToken, inviteCookie := setupVerifiedInvite(t, nil)
		rawChallenge := challengeToken()

		res := request(h, http.MethodPost, "/api/auth/invitations/accept-new",
			`{"challenge":"`+rawChallenge+`","name":"Nimal Officer","password":"StrongPassword123!","confirmPassword":"StrongPassword123!"}`,
			"http://localhost:3000", inviteCookie)
		if res.Code != http.StatusCreated {
			t.Fatalf("accept-new status=%d body=%s", res.Code, res.Body.String())
		}
		if !saRepo.acceptNewCalled {
			t.Fatal("expected AcceptInvitationNewUser repository call")
		}
		expectedTokenHash := sha256.Sum256([]byte(rawToken))
		expectedChallengeHash := sha256.Sum256([]byte(rawChallenge))
		if !bytes.Equal(saRepo.acceptNewInput.tokenHash, expectedTokenHash[:]) {
			t.Fatal("repository did not receive SHA-256 hash of invitation token")
		}
		if !bytes.Equal(saRepo.acceptNewInput.challengeHash, expectedChallengeHash[:]) {
			t.Fatal("repository did not receive SHA-256 hash of phone challenge")
		}
		if saRepo.acceptNewInput.expectedEmail != "officer@agritech.example" {
			t.Fatalf("expectedEmail = %q; want officer@agritech.example", saRepo.acceptNewInput.expectedEmail)
		}
		if !strings.HasPrefix(saRepo.acceptNewInput.passwordHash, "$argon2id$v=19$") {
			t.Fatalf("expected Argon2id password hash, got %q", saRepo.acceptNewInput.passwordHash)
		}
		if idRepo.revokeCalls != 1 {
			t.Fatalf("expected temporary onboarding session revocation, got %d", idRepo.revokeCalls)
		}

		var body struct {
			Registered bool   `json:"registered"`
			Redirect   string `json:"redirect"`
			User       struct {
				Email  string   `json:"email"`
				Mobile string   `json:"mobile"`
				Roles  []string `json:"roles"`
			} `json:"user"`
		}
		if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		if !body.Registered || body.Redirect != "/login?registered=1" {
			t.Fatalf("unexpected acceptance payload: %#v", body)
		}
		if body.User.Email != "officer@agritech.example" || body.User.Mobile != "+94771234567" {
			t.Fatalf("verified email/mobile not preserved: %#v", body.User)
		}
		if len(body.User.Roles) != 1 || body.User.Roles[0] != "agriculture_officer" {
			t.Fatalf("assigned role not preserved: %#v", body.User.Roles)
		}
	})

	t.Run("expired or already-used invitation returns 410 Gone and invalidates proof", func(t *testing.T) {
		h, idRepo, saRepo, _, inviteCookie := setupVerifiedInvite(t, nil)
		saRepo.acceptNewErr = domain.ErrInvalidInvitation

		res := request(h, http.MethodPost, "/api/auth/invitations/accept-new",
			`{"challenge":"`+challengeToken()+`","name":"Nimal Officer","password":"StrongPassword123!","confirmPassword":"StrongPassword123!"}`,
			"http://localhost:3000", inviteCookie)
		if res.Code != http.StatusGone {
			t.Fatalf("invalid/expired invitation status=%d; want 410 body=%s", res.Code, res.Body.String())
		}
		if idRepo.revokeCalls != 0 {
			t.Fatalf("failed acceptance must not revoke a non-existent session, got %d", idRepo.revokeCalls)
		}
		// Proof must have been invalidated for the expired/used invitation.
		ctxRes := request(h, http.MethodGet, "/api/auth/invitations/context", "", "", inviteCookie)
		if ctxRes.Code != http.StatusUnauthorized {
			t.Fatalf("proof should be invalidated after 410, got status=%d", ctxRes.Code)
		}
	})

	t.Run("duplicate email or mobile conflict returns 409 Conflict cleanly", func(t *testing.T) {
		h, idRepo, saRepo, _, inviteCookie := setupVerifiedInvite(t, nil)
		saRepo.acceptNewErr = domain.ErrResourceConflict

		res := request(h, http.MethodPost, "/api/auth/invitations/accept-new",
			`{"challenge":"`+challengeToken()+`","name":"Nimal Officer","password":"StrongPassword123!","confirmPassword":"StrongPassword123!"}`,
			"http://localhost:3000", inviteCookie)
		if res.Code != http.StatusConflict {
			t.Fatalf("duplicate registration status=%d; want 409 body=%s", res.Code, res.Body.String())
		}
		if idRepo.revokeCalls != 0 {
			t.Fatalf("duplicate registration must not create or revoke session, got %d", idRepo.revokeCalls)
		}
	})

	t.Run("pg_error logs safe SQLSTATE and column diagnostics without leaking secrets", func(t *testing.T) {
		var logBuf bytes.Buffer
		logger := slog.New(slog.NewJSONHandler(&logBuf, nil))
		h, idRepo, saRepo, rawToken, inviteCookie := setupVerifiedInvite(t, logger)
		saRepo.acceptNewErr = &ports.DatabaseOperationError{
			Operation: "accept_admin_invitation_new_user",
			Category:  "pg_error",
			SQLState:  "42702",
			Column:    "user_id",
			Routine:   "plpgsql_post_column_ref",
			PGMessage: `column reference "user_id" is ambiguous`,
			PGWhere:   `PL/pgSQL function identity.accept_admin_invitation_new_user(bytea,text,bytea,text,text,bytea) line 76 at SQL statement`,
		}

		res := request(h, http.MethodPost, "/api/auth/invitations/accept-new",
			`{"challenge":"`+challengeToken()+`","name":"Nimal Officer","password":"SuperSecretPassword99!","confirmPassword":"SuperSecretPassword99!"}`,
			"http://localhost:3000", inviteCookie)
		if res.Code != http.StatusInternalServerError {
			t.Fatalf("pg_error status=%d; want 500 body=%s", res.Code, res.Body.String())
		}
		if idRepo.revokeCalls != 0 {
			t.Fatalf("failed acceptance must not leave/revoke session, got %d", idRepo.revokeCalls)
		}
		// HTTP response body must remain generic and never leak internal SQL details.
		if strings.Contains(res.Body.String(), "42702") || strings.Contains(res.Body.String(), "user_id") {
			t.Fatalf("HTTP 500 response leaked internal SQL error details: %s", res.Body.String())
		}
		logs := logBuf.String()
		for _, expected := range []string{
			`"operation":"accept_admin_invitation_new_user"`,
			`"sqlstate":"42702"`,
			`"column":"user_id"`,
			`"routine":"plpgsql_post_column_ref"`,
			`column reference \"user_id\" is ambiguous`,
			`identity.accept_admin_invitation_new_user`,
		} {
			if !strings.Contains(logs, expected) {
				t.Fatalf("expected diagnostic %q in structured logs, got %s", expected, logs)
			}
		}
		for _, secret := range []string{rawToken, "SuperSecretPassword99!", "firebase-email-jwt-secret", "officer@agritech.example"} {
			if strings.Contains(logs, secret) {
				t.Fatalf("structured DB error log leaked secret %q: %s", secret, logs)
			}
		}
	})
}
