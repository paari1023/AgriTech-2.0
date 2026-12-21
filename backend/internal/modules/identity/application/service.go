package application

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/argon2"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

var ErrInvalidName = errors.New("name must contain 2 to 100 characters")
var ErrInvalidPassword = errors.New("password must contain 12 to 128 characters")
var ErrPasswordMismatch = errors.New("password confirmation does not match")
var ErrInvalidChallenge = ports.ErrInvalidChallenge
var ErrInvalidCredentials = ports.ErrInvalidCredentials

const (
	argonMemory      = 64 * 1024
	argonIterations  = 3
	argonParallelism = 1
	argonSaltLength  = 16
	argonKeyLength   = 32
)

type Session struct {
	Token     string
	ExpiresAt time.Time
}

type PhoneChallenge struct {
	Challenge                        string
	Phone                            string
	DevelopmentRoleAssignmentAllowed bool
}

type DevelopmentRoleAuthorization struct {
	Enabled      bool
	FirebaseUIDs []string
}

type Service struct {
	verifier            ports.FirebaseIDTokenVerifier
	identities          ports.IdentityRepository
	profiles            ports.ProfileRepository
	developmentRoleUIDs map[string]struct{}
}

func New(verifier ports.FirebaseIDTokenVerifier, identities ports.IdentityRepository, profiles ports.ProfileRepository, developmentRoles DevelopmentRoleAuthorization) *Service {
	authorizedUIDs := make(map[string]struct{}, len(developmentRoles.FirebaseUIDs))
	if developmentRoles.Enabled {
		for _, uid := range developmentRoles.FirebaseUIDs {
			authorizedUIDs[uid] = struct{}{}
		}
	}
	return &Service{
		verifier: verifier, identities: identities, profiles: profiles,
		developmentRoleUIDs: authorizedUIDs,
	}
}

func (s *Service) RegistrationMobileAvailable(ctx context.Context, rawPhone string) (bool, error) {
	phone, err := domain.NormalizePhone(rawPhone)
	if err != nil {
		return false, err
	}
	registered, err := s.identities.IsPhoneRegistered(ctx, phone)
	if err != nil {
		return false, err
	}
	return !registered, nil
}

func (s *Service) CreatePhoneChallenge(ctx context.Context, idToken, purpose string) (PhoneChallenge, error) {
	if purpose != ports.ChallengeRegistration && purpose != ports.ChallengeRecovery {
		return PhoneChallenge{}, ErrInvalidChallenge
	}
	identity, err := s.verifier.VerifyIDToken(ctx, idToken)
	if err != nil {
		return PhoneChallenge{}, err
	}
	phone, err := domain.NormalizePhone(identity.Phone)
	if err != nil || identity.UID == "" {
		return PhoneChallenge{}, ports.ErrInvalidFirebaseIDToken
	}
	developmentRolesAllowed := false
	if purpose == ports.ChallengeRegistration {
		registered, err := s.identities.IsPhoneRegistered(ctx, phone)
		if err != nil {
			return PhoneChallenge{}, err
		}
		if registered {
			return PhoneChallenge{}, ports.ErrRegistrationConflict
		}
		_, developmentRolesAllowed = s.developmentRoleUIDs[identity.UID]
	}
	challenge, digest, err := newOpaqueToken()
	if err != nil {
		return PhoneChallenge{}, fmt.Errorf("create verification challenge: %w", err)
	}
	if err := s.identities.CreateFirebaseChallenge(ctx, identity.UID, phone, purpose, digest[:], developmentRolesAllowed); err != nil {
		return PhoneChallenge{}, err
	}
	return PhoneChallenge{Challenge: challenge, Phone: phone, DevelopmentRoleAssignmentAllowed: developmentRolesAllowed}, nil
}

func (s *Service) Register(ctx context.Context, challenge, name, password, confirmation string, rawRoles []string) (Session, domain.Profile, error) {
	cleanName, roles, err := validateRegistration(name, rawRoles)
	if err != nil {
		return Session{}, domain.Profile{}, err
	}
	if err := validatePassword(password, confirmation); err != nil {
		return Session{}, domain.Profile{}, err
	}
	challengeHash, err := tokenDigest(challenge)
	if err != nil {
		return Session{}, domain.Profile{}, ErrInvalidChallenge
	}
	passwordHash, err := hashPassword(password)
	if err != nil {
		return Session{}, domain.Profile{}, fmt.Errorf("hash registration password: %w", err)
	}
	sessionToken, sessionHash, err := newOpaqueToken()
	if err != nil {
		return Session{}, domain.Profile{}, fmt.Errorf("create registration session: %w", err)
	}
	created, err := s.identities.RegisterWithChallenge(ctx, challengeHash[:], passwordHash, cleanName, roles, sessionHash[:])
	if err != nil {
		return Session{}, domain.Profile{}, err
	}
	profile, err := s.profiles.GetProfile(ctx, created.UserID)
	if err != nil {
		return Session{}, domain.Profile{}, err
	}
	return Session{Token: sessionToken, ExpiresAt: created.ExpiresAt}, profile, nil
}

