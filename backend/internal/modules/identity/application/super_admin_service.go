package application

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

const (
	invitationLifetime             = 48 * time.Hour
	invitationDBTimeout            = 10 * time.Second
	invitationLabelTimeout         = 3 * time.Second
	invitationEmailDispatchTimeout = 6 * time.Second
)

type SuperAdminService struct {
	identities    ports.IdentityRepository
	profiles      ports.ProfileRepository
	superAdmin    ports.SuperAdminRepository
	emailSender   ports.EmailSender
	emailVerifier ports.FirebaseEmailLinkVerifier
	emailProofs   *emailVerificationProofStore
	appOrigin     string
	environment   string
}

func NewSuperAdminService(
	identities ports.IdentityRepository,
	profiles ports.ProfileRepository,
	superAdmin ports.SuperAdminRepository,
	emailSender ports.EmailSender,
	appOrigin string,
	environment string,
) *SuperAdminService {
	return &SuperAdminService{
		identities:  identities,
		profiles:    profiles,
		superAdmin:  superAdmin,
		emailSender: emailSender,
		emailProofs: newEmailVerificationProofStore(),
		appOrigin:   strings.TrimRight(strings.TrimSpace(appOrigin), "/"),
		environment: strings.TrimSpace(environment),
	}
}

func (s *SuperAdminService) SetEmailLinkVerifier(verifier ports.FirebaseEmailLinkVerifier) {
	s.emailVerifier = verifier
}

func (s *SuperAdminService) ActiveDeliveryChannel() string {
	if s.emailSender == nil {
		return ""
	}
	return s.emailSender.Channel()
}

func (s *SuperAdminService) RequiresEmailVerification() bool {
	return s.emailSender != nil && s.emailSender.Configured() && s.emailSender.RequiresEmailVerification()
}

// LoginSuperAdmin authenticates exclusively users who hold the active super_admin role.
// Ordinary staff and public stakeholders are denied even with valid passwords.
func (s *SuperAdminService) LoginSuperAdmin(ctx context.Context, identifier, password string) (Session, domain.Profile, error) {
	cleanID := strings.TrimSpace(identifier)
	if cleanID == "" || password == "" || len(password) > 128 {
		return Session{}, domain.Profile{}, ErrInvalidCredentials
	}
	credential, err := s.superAdmin.FindSuperAdminCredential(ctx, cleanID)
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
		return Session{}, domain.Profile{}, fmt.Errorf("create super admin session: %w", err)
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
	if !profile.CanAccessBusiness() || !profile.HasRole(domain.RoleSuperAdmin) {
		_ = s.identities.RevokeSession(ctx, digest[:])
		return Session{}, domain.Profile{}, domain.ErrForbiddenOperation
	}
	_ = s.superAdmin.RecordSecurityEvent(ctx, profile.ID, "super_admin.login", "user:"+profile.ID, map[string]any{
		"portal": "super_admin",
	})
	return Session{Token: token, ExpiresAt: expiresAt}, profile, nil
}

func (s *SuperAdminService) RecordSecurityEvent(ctx context.Context, actorID, actionType, entityRef string, details map[string]any) {
	if actorID == "" {
		return
	}
	_ = s.superAdmin.RecordSecurityEvent(ctx, actorID, actionType, entityRef, details)
}

func (s *SuperAdminService) GetOverview(ctx context.Context, actorID string) (domain.AdminOverviewStats, []domain.AuditLogEntry, error) {
	stats, err := s.superAdmin.GetOverviewStats(ctx, actorID)
	if err != nil {
		return domain.AdminOverviewStats{}, nil, err
	}
	recentLogs, err := s.superAdmin.ListAuditLogs(ctx, actorID, "", 8)
	if err != nil {
		return stats, []domain.AuditLogEntry{}, nil
	}
	return stats, recentLogs, nil
}

func (s *SuperAdminService) ListSectors(ctx context.Context, actorID string) ([]domain.AdminSector, error) {
	return s.superAdmin.ListSectors(ctx, actorID)
}

func (s *SuperAdminService) CreateSector(ctx context.Context, actorID string, input ports.CreateSectorInput) (string, error) {
	code, err := domain.ValidateSectorCode(input.Code)
	if err != nil {
		return "", err
	}
	name := strings.TrimSpace(input.Name)
	if len([]rune(name)) < 2 || len([]rune(name)) > 100 {
		return "", domain.ErrInvalidAdminInput
	}
	roles, err := sanitizeAssignableRoles(input.RoleCodes)
	if err != nil {
		return "", err
	}
	return s.superAdmin.CreateSector(ctx, actorID, ports.CreateSectorInput{
		Code:        code,
		Name:        name,
		Description: strings.TrimSpace(input.Description),
		RoleCodes:   roles,
	})
}

