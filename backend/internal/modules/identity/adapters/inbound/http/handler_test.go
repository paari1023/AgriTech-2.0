package identityhttp

import (
	"context"
	"encoding/base64"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/config"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

const handlerUserID = "8a49fe07-4d39-42c5-9653-0927e0ec3e41"

type handlerVerifier struct{}

func (handlerVerifier) VerifyIDToken(context.Context, string) (ports.FirebasePhoneIdentity, error) {
	return ports.FirebasePhoneIdentity{UID: "firebase-user", Phone: "+94771234567", AuthTime: time.Now()}, nil
}

type handlerIdentityRepository struct {
	challengePurpose         string
	challengeUID             string
	challengePhone           string
	challengeDevRolesAllowed bool
	checkedPhone             string
	registeredPhone          bool
	registeredPhoneErr       error
	registerCalls            int
	registerErr              error
	registerRoles            []domain.Role
	registerHash             []byte
	passwordHash             string
	registration             ports.RegistrationSession
	credential               ports.PasswordCredential
	credentialErr            error
	sessionExpiry            time.Time
	sessionErr               error
	lookupUser               string
	lookupExpiry             time.Time
	rotateExpiry             time.Time
	revokeCalls              int
	recoveryApplied          bool
	recoveryCalls            int
}

func (r *handlerIdentityRepository) IsPhoneRegistered(_ context.Context, phone string) (bool, error) {
	r.checkedPhone = phone
	return r.registeredPhone, r.registeredPhoneErr
}
func (r *handlerIdentityRepository) CreateFirebaseChallenge(_ context.Context, uid, phone, purpose string, _ []byte, developmentRolesAllowed bool) error {
	r.challengeUID, r.challengePhone, r.challengePurpose = uid, phone, purpose
	r.challengeDevRolesAllowed = developmentRolesAllowed
	return nil
}
func (r *handlerIdentityRepository) RegisterWithChallenge(_ context.Context, _ []byte, passwordHash, _ string, roles []domain.Role, sessionHash []byte) (ports.RegistrationSession, error) {
	r.registerCalls++
	r.registerRoles = append([]domain.Role(nil), roles...)
	r.passwordHash = passwordHash
	r.registerHash = append([]byte(nil), sessionHash...)
	return r.registration, r.registerErr
}
func (r *handlerIdentityRepository) FindPasswordCredential(context.Context, string) (ports.PasswordCredential, error) {
	return r.credential, r.credentialErr
}
func (r *handlerIdentityRepository) CreateSession(context.Context, string, int64, []byte) (time.Time, error) {
	return r.sessionExpiry, r.sessionErr
}
func (r *handlerIdentityRepository) LookupSession(context.Context, []byte) (string, time.Time, error) {
	return r.lookupUser, r.lookupExpiry, nil
}
func (r *handlerIdentityRepository) RotateSession(context.Context, []byte, []byte) (time.Time, error) {
	return r.rotateExpiry, nil
}
func (r *handlerIdentityRepository) RevokeSession(context.Context, []byte) error {
	r.revokeCalls++
	return nil
}
func (r *handlerIdentityRepository) CompletePasswordRecovery(_ context.Context, _ []byte, _ string) (bool, error) {
	r.recoveryCalls++
	return r.recoveryApplied, nil
}

type handlerProfiles struct {
	profile domain.Profile
}

func (p *handlerProfiles) GetProfile(context.Context, string) (domain.Profile, error) {
	return p.profile, nil
}

func newTestHandler() (*Handler, *handlerIdentityRepository, *handlerProfiles) {
	return newTestHandlerWithDevelopmentRoles(false, nil)
}

func newTestHandlerWithDevelopmentRoles(enabled bool, uids []string) (*Handler, *handlerIdentityRepository, *handlerProfiles) {
	repo := &handlerIdentityRepository{
		registration:  ports.RegistrationSession{UserID: handlerUserID, ExpiresAt: time.Now().Add(8 * time.Hour)},
		sessionExpiry: time.Now().Add(8 * time.Hour),
		lookupUser:    handlerUserID,
		lookupExpiry:  time.Now().Add(8 * time.Hour),
		rotateExpiry:  time.Now().Add(8 * time.Hour),
	}
	profiles := &handlerProfiles{profile: domain.Profile{
		ID: handlerUserID, Phone: "+94771234567", DisplayName: "Farm User",
		Status: "active", Roles: []string{"farmer"},
	}}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	cfg := config.Config{Environment: "test", AppOrigin: "http://localhost:5173", FirebaseProjectID: "agritech-test"}
	service := application.New(handlerVerifier{}, repo, profiles, application.DevelopmentRoleAuthorization{
		Enabled: enabled, FirebaseUIDs: uids,
	})
	return NewHandler(service, cfg, logger), repo, profiles
}

func request(h *Handler, method, path, body, origin, cookie string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	if cookie != "" {
		req.Header.Set("Cookie", cookie)
	}
	recorder := httptest.NewRecorder()
	h.muxForTest(recorder, req)
	return recorder
}

func (h *Handler) muxForTest(w http.ResponseWriter, r *http.Request) {
	mux := http.NewServeMux()
	h.Register(mux)
	mux.ServeHTTP(w, r)
}

func challengeToken() string {
	return base64.RawURLEncoding.EncodeToString(make([]byte, 32))
}

func TestAuthConfigAdvertisesFirebaseGoFlowWithoutProviderSecrets(t *testing.T) {
	h, _, _ := newTestHandler()
	response := request(h, http.MethodGet, "/api/auth/config", "", "", "")
	body := response.Body.String()
	if response.Code != http.StatusOK ||
		!strings.Contains(body, `"authBackend":"go"`) ||
		!strings.Contains(body, `"otpProvider":"firebase"`) ||
		!strings.Contains(body, `"otpLength":6`) ||
		!strings.Contains(body, `"otpConfigured":true`) {
		t.Fatalf("unexpected auth config response: %s", body)
	}
}

func TestFirebaseVerifyCreatesPurposeBoundChallenge(t *testing.T) {
	h, repo, _ := newTestHandler()
	response := request(h, http.MethodPost, "/api/auth/firebase-verify",
		`{"idToken":"signed-token","purpose":"registration"}`, "http://localhost:5173", "")
	if response.Code != http.StatusOK || !strings.Contains(response.Body.String(), `"challenge"`) ||
		!strings.Contains(response.Body.String(), `"developmentRoleAssignmentAllowed":false`) ||
		repo.challengePurpose != ports.ChallengeRegistration ||
		repo.challengeUID != "firebase-user" || repo.challengePhone != "+94771234567" {
		t.Fatalf("Firebase verification status=%d body=%s metadata=%#v", response.Code, response.Body.String(), repo)
	}
}

func TestRegistrationAvailabilityUsesBackendAndDoesNotCache(t *testing.T) {
	h, repo, _ := newTestHandler()
	response := request(h, http.MethodPost, "/api/auth/registration/availability",
		`{"mobile":"077 123 4567"}`, "http://localhost:5173", "")
	if response.Code != http.StatusOK || response.Body.String() != "{\"available\":true}\n" ||
		response.Header().Get("Cache-Control") != "no-store" || repo.checkedPhone != "+94771234567" {
		t.Fatalf("availability status=%d body=%s cache-control=%q", response.Code, response.Body.String(), response.Header().Get("Cache-Control"))
	}
}

func TestRegistrationAvailabilityRejectsExistingMobileAndIsRateLimited(t *testing.T) {
	h, repo, _ := newTestHandler()
	repo.registeredPhone = true
	response := request(h, http.MethodPost, "/api/auth/registration/availability",
		`{"mobile":"+94771234567"}`, "http://localhost:5173", "")
	if response.Code != http.StatusOK || response.Body.String() != "{\"available\":false}\n" ||
		response.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("existing-phone availability status=%d body=%s", response.Code, response.Body.String())
	}
	for i := 1; i < 5; i++ {
		request(h, http.MethodPost, "/api/auth/registration/availability",
			`{"mobile":"+94771234567"}`, "http://localhost:5173", "")
	}
	limited := request(h, http.MethodPost, "/api/auth/registration/availability",
		`{"mobile":"+94771234567"}`, "http://localhost:5173", "")
	if limited.Code != http.StatusTooManyRequests {
		t.Fatalf("sixth availability request status=%d; want rate limit", limited.Code)
	}
}