func validateRegistration(name string, rawRoles []string) (string, []domain.Role, error) {
	name = strings.TrimSpace(name)
	if len([]rune(name)) < 2 || len([]rune(name)) > 100 {
		return "", nil, ErrInvalidName
	}
	if len(rawRoles) == 0 || len(rawRoles) > domain.MaxRegistrationRoles {
		return "", nil, domain.ErrInvalidRole
	}
	roles := make([]domain.Role, 0, len(rawRoles))
	seen := make(map[domain.Role]struct{}, len(rawRoles))
	for _, rawRole := range rawRoles {
		role, err := domain.RegistrationRole(rawRole)
		if err != nil {
			return "", nil, err
		}
		if _, exists := seen[role]; !exists {
			seen[role] = struct{}{}
			roles = append(roles, role)
		}
	}
	return name, roles, nil
}

func (s *Service) Login(ctx context.Context, rawPhone, password string) (Session, domain.Profile, error) {
	phone, err := domain.NormalizePhone(rawPhone)
	if err != nil || password == "" || len(password) > 128 {
		return Session{}, domain.Profile{}, ErrInvalidCredentials
	}
	credential, err := s.identities.FindPasswordCredential(ctx, phone)
	if err != nil {
		if errors.Is(err, domain.ErrAccountUnavailable) {
			_ = verifyPassword(password, dummyPasswordHash())
			return Session{}, domain.Profile{}, ErrInvalidCredentials
		}
		return Session{}, domain.Profile{}, err
	}
	if !verifyPassword(password, credential.PasswordHash) {
		return Session{}, domain.Profile{}, ErrInvalidCredentials
	}
	token, digest, err := newOpaqueToken()
	if err != nil {
		return Session{}, domain.Profile{}, fmt.Errorf("create login session: %w", err)
	}
	expiresAt, err := s.identities.CreateSession(ctx, credential.UserID, credential.AuthVersion, digest[:])
	if err != nil {
		if errors.Is(err, ports.ErrAuthVersionChanged) || errors.Is(err, domain.ErrAccountUnavailable) ||
			errors.Is(err, ports.ErrInvalidChallenge) {
			return Session{}, domain.Profile{}, ErrInvalidCredentials
		}
		return Session{}, domain.Profile{}, err
	}
	profile, err := s.profiles.GetProfile(ctx, credential.UserID)
	if err != nil {
		_ = s.identities.RevokeSession(ctx, digest[:])
		return Session{}, domain.Profile{}, err
	}
	if !profile.CanAccessBusiness() {
		_ = s.identities.RevokeSession(ctx, digest[:])
		return Session{}, domain.Profile{}, ErrInvalidCredentials
	}
	return Session{Token: token, ExpiresAt: expiresAt}, profile, nil
}

func (s *Service) CompletePasswordRecovery(ctx context.Context, challenge, password, confirmation string) error {
	if err := validatePassword(password, confirmation); err != nil {
		return err
	}
	challengeHash, err := tokenDigest(challenge)
	if err != nil {
		return ErrInvalidChallenge
	}
	passwordHash, err := hashPassword(password)
	if err != nil {
		return fmt.Errorf("hash recovery password: %w", err)
	}
	changed, err := s.identities.CompletePasswordRecovery(ctx, challengeHash[:], passwordHash)
	if err != nil {
		return err
	}
	if !changed {
		return ErrInvalidChallenge
	}
	return nil
}

func validatePassword(password, confirmation string) error {
	if len(password) < 12 || len(password) > 128 {
		return ErrInvalidPassword
	}
	if password != confirmation {
		return ErrPasswordMismatch
	}
	return nil
}

func (s *Service) CurrentProfile(ctx context.Context, token string) (domain.Profile, error) {
	userID, err := s.ValidateToken(ctx, token)
	if err != nil {
		return domain.Profile{}, err
	}
	profile, err := s.profiles.GetProfile(ctx, userID)
	if err != nil {
		return domain.Profile{}, err
	}
	if profile.ID != userID || !profile.CanAccessBusiness() {
		return domain.Profile{}, domain.ErrAccountUnavailable
	}
	return profile, nil
}