func (s *SuperAdminService) UpdateSector(ctx context.Context, actorID string, input ports.UpdateSectorInput) error {
	name := strings.TrimSpace(input.Name)
	status := strings.TrimSpace(input.Status)
	if strings.TrimSpace(input.SectorID) == "" || len([]rune(name)) < 2 || len([]rune(name)) > 100 ||
		(status != "active" && status != "inactive") {
		return domain.ErrInvalidAdminInput
	}
	roles, err := sanitizeAssignableRoles(input.RoleCodes)
	if err != nil {
		return err
	}
	return s.superAdmin.UpdateSector(ctx, actorID, ports.UpdateSectorInput{
		SectorID:    strings.TrimSpace(input.SectorID),
		Name:        name,
		Description: strings.TrimSpace(input.Description),
		Status:      status,
		RoleCodes:   roles,
	})
}

func (s *SuperAdminService) ListUnits(ctx context.Context, actorID, sectorID string) ([]domain.AdminUnit, error) {
	return s.superAdmin.ListUnits(ctx, actorID, strings.TrimSpace(sectorID))
}

func (s *SuperAdminService) CreateUnit(ctx context.Context, actorID string, input ports.CreateUnitInput) (string, error) {
	code, err := domain.ValidateUnitCode(input.Code)
	if err != nil {
		return "", err
	}
	name := strings.TrimSpace(input.Name)
	unitType := strings.TrimSpace(input.UnitType)
	if strings.TrimSpace(input.SectorID) == "" || len([]rune(name)) < 2 || len([]rune(name)) > 120 ||
		len([]rune(unitType)) < 2 || len([]rune(unitType)) > 80 {
		return "", domain.ErrInvalidAdminInput
	}
	return s.superAdmin.CreateUnit(ctx, actorID, ports.CreateUnitInput{
		SectorID:    strings.TrimSpace(input.SectorID),
		UnitType:    unitType,
		Code:        code,
		Name:        name,
		Description: strings.TrimSpace(input.Description),
	})
}

func (s *SuperAdminService) UpdateUnit(ctx context.Context, actorID string, input ports.UpdateUnitInput) error {
	name := strings.TrimSpace(input.Name)
	unitType := strings.TrimSpace(input.UnitType)
	status := strings.TrimSpace(input.Status)
	if strings.TrimSpace(input.UnitID) == "" || len([]rune(name)) < 2 || len([]rune(name)) > 120 ||
		len([]rune(unitType)) < 2 || len([]rune(unitType)) > 80 ||
		(status != "active" && status != "inactive") {
		return domain.ErrInvalidAdminInput
	}
	return s.superAdmin.UpdateUnit(ctx, actorID, ports.UpdateUnitInput{
		UnitID:      strings.TrimSpace(input.UnitID),
		UnitType:    unitType,
		Name:        name,
		Description: strings.TrimSpace(input.Description),
		Status:      status,
	})
}

func (s *SuperAdminService) ListRolesAndPermissions(ctx context.Context, actorID string) (domain.RolesAndPermissionsCatalog, error) {
	return s.superAdmin.ListRolesAndPermissions(ctx, actorID)
}

func (s *SuperAdminService) SetRolePermissions(ctx context.Context, actorID, roleCode string, permissions []string) error {
	roleCode = strings.TrimSpace(roleCode)
	if !domain.IsAssignableAdminRole(roleCode) {
		return domain.ErrForbiddenOperation
	}
	cleaned, err := sanitizeAssignablePermissions(permissions)
	if err != nil {
		return err
	}
	return s.superAdmin.SetRolePermissions(ctx, actorID, roleCode, cleaned)
}

type InviteAdminRequest struct {
	Email       string
	RoleCode    string
	SectorID    string
	UnitID      string
	ScopeLevel  string
	Permissions []string
}

