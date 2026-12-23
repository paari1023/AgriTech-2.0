package domain

import (
	"errors"
	"strings"
	"time"
)

var (
	ErrSubAdminSchemaMissing = errors.New("sub-admin portal migration 015 has not been applied to the database")
)

type DepartmentAdminOverview struct {
	ActiveUnits         int64 `json:"activeUnits"`
	TotalStaff          int64 `json:"totalStaff"`
	ActiveStaff         int64 `json:"activeStaff"`
	SuspendedStaff      int64 `json:"suspendedStaff"`
	PendingRequests     int64 `json:"pendingRequests"`
	ReviewedRequests30d int64 `json:"reviewedRequests30d"`
}

type DepartmentUnitSummary struct {
	ID         string `json:"id"`
	SectorID   string `json:"sectorId"`
	SectorCode string `json:"sectorCode"`
	SectorName string `json:"sectorName"`
	UnitType   string `json:"unitType"`
	Code       string `json:"code"`
	Name       string `json:"name"`
	Status     string `json:"status"`
	StaffCount int64  `json:"staffCount"`
}

type DepartmentStaffMember struct {
	AssignmentID     string    `json:"assignmentId"`
	UserID           string    `json:"userId"`
	Name             string    `json:"name"`
	Email            string    `json:"email"`
	Mobile           string    `json:"mobile"`
	RoleCode         string    `json:"roleCode"`
	SectorID         string    `json:"sectorId,omitempty"`
	SectorName       string    `json:"sectorName"`
	UnitID           string    `json:"unitId,omitempty"`
	UnitName         string    `json:"unitName,omitempty"`
	UnitType         string    `json:"unitType,omitempty"`
	ScopeLevel       string    `json:"scopeLevel"`
	Permissions      []string  `json:"permissions"`
	AccountStatus    string    `json:"accountStatus"`
	AssignmentStatus string    `json:"assignmentStatus"`
	AssignedAt       time.Time `json:"assignedAt"`
}

func NormalizeStaffStatusAction(raw string) (string, error) {
	action := strings.ToLower(strings.TrimSpace(raw))
	switch action {
	case "suspend", "restore":
		return action, nil
	default:
		return "", ErrInvalidAdminInput
	}
}

func NormalizeRequestDecision(raw string) (string, error) {
	decision := strings.ToLower(strings.TrimSpace(raw))
	switch decision {
	case "approve", "reject":
		return decision, nil
	default:
		return "", ErrInvalidAdminInput
	}
}
