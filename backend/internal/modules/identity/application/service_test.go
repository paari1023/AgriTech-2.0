package application

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

type fakeVerifier struct {
	identity ports.FirebasePhoneIdentity
	err      error
}

func (v fakeVerifier) VerifyIDToken(context.Context, string) (ports.FirebasePhoneIdentity, error) {
	return v.identity, v.err
}

type fakeIdentityRepository struct {
	challengeUID, challengePhone, challengePurpose string
	challengeHash                                  []byte
	developmentRolesAllowed                        bool
	checkedPhone                                   string
	registeredPhone                                bool
	registeredPhoneErr                             error
	credential                                     ports.PasswordCredential
	credentialErr                                  error
	registration                                   ports.RegistrationSession
	registrationHash                               []byte
	registrationPasswordHash                       string
	registrationRoles                              []domain.Role
	registerCalls                                  int
	sessionVersion                                 int64
	sessionHash                                    []byte
	sessionExpiry                                  time.Time
	sessionErr                                     error
	lookupUser                                     string
	lookupExpiry                                   time.Time
	lookupErr                                      error
	rotateExpiry                                   time.Time
	rotateErr                                      error
	recoveryApplied                                bool
	recoveryErr                                    error
	recoveryHash                                   []byte
	recoveryPasswordHash                           string
	revokeCalls                                    int
}

func (r *fakeIdentityRepository) IsPhoneRegistered(_ context.Context, phone string) (bool, error) {
	r.checkedPhone = phone
	return r.registeredPhone, r.registeredPhoneErr
}
func (r *fakeIdentityRepository) CreateFirebaseChallenge(_ context.Context, uid, phone, purpose string, hash []byte, developmentRolesAllowed bool) error {
	r.challengeUID, r.challengePhone, r.challengePurpose = uid, phone, purpose
	r.challengeHash = append([]byte(nil), hash...)
	r.developmentRolesAllowed = developmentRolesAllowed
	return nil
}
func (r *fakeIdentityRepository) RegisterWithChallenge(_ context.Context, hash []byte, passwordHash, _ string, roles []domain.Role, sessionHash []byte) (ports.RegistrationSession, error) {
	r.registerCalls++
	r.registrationHash = append([]byte(nil), hash...)
	r.registrationPasswordHash = passwordHash
	r.registrationRoles = append([]domain.Role(nil), roles...)
	r.sessionHash = append([]byte(nil), sessionHash...)
	return r.registration, nil
}
func (r *fakeIdentityRepository) FindPasswordCredential(context.Context, string) (ports.PasswordCredential, error) {
	return r.credential, r.credentialErr
}
func (r *fakeIdentityRepository) CreateSession(_ context.Context, _ string, version int64, hash []byte) (time.Time, error) {
	r.sessionVersion = version
	r.sessionHash = append([]byte(nil), hash...)
	return r.sessionExpiry, r.sessionErr
}
func (r *fakeIdentityRepository) LookupSession(context.Context, []byte) (string, time.Time, error) {
	return r.lookupUser, r.lookupExpiry, r.lookupErr
}
func (r *fakeIdentityRepository) RotateSession(context.Context, []byte, []byte) (time.Time, error) {
	return r.rotateExpiry, r.rotateErr
}
func (r *fakeIdentityRepository) RevokeSession(context.Context, []byte) error {
	r.revokeCalls++
	return nil
}
func (r *fakeIdentityRepository) CompletePasswordRecovery(_ context.Context, hash []byte, passwordHash string) (bool, error) {
	r.recoveryHash = append([]byte(nil), hash...)
	r.recoveryPasswordHash = passwordHash
	return r.recoveryApplied, r.recoveryErr
}

type fakeProfileRepository struct {
	profile domain.Profile
	err     error
}

func (r fakeProfileRepository) GetProfile(context.Context, string) (domain.Profile, error) {
	return r.profile, r.err
}