func (s *SuperAdminService) CreateInvitation(ctx context.Context, actorID string, req InviteAdminRequest) (domain.InvitationDispatchResult, error) {
	email, err := domain.NormalizeWorkEmail(req.Email)
	if err != nil {
		return domain.InvitationDispatchResult{}, err
	}
	roleCode := strings.TrimSpace(req.RoleCode)
	if !domain.IsAssignableAdminRole(roleCode) {
		return domain.InvitationDispatchResult{}, domain.ErrInvalidAdminInput
	}
	scopeLevel := strings.TrimSpace(req.ScopeLevel)
	unitID := strings.TrimSpace(req.UnitID)
	if scopeLevel == "" {
		if unitID != "" {
			scopeLevel = "unit"
		} else {
			scopeLevel = "sector"
		}
	}
	if (scopeLevel != "sector" && scopeLevel != "unit") ||
		(scopeLevel == "unit" && unitID == "") ||
		(scopeLevel == "sector" && unitID != "") ||
		strings.TrimSpace(req.SectorID) == "" {
		return domain.InvitationDispatchResult{}, domain.ErrInvalidAdminInput
	}
	permissions, err := sanitizeAssignablePermissions(req.Permissions)
	if err != nil {
		return domain.InvitationDispatchResult{}, err
	}

	rawToken, tokenHash, err := newOpaqueToken()
	if err != nil {
		return domain.InvitationDispatchResult{}, fmt.Errorf("generate invitation token: %w", err)
	}
	expiresAt := time.Now().UTC().Add(invitationLifetime)
	dbCtx, cancelDB := context.WithTimeout(ctx, invitationDBTimeout)
	invitationID, err := s.superAdmin.CreateInvitation(dbCtx, actorID, ports.CreateInvitationInput{
		Email:       email,
		TokenHash:   tokenHash[:],
		RoleCode:    roleCode,
		SectorID:    strings.TrimSpace(req.SectorID),
		UnitID:      unitID,
		ScopeLevel:  scopeLevel,
		Permissions: permissions,
		ExpiresAt:   expiresAt,
	})
	cancelDB()
	if err != nil {
		return domain.InvitationDispatchResult{}, err
	}

	sectorName, unitName := "AgriTech Sector", ""
	if s.needsInvitationEmailLabels() {
		labelCtx, cancelLabels := context.WithTimeout(ctx, invitationLabelTimeout)
		sectorName, unitName = s.resolveInvitationLabels(labelCtx, actorID, req.SectorID, unitID)
		cancelLabels()
	}
	return s.dispatchInvitationEmail(ctx, invitationID, email, roleCode, sectorName, unitName, rawToken, expiresAt), nil
}

func (s *SuperAdminService) needsInvitationEmailLabels() bool {
	return s.emailSender != nil && s.emailSender.Configured() && s.emailSender.Channel() == ports.DeliveryChannelSMTP
}

func (s *SuperAdminService) ListInvitations(ctx context.Context, actorID, status string) ([]domain.AdminInvitation, error) {
	return s.superAdmin.ListInvitations(ctx, actorID, strings.TrimSpace(status))
}

func (s *SuperAdminService) ResendInvitation(ctx context.Context, actorID, invitationID string) (domain.InvitationDispatchResult, error) {
	if strings.TrimSpace(invitationID) == "" {
		return domain.InvitationDispatchResult{}, domain.ErrInvalidAdminInput
	}
	rawToken, tokenHash, err := newOpaqueToken()
	if err != nil {
		return domain.InvitationDispatchResult{}, fmt.Errorf("rotate invitation token: %w", err)
	}
	expiresAt := time.Now().UTC().Add(invitationLifetime)
	dbCtx, cancelDB := context.WithTimeout(ctx, invitationDBTimeout)
	resent, err := s.superAdmin.ResendInvitation(dbCtx, actorID, strings.TrimSpace(invitationID), tokenHash[:], expiresAt)
	cancelDB()
	if err != nil {
		return domain.InvitationDispatchResult{}, err
	}
	return s.dispatchInvitationEmail(ctx, invitationID, resent.Email, resent.RoleCode, resent.SectorName, resent.UnitName, rawToken, expiresAt), nil
}

func (s *SuperAdminService) RevokeInvitation(ctx context.Context, actorID, invitationID string) error {
	if strings.TrimSpace(invitationID) == "" {
		return domain.ErrInvalidAdminInput
	}
	return s.superAdmin.RevokeInvitation(ctx, actorID, strings.TrimSpace(invitationID))
}

func (s *SuperAdminService) LookupInvitation(ctx context.Context, rawToken string) (domain.InvitationPreview, error) {
	digest, err := tokenDigest(strings.TrimSpace(rawToken))
	if err != nil {
		return domain.InvitationPreview{}, domain.ErrInvalidInvitation
	}
	preview, err := s.superAdmin.LookupInvitation(ctx, digest[:])
	if err != nil {
		return domain.InvitationPreview{}, err
	}
	preview.EmailVerificationRequired = s.RequiresEmailVerification()
	preview.DeliveryChannel = s.ActiveDeliveryChannel()
	return preview, nil
}