func TestFirebaseVerifyRejectsExistingRegistrationAfterOTP(t *testing.T) {
	h, repo, _ := newTestHandler()
	repo.registeredPhone = true
	response := request(h, http.MethodPost, "/api/auth/firebase-verify",
		`{"idToken":"signed-token","purpose":"registration"}`, "http://localhost:5173", "")
	if response.Code != http.StatusConflict || repo.challengePurpose != "" {
		t.Fatalf("existing-phone post-OTP check status=%d challenge=%q", response.Code, repo.challengePurpose)
	}
}

func TestAuthorizedFirebaseTesterGetsChallengeBoundAdministrativeRoles(t *testing.T) {
	h, repo, _ := newTestHandlerWithDevelopmentRoles(true, []string{"firebase-user"})
	response := request(h, http.MethodPost, "/api/auth/firebase-verify",
		`{"idToken":"signed-token","purpose":"registration"}`, "http://localhost:5173", "")
	if response.Code != http.StatusOK || !repo.challengeDevRolesAllowed ||
		!strings.Contains(response.Body.String(), `"developmentRoleAssignmentAllowed":true`) {
		t.Fatalf("authorized tester verification status=%d body=%s repo=%#v", response.Code, response.Body.String(), repo)
	}
}

func TestFirebaseVerifyRequiresSameOrigin(t *testing.T) {
	h, repo, _ := newTestHandler()
	response := request(h, http.MethodPost, "/api/auth/firebase-verify",
		`{"idToken":"signed-token","purpose":"registration"}`, "https://attacker.test", "")
	if response.Code != http.StatusForbidden || repo.challengePurpose != "" {
		t.Fatalf("cross-origin verification status=%d purpose=%q", response.Code, repo.challengePurpose)
	}
}