func newTestService(repo *fakeIdentityRepository, verifier ports.FirebaseIDTokenVerifier, profile domain.Profile) *Service {
	return New(verifier, repo, fakeProfileRepository{profile: profile}, DevelopmentRoleAuthorization{})
}

func TestFirebaseChallengeIsPurposeBoundAndStoresOnlyDigest(t *testing.T) {
	repo := &fakeIdentityRepository{}
	service := newTestService(repo, fakeVerifier{identity: ports.FirebasePhoneIdentity{
		UID: "firebase-uid", Phone: "077 123 4567",
	}}, domain.Profile{})

	challenge, err := service.CreatePhoneChallenge(context.Background(), "signed-id-token", ports.ChallengeRegistration)
	if err != nil {
		t.Fatal(err)
	}
	if challenge.Phone != "+94771234567" || len(challenge.Challenge) != 43 {
		t.Fatalf("challenge = %#v; want normalized phone and opaque 32-byte token", challenge)
	}
	if repo.challengeUID != "firebase-uid" || repo.challengePhone != challenge.Phone ||
		repo.challengePurpose != ports.ChallengeRegistration || len(repo.challengeHash) != 32 || repo.developmentRolesAllowed {
		t.Fatalf("persisted challenge metadata is incorrect: %#v", repo)
	}
	if string(repo.challengeHash) == challenge.Challenge {
		t.Fatal("repository received the raw challenge instead of its digest")
	}
	if _, err := service.CreatePhoneChallenge(context.Background(), "signed-id-token", "login"); !errors.Is(err, ErrInvalidChallenge) {
		t.Fatalf("unsupported challenge purpose error = %v", err)
	}
}

func TestRegistrationAvailabilityNormalizesAndRejectsExistingPhoneBeforeChallenge(t *testing.T) {
	repo := &fakeIdentityRepository{registeredPhone: true}
	service := newTestService(repo, fakeVerifier{identity: ports.FirebasePhoneIdentity{
		UID: "firebase-uid", Phone: "+94771234567",
	}}, domain.Profile{})

	available, err := service.RegistrationMobileAvailable(context.Background(), "077 123 4567")
	if err != nil || available {
		t.Fatalf("availability = %v, error = %v; want existing phone unavailable", available, err)
	}
	if repo.checkedPhone != "+94771234567" {
		t.Fatalf("repository received phone %q; want normalized E.164", repo.checkedPhone)
	}
	if _, err := service.CreatePhoneChallenge(context.Background(), "signed-id-token", ports.ChallengeRegistration); !errors.Is(err, ports.ErrRegistrationConflict) {
		t.Fatalf("existing-phone challenge error = %v", err)
	}
	if repo.challengeUID != "" {
		t.Fatal("existing phone reached Firebase challenge storage")
	}
}

func TestAuthorizedFirebaseUIDBindsDevelopmentRolesToRegistrationChallenge(t *testing.T) {
	repo := &fakeIdentityRepository{}
	service := New(
		fakeVerifier{identity: ports.FirebasePhoneIdentity{UID: "tester-uid", Phone: "+94771234567"}},
		repo,
		fakeProfileRepository{},
		DevelopmentRoleAuthorization{Enabled: true, FirebaseUIDs: []string{"tester-uid"}},
	)

	challenge, err := service.CreatePhoneChallenge(context.Background(), "signed-id-token", ports.ChallengeRegistration)
	if err != nil {
		t.Fatal(err)
	}
	if !challenge.DevelopmentRoleAssignmentAllowed || !repo.developmentRolesAllowed {
		t.Fatal("authorized tester was not recorded on the server-created challenge")
	}
}