// VerifyInvitationEmail validates a fresh Firebase Email Link ID token against
// the pending invitation stored in PostgreSQL and returns a short-lived,
// single-use proof bound to the invitation token hash and verified email.
func (s *SuperAdminService) VerifyInvitationEmail(
	ctx context.Context,
	rawToken, firebaseIDToken string,
) (domain.InvitationEmailVerification, error) {
	if s.emailVerifier == nil {
		return domain.InvitationEmailVerification{}, ports.ErrProviderUnavailable
	}
	invHash, err := tokenDigest(strings.TrimSpace(rawToken))
	if err != nil {
		return domain.InvitationEmailVerification{}, domain.ErrInvalidInvitation
	}
	identity, err := s.emailVerifier.VerifyEmailLinkIDToken(ctx, strings.TrimSpace(firebaseIDToken))
	if err != nil {
		return domain.InvitationEmailVerification{}, err
	}
	preview, err := s.superAdmin.LookupInvitation(ctx, invHash[:])
	if err != nil {
		return domain.InvitationEmailVerification{}, err
	}
	if preview.Status != "pending" || !preview.ExpiresAt.After(time.Now()) {
		return domain.InvitationEmailVerification{}, domain.ErrInvalidInvitation
	}
	if !strings.EqualFold(strings.TrimSpace(preview.Email), identity.Email) {
		return domain.InvitationEmailVerification{}, domain.ErrForbiddenOperation
	}
	rawProof, expiresAt, err := s.emailProofs.issue(invHash, identity.Email, identity.UID, true)
	if err != nil {
		return domain.InvitationEmailVerification{}, fmt.Errorf("issue email verification proof: %w", err)
	}
	return domain.InvitationEmailVerification{
		EmailProof: rawProof,
		Email:      identity.Email,
		ExpiresAt:  expiresAt,
	}, nil
}

// BeginInvitationOnboarding validates an invitation token and confirmed work
// email when SMTP / non-Firebase-email-link delivery is active, returning a
// short-lived server-bound proof so the browser can continue on /register or
// /login without keeping raw invitation tokens in URLs or client storage.
// When Firebase Email Link verification is required, this method always refuses.
func (s *SuperAdminService) BeginInvitationOnboarding(
	ctx context.Context,
	rawToken, workEmail string,
) (domain.InvitationEmailVerification, domain.InvitationPreview, error) {
	if s.RequiresEmailVerification() {
		return domain.InvitationEmailVerification{}, domain.InvitationPreview{}, ports.ErrEmailVerificationRequired
	}
	invHash, err := tokenDigest(strings.TrimSpace(rawToken))
	if err != nil {
		return domain.InvitationEmailVerification{}, domain.InvitationPreview{}, domain.ErrInvalidInvitation
	}
	email, err := domain.NormalizeWorkEmail(workEmail)
	if err != nil {
		return domain.InvitationEmailVerification{}, domain.InvitationPreview{}, err
	}
	preview, err := s.superAdmin.LookupInvitation(ctx, invHash[:])
	if err != nil {
		return domain.InvitationEmailVerification{}, domain.InvitationPreview{}, err
	}
	if preview.Status != "pending" || !preview.ExpiresAt.After(time.Now()) {
		return domain.InvitationEmailVerification{}, domain.InvitationPreview{}, domain.ErrInvalidInvitation
	}
	if !strings.EqualFold(strings.TrimSpace(preview.Email), email) {
		return domain.InvitationEmailVerification{}, domain.InvitationPreview{}, domain.ErrForbiddenOperation
	}
	rawProof, expiresAt, err := s.emailProofs.issue(invHash, email, "", false)
	if err != nil {
		return domain.InvitationEmailVerification{}, domain.InvitationPreview{}, fmt.Errorf("issue onboarding proof: %w", err)
	}
	preview.EmailVerificationRequired = s.RequiresEmailVerification()
	preview.DeliveryChannel = s.ActiveDeliveryChannel()
	return domain.InvitationEmailVerification{
		EmailProof: rawProof,
		Email:      email,
		ExpiresAt:  expiresAt,
	}, preview, nil
}