func TestRegistrationRejectsPrivilegedAndMixedRolesBeforeRepository(t *testing.T) {
	h, repo, _ := newTestHandlerWithDevelopmentRoles(true, []string{"firebase-user"})
	for _, roles := range []string{`["super_admin"]`, `["farmer","auditor"]`} {
		body := `{"challenge":"` + challengeToken() + `","name":"Farm User","password":"a long unique passphrase","confirmPassword":"a long unique passphrase","roles":` + roles + `}`
		response := request(h, http.MethodPost, "/api/auth/register", body, "http://localhost:5173", "")
		if response.Code != http.StatusBadRequest || repo.registerCalls != 0 || len(response.Result().Cookies()) != 0 {
			t.Fatalf("role escalation with roles=%s status=%d register calls=%d", roles, response.Code, repo.registerCalls)
		}
	}
}

func TestRegistrationSetsEightHourHttpOnlySessionCookie(t *testing.T) {
	h, repo, _ := newTestHandler()
	response := request(h, http.MethodPost, "/api/auth/register",
		`{"challenge":"`+challengeToken()+`","name":"Farm User","password":"a long unique passphrase","confirmPassword":"a long unique passphrase","roles":["farmer"]}`,
		"http://localhost:5173", "")
	if response.Code != http.StatusCreated || repo.registerCalls != 1 || len(repo.registerHash) != 32 ||
		!strings.HasPrefix(repo.passwordHash, "$argon2id$") ||
		!strings.Contains(response.Body.String(), handlerUserID) {
		t.Fatalf("registration status=%d calls=%d body=%s", response.Code, repo.registerCalls, response.Body.String())
	}
	cookies := response.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatalf("got %d cookies; want one Go-managed session", len(cookies))
	}
	cookie := cookies[0]
	if cookie.Name != "agri_session" || !cookie.HttpOnly || cookie.SameSite != http.SameSiteStrictMode ||
		cookie.MaxAge < 7*60*60 || cookie.MaxAge > 8*60*60 {
		t.Fatalf("session cookie attributes = %#v", cookie)
	}
}

func TestAuthenticationAuthorizationAndOwnershipUseGoManagedPrincipal(t *testing.T) {
	h, _, profiles := newTestHandler()
	called := 0
	leaf := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { called++; w.WriteHeader(http.StatusNoContent) })
	protected := h.Authenticate(RequireRole("farmer", RequirePermission("market.listing.create", leaf)))
	req := httptest.NewRequest(http.MethodGet, "/private", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: challengeToken()})
	response := httptest.NewRecorder()
	protected.ServeHTTP(response, req)
	if response.Code != http.StatusForbidden || called != 0 {
		t.Fatalf("permission should deny by default: status=%d called=%d", response.Code, called)
	}
	profiles.profile.Permissions = []string{"market.listing.create"}
	response = httptest.NewRecorder()
	protected.ServeHTTP(response, req)
	if response.Code != http.StatusNoContent || called != 1 {
		t.Fatalf("authorized request status=%d called=%d", response.Code, called)
	}
}

func TestOwnershipMiddlewareUsesAuthenticatedPrincipal(t *testing.T) {
	h, _, _ := newTestHandler()
	called := 0
	check := func(_ context.Context, userID string, _ *http.Request) (bool, error) {
		return userID == handlerUserID, nil
	}
	protected := h.Authenticate(RequireOwnership(check, http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		called++
		w.WriteHeader(http.StatusNoContent)
	})))
	req := httptest.NewRequest(http.MethodGet, "/private/resource", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: challengeToken()})
	response := httptest.NewRecorder()
	protected.ServeHTTP(response, req)
	if response.Code != http.StatusNoContent || called != 1 {
		t.Fatalf("owned resource denied: status=%d calls=%d", response.Code, called)
	}
}

func TestRecoveryChallengeDoesNotRevealUnknownAccount(t *testing.T) {
	h, repo, _ := newTestHandler()
	response := request(h, http.MethodPost, "/api/auth/recover/complete",
		`{"challenge":"`+challengeToken()+`","password":"a new unique passphrase","confirmPassword":"a new unique passphrase"}`,
		"http://localhost:5173", "")
	if response.Code != http.StatusUnauthorized || strings.Contains(strings.ToLower(response.Body.String()), "account") || repo.recoveryCalls != 1 {
		t.Fatalf("recovery response status=%d body=%s", response.Code, response.Body.String())
	}
}

func TestInvalidJSONAndMissingAuthenticationUseSafeStatuses(t *testing.T) {
	h, _, _ := newTestHandler()
	bad := request(h, http.MethodPost, "/api/auth/login", `{"mobile":`, "http://localhost:5173", "")
	if bad.Code != http.StatusBadRequest {
		t.Fatalf("invalid JSON status=%d", bad.Code)
	}
	me := request(h, http.MethodGet, "/api/auth/me", "", "", "")
	if me.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated /me status=%d", me.Code)
	}
}
