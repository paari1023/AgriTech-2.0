package domain

import (
	"errors"
	"net/mail"
	"regexp"
	"strings"
	"time"
)

var (
	ErrInvalidEmail            = errors.New("enter a valid work email address")
	ErrInvalidAdminInput       = errors.New("one or more administrative fields are invalid")
	ErrForbiddenOperation      = errors.New("this operation is not permitted")
	ErrResourceNotFound        = errors.New("the requested resource was not found")
	ErrResourceConflict        = errors.New("a conflicting active record already exists")
	ErrInvalidInvitation       = errors.New("this invitation is invalid, expired, or has already been used")
	ErrSuperAdminSchemaMissing = errors.New("super admin portal migration 007 has not been applied to the database")
)

var (
	sectorCodePattern = regexp.MustCompile(`^[a-z][a-z0-9_]{1,48}$`)
	unitCodePattern   = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{1,48}$`)
)

func NormalizeWorkEmail(raw string) (string, error) {
	clean := strings.ToLower(strings.TrimSpace(raw))
	if clean == "" || len(clean) > 254 || strings.ContainsAny(clean, " \t\r\n") {
		return "", ErrInvalidEmail
	}
	parsed, err := mail.ParseAddress(clean)
	if err != nil || strings.ToLower(parsed.Address) != clean {
		return "", ErrInvalidEmail
	}
	parts := strings.Split(clean, "@")
	if len(parts) != 2 || parts[0] == "" || !strings.Contains(parts[1], ".") {
		return "", ErrInvalidEmail
	}
	return clean, nil
}

func ValidateSectorCode(raw string) (string, error) {
	clean := strings.ToLower(strings.TrimSpace(raw))
	if !sectorCodePattern.MatchString(clean) {
		return "", ErrInvalidAdminInput
	}
	return clean, nil
}

func ValidateUnitCode(raw string) (string, error) {
	clean := strings.ToLower(strings.TrimSpace(raw))
	if !unitCodePattern.MatchString(clean) {
		return "", ErrInvalidAdminInput
	}
	return clean, nil
}

type AdminOverviewStats struct {
	TotalAdministrators     int64 `json:"totalAdministrators"`
	ActiveAdministrators    int64 `json:"activeAdministrators"`
	SuspendedAdministrators int64 `json:"suspendedAdministrators"`
	PendingInvitations      int64 `json:"pendingInvitations"`
	PendingAccessRequests   int64 `json:"pendingAccessRequests"`
	ActiveSectors           int64 `json:"activeSectors"`
	TotalUnits              int64 `json:"totalUnits"`
}

type AdminSector struct {
	ID          string    `json:"id"`
	Code        string    `json:"code"`
	Name        string    `json:"name"`
	Description string    `json:"description"`
	Status      string    `json:"status"`
	RoleCodes   []string  `json:"roleCodes"`
	UnitCount   int64     `json:"unitCount"`
	AdminCount  int64     `json:"adminCount"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

type AdminUnit struct {
	ID          string    `json:"id"`
	SectorID    string    `json:"sectorId"`
	SectorCode  string    `json:"sectorCode"`
	SectorName  string    `json:"sectorName"`
	UnitType    string    `json:"unitType"`
	Code        string    `json:"code"`
	Name        string    `json:"name"`
	Description string    `json:"description"`
	Status      string    `json:"status"`
	AdminCount  int64     `json:"adminCount"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

type RoleDefinition struct {
	Code        string   `json:"code"`
	Description string   `json:"description"`
	Permissions []string `json:"permissions"`
	SectorCodes []string `json:"sectorCodes"`
}

type PermissionDefinition struct {
	Code        string `json:"code"`
	Description string `json:"description"`
}

type RolesAndPermissionsCatalog struct {
	Roles       []RoleDefinition       `json:"roles"`
	Permissions []PermissionDefinition `json:"permissions"`
}

type AdminDirectoryEntry struct {
	UserID           string     `json:"userId"`
	AssignmentID     string     `json:"assignmentId,omitempty"`
	DisplayName      string     `json:"name"`
	Email            string     `json:"email"`
	Mobile           string     `json:"mobile"`
	RoleCode         string     `json:"roleCode"`
	SectorID         string     `json:"sectorId,omitempty"`
	SectorName       string     `json:"sectorName"`
	UnitID           string     `json:"unitId,omitempty"`
	UnitName         string     `json:"unitName,omitempty"`
	UnitType         string     `json:"unitType,omitempty"`
	ScopeLevel       string     `json:"scopeLevel"`
	Permissions      []string   `json:"permissions"`
	AccountStatus    string     `json:"accountStatus"`
	AssignmentStatus string     `json:"assignmentStatus"`
	OnboardingStatus string     `json:"onboardingStatus"`
	LastActivityAt   *time.Time `json:"lastActivityAt,omitempty"`
	AssignedAt       *time.Time `json:"assignedAt,omitempty"`
}

type AdminInvitation struct {
	ID            string     `json:"id"`
	Email         string     `json:"email"`
	RoleCode      string     `json:"roleCode"`
	SectorID      string     `json:"sectorId"`
	SectorName    string     `json:"sectorName"`
	UnitID        string     `json:"unitId,omitempty"`
	UnitName      string     `json:"unitName,omitempty"`
	UnitType      string     `json:"unitType,omitempty"`
	ScopeLevel    string     `json:"scopeLevel"`
	Permissions   []string   `json:"permissions"`
	Status        string     `json:"status"`
	InvitedByName string     `json:"invitedByName"`
	CreatedAt     time.Time  `json:"createdAt"`
	LastSentAt    time.Time  `json:"lastSentAt"`
	ExpiresAt     time.Time  `json:"expiresAt"`
	AcceptedAt    *time.Time `json:"acceptedAt,omitempty"`
	RevokedAt     *time.Time `json:"revokedAt,omitempty"`
}

type InvitationDispatchResult struct {
	InvitationID    string    `json:"id"`
	Email           string    `json:"email"`
	ExpiresAt       time.Time `json:"expiresAt"`
	DeliveryStatus  string    `json:"deliveryStatus"`
	DeliveryChannel string    `json:"deliveryChannel,omitempty"`
	DeliveryDetail  string    `json:"deliveryDetail,omitempty"`
	OnboardingURL   string    `json:"onboardingUrl,omitempty"`
}

type InvitationPreview struct {
	ID                        string    `json:"id"`
	Email                     string    `json:"email"`
	RoleCode                  string    `json:"roleCode"`
	SectorName                string    `json:"sectorName"`
	UnitName                  string    `json:"unitName,omitempty"`
	UnitType                  string    `json:"unitType,omitempty"`
	ScopeLevel                string    `json:"scopeLevel"`
	Permissions               []string  `json:"permissions"`
	Status                    string    `json:"status"`
	ExpiresAt                 time.Time `json:"expiresAt"`
	ExistingAccount           bool      `json:"existingAccount"`
	EmailVerificationRequired bool      `json:"emailVerificationRequired"`
	DeliveryChannel           string    `json:"deliveryChannel,omitempty"`
}

type InvitationEmailVerification struct {
	EmailProof string    `json:"emailProof"`
	Email      string    `json:"email"`
	ExpiresAt  time.Time `json:"expiresAt"`
}

type AccessRequest struct {
	ID                  string     `json:"id"`
	UserID              string     `json:"userId"`
	RequesterName       string     `json:"requesterName"`
	RequesterEmail      string     `json:"requesterEmail"`
	RequesterMobile     string     `json:"requesterMobile"`
	RequestedSectorID   string     `json:"requestedSectorId"`
	RequestedSectorName string     `json:"requestedSectorName"`
	RequestedUnitID     string     `json:"requestedUnitId,omitempty"`
	RequestedUnitName   string     `json:"requestedUnitName,omitempty"`
	RequestedRoleCode   string     `json:"requestedRoleCode"`
	Justification       string     `json:"justification"`
	Status              string     `json:"status"`
	ReviewedByName      string     `json:"reviewedByName,omitempty"`
	ReviewedAt          *time.Time `json:"reviewedAt,omitempty"`
	AssignedUnitID      string     `json:"assignedUnitId,omitempty"`
	AssignedUnitName    string     `json:"assignedUnitName,omitempty"`
	AssignedPermissions []string   `json:"assignedPermissions"`
	RejectionReason     string     `json:"rejectionReason,omitempty"`
	CreatedAt           time.Time  `json:"createdAt"`
}

type ActiveUnitOption struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	UnitType string `json:"unitType"`
}

type ActiveSectorOption struct {
	ID        string             `json:"id"`
	Code      string             `json:"code"`
	Name      string             `json:"name"`
	RoleCodes []string           `json:"roleCodes"`
	Units     []ActiveUnitOption `json:"units"`
}

type AuditLogEntry struct {
	ID              string         `json:"id"`
	ActorID         string         `json:"actorId,omitempty"`
	ActorName       string         `json:"actorName"`
	ActorEmail      string         `json:"actorEmail,omitempty"`
	ActionType      string         `json:"actionType"`
	EntityReference string         `json:"entityReference"`
	ActionTime      time.Time      `json:"actionTime"`
	OldValue        map[string]any `json:"oldValue,omitempty"`
	NewValue        map[string]any `json:"newValue,omitempty"`
}