// GetVerifiedInvitationContext re-validates a short-lived onboarding proof
// against live PostgreSQL invitation state so /register and /login display only
// backend-authoritative, unexpired, unrevoked invitation metadata.
func (s *SuperAdminService) GetVerifiedInvitationContext(
	ctx context.Context,
	rawProof string,
) (domain.InvitationPreview, error) {
	entry, digest, err := s.emailProofs.lookup(strings.TrimSpace(rawProof))
	if err != nil {
		return domain.InvitationPreview{}, err
	}
	if s.RequiresEmailVerification() && !entry.verifiedByEmailLink {
		s.emailProofs.consume(digest)
		return domain.InvitationPreview{}, ports.ErrEmailVerificationRequired
	}
	preview, err := s.superAdmin.LookupInvitation(ctx, entry.invitationTokenHash[:])
	if err != nil {
		s.emailProofs.consume(digest)
		return domain.InvitationPreview{}, err
	}
	if preview.Status != "pending" || !preview.ExpiresAt.After(time.Now()) ||
		!strings.EqualFold(strings.TrimSpace(preview.Email), entry.email) {
		s.emailProofs.consume(digest)
		return domain.InvitationPreview{}, domain.ErrInvalidInvitation
	}
	preview.EmailVerificationRequired = s.RequiresEmailVerification()
	preview.DeliveryChannel = s.ActiveDeliveryChannel()
	return preview, nil
}

func (s *SuperAdminService) AcceptInvitationNewUser(
	ctx context.Context,
	rawToken, workEmail, emailProof, phoneChallenge, displayName, password, confirmPassword string,
) (domain.Profile, error) {
	invHash, email, proofDigest, hasProof, err := s.resolveInvitationAcceptance(rawToken, workEmail, emailProof)
	if err != nil {
		return domain.Profile{}, err
	}
	cleanName := strings.TrimSpace(displayName)
	if len([]rune(cleanName)) < 2 || len([]rune(cleanName)) > 100 {
		return domain.Profile{}, ErrInvalidName
	}
	if err := validatePassword(password, confirmPassword); err != nil {
		return domain.Profile{}, err
	}
	challengeHash, err := tokenDigest(strings.TrimSpace(phoneChallenge))
	if err != nil {
		return domain.Profile{}, ErrInvalidChallenge
	}
	passwordHash, err := hashPassword(password)
	if err != nil {
		return domain.Profile{}, fmt.Errorf("hash onboarding password: %w", err)
	}
	_, sessionHash, err := newOpaqueToken()
	if err != nil {
		return domain.Profile{}, fmt.Errorf("create onboarding session placeholder: %w", err)
	}
	dbCtx, cancelDB := context.WithTimeout(ctx, invitationDBTimeout)
	created, err := s.superAdmin.AcceptInvitationNewUser(dbCtx, invHash[:], email, challengeHash[:], passwordHash, cleanName, sessionHash[:])
	cancelDB()
	if err != nil {
		if errors.Is(err, domain.ErrInvalidInvitation) {
			s.emailProofs.invalidateForInvitation(invHash)
		}
		return domain.Profile{}, err
	}
	// Revoke the temporary session row created by the database function so new
	// invited users explicitly sign in through the normal AgriTech login flow.
	revokeCtx, cancelRevoke := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
	_ = s.identities.RevokeSession(revokeCtx, sessionHash[:])
	cancelRevoke()
	if hasProof {
		s.emailProofs.consume(proofDigest)
		s.emailProofs.invalidateForInvitation(invHash)
	}
	profile, err := s.profiles.GetProfile(ctx, created.UserID)
	if err != nil {
		return domain.Profile{}, err
	}
	return profile, nil
}

func (s *SuperAdminService) AcceptInvitationExistingUser(
	ctx context.Context,
	rawToken, workEmail, emailProof, userID string,
) (domain.Profile, error) {
	invHash, email, proofDigest, hasProof, err := s.resolveInvitationAcceptance(rawToken, workEmail, emailProof)
	if err != nil {
		return domain.Profile{}, err
	}
	if strings.TrimSpace(userID) == "" {
		return domain.Profile{}, domain.ErrForbiddenOperation
	}
	if err := s.superAdmin.AcceptInvitationExistingUser(ctx, invHash[:], email, userID); err != nil {
		if errors.Is(err, domain.ErrInvalidInvitation) {
			s.emailProofs.invalidateForInvitation(invHash)
		}
		return domain.Profile{}, err
	}
	if hasProof {
		s.emailProofs.consume(proofDigest)
		s.emailProofs.invalidateForInvitation(invHash)
	}
	return s.profiles.GetProfile(ctx, userID)
}