func (s *Service) Refresh(ctx context.Context, token string) (Session, error) {
	oldHash, err := tokenDigest(token)
	if err != nil {
		return Session{}, ports.ErrInvalidSession
	}
	newToken, newHash, err := newOpaqueToken()
	if err != nil {
		return Session{}, fmt.Errorf("rotate session token: %w", err)
	}
	expiresAt, err := s.identities.RotateSession(ctx, oldHash[:], newHash[:])
	if err != nil {
		if errors.Is(err, ports.ErrInvalidChallenge) || errors.Is(err, domain.ErrAccountUnavailable) {
			return Session{}, ports.ErrInvalidSession
		}
		return Session{}, err
	}
	return Session{Token: newToken, ExpiresAt: expiresAt}, nil
}

func (s *Service) Logout(ctx context.Context, token string) error {
	if token == "" {
		return nil
	}
	digest, err := tokenDigest(token)
	if err != nil {
		return nil
	}
	return s.identities.RevokeSession(ctx, digest[:])
}

func (s *Service) ValidateToken(ctx context.Context, token string) (string, error) {
	digest, err := tokenDigest(token)
	if err != nil {
		return "", ports.ErrInvalidSession
	}
	userID, expiry, err := s.identities.LookupSession(ctx, digest[:])
	if err != nil {
		if errors.Is(err, ports.ErrInvalidSession) {
			return "", ports.ErrInvalidSession
		}
		return "", err
	}
	if userID == "" || !expiry.After(time.Now()) {
		return "", ports.ErrInvalidSession
	}
	return userID, nil
}

func newOpaqueToken() (string, [32]byte, error) {
	var digest [32]byte
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", digest, err
	}
	token := base64.RawURLEncoding.EncodeToString(raw)
	digest = sha256.Sum256([]byte(token))
	return token, digest, nil
}

func tokenDigest(token string) ([32]byte, error) {
	var empty [32]byte
	if len(token) != 43 {
		return empty, errors.New("invalid opaque token")
	}
	decoded, err := base64.RawURLEncoding.DecodeString(token)
	if err != nil || len(decoded) != 32 {
		return empty, errors.New("invalid opaque token")
	}
	return sha256.Sum256([]byte(token)), nil
}

func hashPassword(password string) (string, error) {
	salt := make([]byte, argonSaltLength)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key := argon2.IDKey([]byte(password), salt, argonIterations, argonMemory, argonParallelism, argonKeyLength)
	return fmt.Sprintf("$argon2id$v=19$m=%d,t=%d,p=%d$%s$%s",
		argonMemory, argonIterations, argonParallelism,
		base64.RawStdEncoding.EncodeToString(salt),
		base64.RawStdEncoding.EncodeToString(key)), nil
}

func verifyPassword(password, encoded string) bool {
	parts := strings.Split(encoded, "$")
	if len(parts) != 6 || parts[0] != "" || parts[1] != "argon2id" || parts[2] != "v=19" {
		return false
	}
	params := strings.Split(parts[3], ",")
	if len(params) != 3 {
		return false
	}
	memory, errM := strconv.ParseUint(strings.TrimPrefix(params[0], "m="), 10, 32)
	iterations, errT := strconv.ParseUint(strings.TrimPrefix(params[1], "t="), 10, 32)
	parallelism, errP := strconv.ParseUint(strings.TrimPrefix(params[2], "p="), 10, 8)
	salt, errSalt := base64.RawStdEncoding.DecodeString(parts[4])
	expected, errExpected := base64.RawStdEncoding.DecodeString(parts[5])
	if errM != nil || errT != nil || errP != nil || errSalt != nil || errExpected != nil ||
		memory < 19456 || memory > 99999 || iterations < 2 || iterations > 10 ||
		parallelism < 1 || parallelism > 8 || len(salt) < 16 || len(expected) < 32 || len(expected) > 64 {
		return false
	}
	actual := argon2.IDKey([]byte(password), salt, uint32(iterations), uint32(memory), uint8(parallelism), uint32(len(expected)))
	return subtle.ConstantTimeCompare(actual, expected) == 1
}

var dummyHashOnce sync.Once
var dummyHash string

func dummyPasswordHash() string {
	dummyHashOnce.Do(func() {
		salt := []byte("agri-dummy-salt!")
		key := argon2.IDKey([]byte("not-a-real-password"), salt, argonIterations, argonMemory, argonParallelism, argonKeyLength)
		dummyHash = fmt.Sprintf("$argon2id$v=19$m=%d,t=%d,p=%d$%s$%s",
			argonMemory, argonIterations, argonParallelism,
			base64.RawStdEncoding.EncodeToString(salt),
			base64.RawStdEncoding.EncodeToString(key))
	})
	return dummyHash
}