func TestRegistrationValidatesRolesBeforeAtomicRepositoryCall(t *testing.T) {
	repo := &fakeIdentityRepository{}
	repo.registration = ports.RegistrationSession{
		UserID: "8a49fe07-4d39-42c5-9653-0927e0ec3e41", ExpiresAt: time.Now().Add(8 * time.Hour),
	}
	profile := domain.Profile{ID: repo.registration.UserID, Status: "active", Roles: []string{"farmer"}}
	service := newTestService(repo, fakeVerifier{}, profile)
	challenge, _, err := newOpaqueToken()
	if err != nil {
		t.Fatal(err)
	}

	if _, _, err := service.Register(context.Background(), challenge, "Farm User", "long unique passphrase", "long unique passphrase", []string{"unknown_role"}); !errors.Is(err, domain.ErrInvalidRole) {
		t.Fatalf("unknown registration role error = %v", err)
	}
	if repo.registerCalls != 0 {
		t.Fatal("invalid role reached the atomic registration repository")
	}

	session, createdProfile, err := service.Register(context.Background(), challenge, " Farm User ", "long unique passphrase", "long unique passphrase", []string{"farmer", "farmer"})
	if err != nil {
		t.Fatal(err)
	}
	if repo.registerCalls != 1 || len(repo.registrationHash) != 32 || len(repo.sessionHash) != 32 {
		t.Fatalf("registration transaction inputs not prepared: %#v", repo)
	}
	if !strings.HasPrefix(repo.registrationPasswordHash, "$argon2id$v=19$m=65536,t=3,p=1$") {
		t.Fatalf("password hash is not Argon2id: %q", repo.registrationPasswordHash)
	}
	if len(repo.registrationRoles) != 1 || repo.registrationRoles[0] != domain.RoleFarmer {
		t.Fatalf("duplicate roles were not deduplicated: %v", repo.registrationRoles)
	}
	if session.Token == "" || !session.ExpiresAt.Equal(repo.registration.ExpiresAt) || createdProfile.ID != profile.ID {
		t.Fatalf("registration result = %#v, %#v", session, createdProfile)
	}
}

func TestRegistrationAcceptsPublicRolesAndEnforcesSelectionMaximum(t *testing.T) {
	roles := []string{"farmer", "landowner", "seller", "buyer", "vehicle_owner", "driver", "warehouse_operator"}
	_, parsed, err := validateRegistration("Test User", roles)
	if err != nil || len(parsed) != domain.MaxRegistrationRoles {
		t.Fatalf("all role selections parsed as %d roles, error=%v", len(parsed), err)
	}
	if _, _, err := validateRegistration("Test User", append(roles, "farmer")); !errors.Is(err, domain.ErrInvalidRole) {
		t.Fatalf("selection above supported maximum error = %v", err)
	}
}

func TestDevelopmentRoleAuthorizationCannotExpandPublicRegistration(t *testing.T) {
	for _, roles := range [][]string{
		{"super_admin"},
		{"agriculture_officer"},
		{"farmer", "auditor"},
		{"buyer", "financial_institution"},
	} {
		if _, _, err := validateRegistration("Test User", roles); !errors.Is(err, domain.ErrInvalidRole) {
			t.Errorf("validateRegistration(%v) error = %v, want invalid role", roles, err)
		}
	}
}

func TestLoginVerifiesArgon2idBeforeCreatingVersionBoundSession(t *testing.T) {
	hash, err := hashPassword("long unique passphrase")
	if err != nil {
		t.Fatal(err)
	}
	repo := &fakeIdentityRepository{
		credential: ports.PasswordCredential{
			UserID: "8a49fe07-4d39-42c5-9653-0927e0ec3e41", PasswordHash: hash, AuthVersion: 4,
		},
		sessionExpiry: time.Now().Add(8 * time.Hour),
	}
	profile := domain.Profile{ID: repo.credential.UserID, Status: "active", Roles: []string{"farmer"}}
	service := newTestService(repo, fakeVerifier{}, profile)
	session, _, err := service.Login(context.Background(), "0771234567", "long unique passphrase")
	if err != nil {
		t.Fatal(err)
	}
	if session.Token == "" || repo.sessionVersion != 4 || len(repo.sessionHash) != 32 {
		t.Fatalf("session was not created with credential version: %#v", repo)
	}

	if _, _, err := service.Login(context.Background(), "0771234567", "wrong password"); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("wrong password error = %v", err)
	}
	if repo.sessionVersion != 4 {
		t.Fatal("wrong password created another session")
	}
}