func (s *SuperAdminService) resolveInvitationAcceptance(
	rawToken, workEmail, emailProof string,
) ([32]byte, string, [32]byte, bool, error) {
	trimmedToken := strings.TrimSpace(rawToken)
	trimmedProof := strings.TrimSpace(emailProof)

	// Cookie-backed onboarding path: raw invitation token was scrubbed from the
	// browser URL after verification, so resolve the bound token hash and email
	// directly from the server-side proof store.
	if trimmedToken == "" && trimmedProof != "" {
		entry, proofDigest, err := s.emailProofs.lookup(trimmedProof)
		if err != nil {
			return [32]byte{}, "", [32]byte{}, false, err
		}
		if s.RequiresEmailVerification() && !entry.verifiedByEmailLink {
			return [32]byte{}, "", [32]byte{}, false, ports.ErrEmailVerificationRequired
		}
		if strings.TrimSpace(workEmail) != "" {
			normalized, err := domain.NormalizeWorkEmail(workEmail)
			if err != nil {
				return [32]byte{}, "", [32]byte{}, false, err
			}
			if !strings.EqualFold(normalized, entry.email) {
				return [32]byte{}, "", [32]byte{}, false, domain.ErrForbiddenOperation
			}
		}
		return entry.invitationTokenHash, entry.email, proofDigest, true, nil
	}

	invHash, err := tokenDigest(trimmedToken)
	if err != nil {
		return [32]byte{}, "", [32]byte{}, false, domain.ErrInvalidInvitation
	}
	email, proofDigest, hasProof, err := s.resolveAcceptanceEmail(invHash, workEmail, trimmedProof)
	if err != nil {
		return [32]byte{}, "", [32]byte{}, false, err
	}
	return invHash, email, proofDigest, hasProof, nil
}

func (s *SuperAdminService) resolveAcceptanceEmail(
	invHash [32]byte,
	workEmail, emailProof string,
) (string, [32]byte, bool, error) {
	trimmedProof := strings.TrimSpace(emailProof)
	if s.RequiresEmailVerification() {
		if trimmedProof == "" {
			return "", [32]byte{}, false, ports.ErrEmailVerificationRequired
		}
		entry, proofDigest, err := s.emailProofs.validate(trimmedProof, invHash)
		if err != nil {
			return "", [32]byte{}, false, err
		}
		if !entry.verifiedByEmailLink {
			return "", [32]byte{}, false, ports.ErrEmailVerificationRequired
		}
		if strings.TrimSpace(workEmail) != "" {
			normalized, err := domain.NormalizeWorkEmail(workEmail)
			if err != nil {
				return "", [32]byte{}, false, err
			}
			if !strings.EqualFold(normalized, entry.email) {
				return "", [32]byte{}, false, domain.ErrForbiddenOperation
			}
		}
		return entry.email, proofDigest, true, nil
	}

	// Defense in depth: if a proof is supplied in non-Firebase mode, still enforce it.
	if trimmedProof != "" {
		entry, proofDigest, err := s.emailProofs.validate(trimmedProof, invHash)
		if err != nil {
			return "", [32]byte{}, false, err
		}
		if strings.TrimSpace(workEmail) != "" {
			normalized, err := domain.NormalizeWorkEmail(workEmail)
			if err != nil {
				return "", [32]byte{}, false, err
			}
			if !strings.EqualFold(normalized, entry.email) {
				return "", [32]byte{}, false, domain.ErrForbiddenOperation
			}
		}
		return entry.email, proofDigest, true, nil
	}

	email, err := domain.NormalizeWorkEmail(workEmail)
	if err != nil {
		return "", [32]byte{}, false, err
	}
	return email, [32]byte{}, false, nil
}

func (s *SuperAdminService) ListAdministrators(ctx context.Context, actorID string, filter ports.DirectoryFilter) ([]domain.AdminDirectoryEntry, error) {
	return s.superAdmin.ListAdministrators(ctx, actorID, filter)
}

func (s *SuperAdminService) UpdateAssignment(ctx context.Context, actorID string, input ports.UpdateAssignmentInput) error {
	roleCode := strings.TrimSpace(input.RoleCode)
	if !domain.IsAssignableAdminRole(roleCode) {
		return domain.ErrForbiddenOperation
	}
	scopeLevel := strings.TrimSpace(input.ScopeLevel)
	unitID := strings.TrimSpace(input.UnitID)
	if scopeLevel == "" {
		if unitID != "" {
			scopeLevel = "unit"
		} else {
			scopeLevel = "sector"
		}
	}
	if (scopeLevel != "sector" && scopeLevel != "unit") ||
		(scopeLevel == "unit" && unitID == "") ||
		(scopeLevel == "sector" && unitID != "") ||
		strings.TrimSpace(input.AssignmentID) == "" ||
		strings.TrimSpace(input.SectorID) == "" {
		return domain.ErrInvalidAdminInput
	}
	perms, err := sanitizeAssignablePermissions(input.Permissions)
	if err != nil {
		return err
	}
	return s.superAdmin.UpdateAssignment(ctx, actorID, ports.UpdateAssignmentInput{
		AssignmentID: strings.TrimSpace(input.AssignmentID),
		RoleCode:     roleCode,
		SectorID:     strings.TrimSpace(input.SectorID),
		UnitID:       unitID,
		ScopeLevel:   scopeLevel,
		Permissions:  perms,
	})
}

