package ports

import (
	"context"
	"errors"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

var ErrInvalidCredentials = errors.New("invalid credentials")
var ErrInvalidSession = errors.New("invalid or expired session")
var ErrInvalidChallenge = errors.New("invalid or expired verification challenge")
var ErrInvalidFirebaseIDToken = errors.New("invalid or expired Firebase ID token")
var ErrProviderUnavailable = errors.New("authentication provider is unavailable")
var ErrRegistrationConflict = errors.New("registration conflicts with an existing account")
var ErrAuthVersionChanged = errors.New("credentials changed during authentication")
var ErrEmailQuotaExceeded = errors.New("invitation email daily quota exceeded")
var ErrEmailProviderUnavailable = errors.New("invitation email provider is unavailable")
var ErrEmailVerificationRequired = errors.New("verified email link proof is required to accept this invitation")
var ErrInvalidEmailProof = errors.New("email verification proof is invalid, expired, or does not match this invitation")
var ErrDatabaseTimeout = errors.New("database operation timed out")
var ErrDatabaseUnavailable = errors.New("database connection is unavailable")
var ErrRequestCanceled = errors.New("request was canceled before completion")

// DatabaseOperationError wraps non-domain database failures with safe,
// non-secret operational metadata (operation name, failure category, SQLSTATE,
// catalog identifiers, and sanitized PostgreSQL structural diagnostics) for
// structured server-side logging only.
type DatabaseOperationError struct {
	Operation  string
	Category   string
	SQLState   string
	Constraint string
	Schema     string
	Table      string
	Column     string
	Routine    string
	PGMessage  string
	PGWhere    string
	Cause      error
}

func (e *DatabaseOperationError) Error() string {
	if e.SQLState != "" {
		return "super admin database operation failed (" + e.Operation + ": " + e.Category + ", sqlstate=" + e.SQLState + ")"
	}
	return "super admin database operation failed (" + e.Operation + ": " + e.Category + ")"
}

func (e *DatabaseOperationError) Unwrap() error {
	return e.Cause
}

const (
	ChallengeRegistration = "registration"
	ChallengeRecovery     = "recovery"
)

type FirebasePhoneIdentity struct {
	UID      string
	Phone    string
	AuthTime time.Time
}

type FirebaseEmailIdentity struct {
	UID            string
	Email          string
	EmailVerified  bool
	SignInProvider string
	AuthTime       time.Time
}

type FirebaseIDTokenVerifier interface {
	VerifyIDToken(context.Context, string) (FirebasePhoneIdentity, error)
}

type FirebaseEmailLinkVerifier interface {
	VerifyEmailLinkIDToken(context.Context, string) (FirebaseEmailIdentity, error)
}

type PasswordCredential struct {
	UserID       string
	PasswordHash string
	AuthVersion  int64
}

type RegistrationSession struct {
	UserID    string
	ExpiresAt time.Time
}

type IdentityRepository interface {
	IsPhoneRegistered(context.Context, string) (bool, error)
	CreateFirebaseChallenge(context.Context, string, string, string, []byte, bool) error
	RegisterWithChallenge(context.Context, []byte, string, string, []domain.Role, []byte) (RegistrationSession, error)
	FindPasswordCredential(context.Context, string) (PasswordCredential, error)
	CreateSession(context.Context, string, int64, []byte) (time.Time, error)
	LookupSession(context.Context, []byte) (string, time.Time, error)
	RotateSession(context.Context, []byte, []byte) (time.Time, error)
	RevokeSession(context.Context, []byte) error
	CompletePasswordRecovery(context.Context, []byte, string) (bool, error)
}

type ProfileRepository interface {
	GetProfile(context.Context, string) (domain.Profile, error)
}

type CreateSectorInput struct {
	Code        string
	Name        string
	Description string
	RoleCodes   []string
}

type UpdateSectorInput struct {
	SectorID    string
	Name        string
	Description string
	Status      string
	RoleCodes   []string
}

type CreateUnitInput struct {
	SectorID    string
	UnitType    string
	Code        string
	Name        string
	Description string
}

type UpdateUnitInput struct {
	UnitID      string
	UnitType    string
	Name        string
	Description string
	Status      string
}

type CreateInvitationInput struct {
	Email       string
	TokenHash   []byte
	RoleCode    string
	SectorID    string
	UnitID      string
	ScopeLevel  string
	Permissions []string
	ExpiresAt   time.Time
}

type ResendInvitationResult struct {
	Email      string
	RoleCode   string
	SectorName string
	UnitName   string
}

type DirectoryFilter struct {
	Search   string
	SectorID string
	UnitID   string
	RoleCode string
	Status   string
}

type UpdateAssignmentInput struct {
	AssignmentID string
	RoleCode     string
	SectorID     string
	UnitID       string
	ScopeLevel   string
	Permissions  []string
}

type SubmitAccessRequestInput struct {
	WorkEmail     string
	SectorID      string
	UnitID        string
	RoleCode      string
	Justification string
}

type ReviewAccessRequestInput struct {
	RequestID       string
	Decision        string
	AssignedUnitID  string
	ScopeLevel      string
	Permissions     []string
	RejectionReason string
}

type InvitationEmail struct {
	To            string
	RoleCode      string
	SectorName    string
	UnitName      string
	OnboardingURL string
	ExpiresAt     time.Time
}

const (
	DeliveryChannelSMTP              = "smtp"
	DeliveryChannelFirebaseEmailLink = "firebase_email_link"
)

type EmailSender interface {
	Configured() bool
	Channel() string
	RequiresEmailVerification() bool
	SendInvitation(context.Context, InvitationEmail) error
}

type SuperAdminRepository interface {
	FindSuperAdminCredential(context.Context, string) (PasswordCredential, error)
	RecordSecurityEvent(context.Context, string, string, string, map[string]any) error
	GetOverviewStats(context.Context, string) (domain.AdminOverviewStats, error)
	ListSectors(context.Context, string) ([]domain.AdminSector, error)
	CreateSector(context.Context, string, CreateSectorInput) (string, error)
	UpdateSector(context.Context, string, UpdateSectorInput) error
	ListUnits(context.Context, string, string) ([]domain.AdminUnit, error)
	CreateUnit(context.Context, string, CreateUnitInput) (string, error)
	UpdateUnit(context.Context, string, UpdateUnitInput) error
	ListRolesAndPermissions(context.Context, string) (domain.RolesAndPermissionsCatalog, error)
	SetRolePermissions(context.Context, string, string, []string) error
	CreateInvitation(context.Context, string, CreateInvitationInput) (string, error)
	ListInvitations(context.Context, string, string) ([]domain.AdminInvitation, error)
	ResendInvitation(context.Context, string, string, []byte, time.Time) (ResendInvitationResult, error)
	RevokeInvitation(context.Context, string, string) error
	LookupInvitation(context.Context, []byte) (domain.InvitationPreview, error)
	AcceptInvitationNewUser(context.Context, []byte, string, []byte, string, string, []byte) (RegistrationSession, error)
	AcceptInvitationExistingUser(context.Context, []byte, string, string) error
	ListAdministrators(context.Context, string, DirectoryFilter) ([]domain.AdminDirectoryEntry, error)
	UpdateAssignment(context.Context, string, UpdateAssignmentInput) error
	SetAdministratorAccessStatus(context.Context, string, string, string, string) error
	SubmitAccessRequest(context.Context, string, SubmitAccessRequestInput) (string, error)
	ListActiveSectorsForRequest(context.Context) ([]domain.ActiveSectorOption, error)
	ListAccessRequests(context.Context, string, string) ([]domain.AccessRequest, error)
	ReviewAccessRequest(context.Context, string, ReviewAccessRequestInput) error
	ListAuditLogs(context.Context, string, string, int) ([]domain.AuditLogEntry, error)
}