func TestRecoveryConsumesChallengeAndUsesArgon2id(t *testing.T) {
	repo := &fakeIdentityRepository{recoveryApplied: false}
	service := newTestService(repo, fakeVerifier{}, domain.Profile{})
	challenge, _, err := newOpaqueToken()
	if err != nil {
		t.Fatal(err)
	}
	if err := service.CompletePasswordRecovery(context.Background(), challenge, "new unique passphrase", "new unique passphrase"); !errors.Is(err, ErrInvalidChallenge) {
		t.Fatalf("recovery for an unregistered Firebase identity error = %v", err)
	}
	repo.recoveryApplied = true
	if err := service.CompletePasswordRecovery(context.Background(), challenge, "new unique passphrase", "new unique passphrase"); err != nil {
		t.Fatal(err)
	}
	if len(repo.recoveryHash) != 32 || !strings.HasPrefix(repo.recoveryPasswordHash, "$argon2id$") {
		t.Fatalf("recovery did not pass hashed challenge/password: %#v", repo)
	}
	if err := service.CompletePasswordRecovery(context.Background(), "bad", "new unique passphrase", "new unique passphrase"); !errors.Is(err, ErrInvalidChallenge) {
		t.Fatalf("malformed challenge error = %v", err)
	}
}

func TestLoginSurfacesCredentialRepositoryFailures(t *testing.T) {
	databaseErr := errors.New("identity database operation failed")
	repo := &fakeIdentityRepository{credentialErr: databaseErr}
	service := newTestService(repo, fakeVerifier{}, domain.Profile{})
	if _, _, err := service.Login(context.Background(), "0771234567", "long unique passphrase"); !errors.Is(err, databaseErr) {
		t.Fatalf("database failure was hidden as invalid credentials: %v", err)
	}
}

func TestValidateTokenSeparatesInvalidSessionAndDatabaseFailure(t *testing.T) {
	validToken := "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
	repo := &fakeIdentityRepository{
		lookupErr: ports.ErrInvalidSession,
	}
	service := newTestService(repo, fakeVerifier{}, domain.Profile{})
	if _, err := service.ValidateToken(context.Background(), validToken); !errors.Is(err, ports.ErrInvalidSession) {
		t.Fatalf("invalid session error = %v", err)
	}

	databaseErr := ports.ErrDatabaseUnavailable
	repo.lookupErr = databaseErr
	if _, err := service.ValidateToken(context.Background(), validToken); !errors.Is(err, ports.ErrDatabaseUnavailable) {
		t.Fatalf("database failure was converted into invalid session: %v", err)
	}
}

func TestPasswordAndOpaqueTokenValidation(t *testing.T) {
	hash, err := hashPassword("correct horse battery staple")
	if err != nil {
		t.Fatal(err)
	}
	if !verifyPassword("correct horse battery staple", hash) || verifyPassword("incorrect", hash) {
		t.Fatal("Argon2id password verification returned an incorrect result")
	}
	if verifyPassword("correct horse battery staple", strings.Replace(hash, "m=65536", "m=1", 1)) {
		t.Fatal("password verification accepted out-of-policy Argon2 parameters")
	}
	if _, err := tokenDigest("short"); err == nil {
		t.Fatal("token digest accepted a malformed opaque token")
	}
}

func TestLoginRejectsAuthVersionRace(t *testing.T) {
	hash, err := hashPassword("long unique passphrase")
	if err != nil {
		t.Fatal(err)
	}
	repo := &fakeIdentityRepository{
		credential: ports.PasswordCredential{UserID: "user-1", PasswordHash: hash, AuthVersion: 2},
		sessionErr: ports.ErrAuthVersionChanged,
	}
	service := newTestService(repo, fakeVerifier{}, domain.Profile{ID: "user-1", Status: "active"})
	if _, _, err := service.Login(context.Background(), "0771234567", "long unique passphrase"); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("concurrent password reset did not fail login closed: %v", err)
	}
}