func (s *SuperAdminService) SetAdministratorAccessStatus(ctx context.Context, actorID, targetUserID, assignmentID, action string) error {
	action = strings.TrimSpace(action)
	targetUserID = strings.TrimSpace(targetUserID)
	if targetUserID == "" || (action != "suspend" && action != "restore" && action != "revoke") {
		return domain.ErrInvalidAdminInput
	}
	if targetUserID == actorID {
		return domain.ErrForbiddenOperation
	}
	return s.superAdmin.SetAdministratorAccessStatus(ctx, actorID, targetUserID, strings.TrimSpace(assignmentID), action)
}

func (s *SuperAdminService) SubmitAccessRequest(ctx context.Context, userID string, input ports.SubmitAccessRequestInput) (string, error) {
	email, err := domain.NormalizeWorkEmail(input.WorkEmail)
	if err != nil {
		return "", err
	}
	roleCode := strings.TrimSpace(input.RoleCode)
	if !domain.IsAssignableAdminRole(roleCode) || strings.TrimSpace(input.SectorID) == "" {
		return "", domain.ErrInvalidAdminInput
	}
	return s.superAdmin.SubmitAccessRequest(ctx, userID, ports.SubmitAccessRequestInput{
		WorkEmail:     email,
		SectorID:      strings.TrimSpace(input.SectorID),
		UnitID:        strings.TrimSpace(input.UnitID),
		RoleCode:      roleCode,
		Justification: strings.TrimSpace(input.Justification),
	})
}

func (s *SuperAdminService) ListActiveSectorsForRequest(ctx context.Context) ([]domain.ActiveSectorOption, error) {
	return s.superAdmin.ListActiveSectorsForRequest(ctx)
}

func (s *SuperAdminService) ListAccessRequests(ctx context.Context, actorID, status string) ([]domain.AccessRequest, error) {
	return s.superAdmin.ListAccessRequests(ctx, actorID, strings.TrimSpace(status))
}

func (s *SuperAdminService) ReviewAccessRequest(ctx context.Context, actorID string, input ports.ReviewAccessRequestInput) error {
	decision := strings.TrimSpace(input.Decision)
	if strings.TrimSpace(input.RequestID) == "" || (decision != "approve" && decision != "reject") {
		return domain.ErrInvalidAdminInput
	}
	var perms []string
	if decision == "approve" {
		var err error
		perms, err = sanitizeAssignablePermissions(input.Permissions)
		if err != nil {
			return err
		}
	}
	return s.superAdmin.ReviewAccessRequest(ctx, actorID, ports.ReviewAccessRequestInput{
		RequestID:       strings.TrimSpace(input.RequestID),
		Decision:        decision,
		AssignedUnitID:  strings.TrimSpace(input.AssignedUnitID),
		ScopeLevel:      strings.TrimSpace(input.ScopeLevel),
		Permissions:     perms,
		RejectionReason: strings.TrimSpace(input.RejectionReason),
	})
}

func (s *SuperAdminService) ListAuditLogs(ctx context.Context, actorID, actionType string, limit int) ([]domain.AuditLogEntry, error) {
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	return s.superAdmin.ListAuditLogs(ctx, actorID, strings.TrimSpace(actionType), limit)
}

