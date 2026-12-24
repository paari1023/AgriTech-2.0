package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type DepartmentStaffFilter struct {
	Search   string
	UnitID   string
	RoleCode string
	Status   string
	Limit    int
	Offset   int
}

type DepartmentRequestFilter struct {
	Status string
	Search string
	Limit  int
	Offset int
}

type DepartmentReviewRequestInput struct {
	RequestID       string
	Decision        string
	AssignedUnitID  string
	Permissions     []string
	RejectionReason string
}

type DepartmentAdminRepository interface {
	ResolveActors(ctx context.Context, principalID string, userIDs []string) (map[string]sharedports.ActorSummary, error)
	GetDepartmentOverview(ctx context.Context, actorID string) (domain.DepartmentAdminOverview, error)
	ListDepartmentUnits(ctx context.Context, actorID string) ([]domain.DepartmentUnitSummary, error)
	ListDepartmentStaff(ctx context.Context, actorID string, filter DepartmentStaffFilter) ([]domain.DepartmentStaffMember, int, error)
	SetDepartmentStaffStatus(ctx context.Context, actorID, assignmentID, action, note string) error
	ListDepartmentAccessRequests(ctx context.Context, actorID string, filter DepartmentRequestFilter) ([]domain.AccessRequest, int, error)
	ReviewDepartmentAccessRequest(ctx context.Context, actorID string, input DepartmentReviewRequestInput) error
}
