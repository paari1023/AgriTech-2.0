package application

import (
	"context"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type DepartmentAdminService struct {
	repository ports.DepartmentAdminRepository
}

func NewDepartmentAdminService(repository ports.DepartmentAdminRepository) *DepartmentAdminService {
	return &DepartmentAdminService{repository: repository}
}

func (s *DepartmentAdminService) ResolveActors(
	ctx context.Context,
	principalID string,
	userIDs []string,
) (map[string]sharedports.ActorSummary, error) {
	cleanActor := strings.TrimSpace(principalID)
	if cleanActor == "" {
		return map[string]sharedports.ActorSummary{}, nil
	}
	unique := make([]string, 0, len(userIDs))
	seen := make(map[string]struct{}, len(userIDs))
	for _, raw := range userIDs {
		id := strings.TrimSpace(raw)
		if id == "" {
			continue
		}
		if _, ok := seen[id]; ok {
			continue
		}
		seen[id] = struct{}{}
		unique = append(unique, id)
	}
	if len(unique) == 0 {
		return map[string]sharedports.ActorSummary{}, nil
	}
	return s.repository.ResolveActors(ctx, cleanActor, unique)
}

func (s *DepartmentAdminService) GetOverview(
	ctx context.Context,
	actorID string,
) (domain.DepartmentAdminOverview, error) {
	if strings.TrimSpace(actorID) == "" {
		return domain.DepartmentAdminOverview{}, domain.ErrForbiddenOperation
	}
	return s.repository.GetDepartmentOverview(ctx, actorID)
}

func (s *DepartmentAdminService) ListUnits(
	ctx context.Context,
	actorID string,
) ([]domain.DepartmentUnitSummary, error) {
	if strings.TrimSpace(actorID) == "" {
		return nil, domain.ErrForbiddenOperation
	}
	return s.repository.ListDepartmentUnits(ctx, actorID)
}

func (s *DepartmentAdminService) ListStaff(
	ctx context.Context,
	actorID string,
	filter ports.DepartmentStaffFilter,
) ([]domain.DepartmentStaffMember, int, error) {
	if strings.TrimSpace(actorID) == "" {
		return nil, 0, domain.ErrForbiddenOperation
	}
	filter.Search = strings.TrimSpace(filter.Search)
	filter.UnitID = strings.TrimSpace(filter.UnitID)
	filter.RoleCode = strings.TrimSpace(filter.RoleCode)
	filter.Status = strings.ToLower(strings.TrimSpace(filter.Status))
	if filter.Status != "" && filter.Status != "active" && filter.Status != "suspended" {
		return nil, 0, domain.ErrInvalidAdminInput
	}
	if filter.RoleCode != "" && !domain.IsAssignableAdminRole(filter.RoleCode) {
		return nil, 0, domain.ErrInvalidAdminInput
	}
	return s.repository.ListDepartmentStaff(ctx, actorID, filter)
}

func (s *DepartmentAdminService) SetStaffStatus(
	ctx context.Context,
	actorID string,
	assignmentID string,
	action string,
	note string,
) error {
	if strings.TrimSpace(actorID) == "" {
		return domain.ErrForbiddenOperation
	}
	cleanAssignmentID := strings.TrimSpace(assignmentID)
	if cleanAssignmentID == "" {
		return domain.ErrInvalidAdminInput
	}
	normalizedAction, err := domain.NormalizeStaffStatusAction(action)
	if err != nil {
		return err
	}
	cleanNote := strings.TrimSpace(note)
	if len(cleanNote) > 500 {
		return domain.ErrInvalidAdminInput
	}
	return s.repository.SetDepartmentStaffStatus(ctx, actorID, cleanAssignmentID, normalizedAction, cleanNote)
}

func (s *DepartmentAdminService) ListAccessRequests(
	ctx context.Context,
	actorID string,
	filter ports.DepartmentRequestFilter,
) ([]domain.AccessRequest, int, error) {
	if strings.TrimSpace(actorID) == "" {
		return nil, 0, domain.ErrForbiddenOperation
	}
	filter.Status = strings.ToLower(strings.TrimSpace(filter.Status))
	if filter.Status != "" && filter.Status != "pending" && filter.Status != "approved" && filter.Status != "rejected" {
		return nil, 0, domain.ErrInvalidAdminInput
	}
	filter.Search = strings.TrimSpace(filter.Search)
	return s.repository.ListDepartmentAccessRequests(ctx, actorID, filter)
}

func (s *DepartmentAdminService) ReviewAccessRequest(
	ctx context.Context,
	actorID string,
	input ports.DepartmentReviewRequestInput,
) error {
	if strings.TrimSpace(actorID) == "" {
		return domain.ErrForbiddenOperation
	}
	cleanRequestID := strings.TrimSpace(input.RequestID)
	if cleanRequestID == "" {
		return domain.ErrInvalidAdminInput
	}
	decision, err := domain.NormalizeRequestDecision(input.Decision)
	if err != nil {
		return err
	}
	reason := strings.TrimSpace(input.RejectionReason)
	if decision == "reject" && len(reason) < 3 {
		return domain.ErrInvalidAdminInput
	}
	if len(reason) > 500 {
		return domain.ErrInvalidAdminInput
	}
	perms := make([]string, 0, len(input.Permissions))
	for _, perm := range input.Permissions {
		trimmed := strings.TrimSpace(perm)
		if trimmed == "" {
			continue
		}
		if strings.HasPrefix(trimmed, "admin.") {
			return domain.ErrInvalidAdminInput
		}
		perms = append(perms, trimmed)
	}
	return s.repository.ReviewDepartmentAccessRequest(ctx, actorID, ports.DepartmentReviewRequestInput{
		RequestID:       cleanRequestID,
		Decision:        decision,
		AssignedUnitID:  strings.TrimSpace(input.AssignedUnitID),
		Permissions:     perms,
		RejectionReason: reason,
	})
}

var _ sharedports.ActorDirectory = (*DepartmentAdminService)(nil)