func (s *SuperAdminService) dispatchInvitationEmail(
	ctx context.Context,
	invitationID, email, roleCode, sectorName, unitName, rawToken string,
	expiresAt time.Time,
) domain.InvitationDispatchResult {
	onboardingURL := fmt.Sprintf("%s/invite/accept?token=%s", s.appOrigin, url.QueryEscape(rawToken))
	channel := s.ActiveDeliveryChannel()
	result := domain.InvitationDispatchResult{
		InvitationID:    invitationID,
		Email:           email,
		ExpiresAt:       expiresAt,
		DeliveryChannel: channel,
	}
	if s.emailSender != nil && s.emailSender.Configured() {
		// Bound email delivery strictly so a slow external mail server never
		// blocks the HTTP 201 response past WriteTimeout or Next.js proxy limits.
		// The invitation is already persisted in PostgreSQL, so failures return
		// deliveryStatus="delivery_failed" and allow safe Resend without duplicates.
		mailCtx, cancelMail := context.WithTimeout(context.WithoutCancel(ctx), invitationEmailDispatchTimeout)
		sendErr := s.emailSender.SendInvitation(mailCtx, ports.InvitationEmail{
			To:            email,
			RoleCode:      roleCode,
			SectorName:    sectorName,
			UnitName:      unitName,
			OnboardingURL: onboardingURL,
			ExpiresAt:     expiresAt,
		})
		cancelMail()
		if sendErr != nil {
			if errors.Is(sendErr, ports.ErrEmailQuotaExceeded) {
				result.DeliveryStatus = "quota_exceeded"
				result.DeliveryDetail = "Firebase Email Link daily quota was reached (Spark plan allows 5 sign-in emails/day). Retry after the quota resets, configure SMTP fallback, or upgrade Firebase to Blaze, then click Resend."
			} else if errors.Is(sendErr, context.DeadlineExceeded) {
				result.DeliveryStatus = "delivery_failed"
				result.DeliveryDetail = "Invitation was saved, but email delivery timed out. Use Resend from the invitation list to retry delivery without creating a duplicate."
			} else {
				result.DeliveryStatus = "delivery_failed"
				if channel == ports.DeliveryChannelFirebaseEmailLink {
					result.DeliveryDetail = "Invitation was saved, but Firebase Email Link dispatch failed. Confirm Email Link sign-in is enabled and APP_ORIGIN is in Firebase Authorized Domains, then click Resend."
				} else {
					result.DeliveryDetail = "Invitation was saved, but SMTP delivery failed. Verify SMTP settings and click Resend."
				}
			}
		} else {
			result.DeliveryStatus = "sent"
		}
	} else {
		if channel == ports.DeliveryChannelFirebaseEmailLink {
			result.DeliveryStatus = "firebase_not_configured"
			result.DeliveryDetail = "Firebase Email Link mode is selected, but FIREBASE_WEB_API_KEY is not configured in the backend environment."
		} else {
			result.DeliveryStatus = "smtp_not_configured"
			result.DeliveryDetail = "Configure FIREBASE_WEB_API_KEY (for Firebase Email Link) or SMTP_* variables in .env for automatic invitation email delivery."
		}
		// Only surface a one-time copyable link in non-production when no email provider is active.
		if s.environment != "production" {
			result.OnboardingURL = onboardingURL
		}
	}
	return result
}

func (s *SuperAdminService) resolveInvitationLabels(ctx context.Context, actorID, sectorID, unitID string) (string, string) {
	sectorName := "AgriTech Sector"
	unitName := ""
	if sectors, err := s.superAdmin.ListSectors(ctx, actorID); err == nil {
		for _, sec := range sectors {
			if sec.ID == sectorID {
				sectorName = sec.Name
				break
			}
		}
	}
	if unitID != "" {
		if units, err := s.superAdmin.ListUnits(ctx, actorID, sectorID); err == nil {
			for _, u := range units {
				if u.ID == unitID {
					unitName = u.Name
					break
				}
			}
		}
	}
	return sectorName, unitName
}

func sanitizeAssignableRoles(raw []string) ([]string, error) {
	if len(raw) == 0 {
		return []string{}, nil
	}
	seen := make(map[string]struct{}, len(raw))
	out := make([]string, 0, len(raw))
	for _, value := range raw {
		code := strings.TrimSpace(value)
		if !domain.IsAssignableAdminRole(code) {
			return nil, domain.ErrInvalidAdminInput
		}
		if _, ok := seen[code]; !ok {
			seen[code] = struct{}{}
			out = append(out, code)
		}
	}
	return out, nil
}

func sanitizeAssignablePermissions(raw []string) ([]string, error) {
	if len(raw) == 0 {
		return []string{}, nil
	}
	seen := make(map[string]struct{}, len(raw))
	out := make([]string, 0, len(raw))
	for _, value := range raw {
		perm := strings.TrimSpace(value)
		if perm == "" {
			continue
		}
		if strings.HasPrefix(perm, "admin.") {
			return nil, domain.ErrForbiddenOperation
		}
		if _, ok := seen[perm]; !ok {
			seen[perm] = struct{}{}
			out = append(out, perm)
		}
	}
	return out, nil
}
