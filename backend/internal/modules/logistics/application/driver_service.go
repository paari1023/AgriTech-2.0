package application

import (
	"context"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
)

type DriverService struct {
	repo ports.DriverRepository
}

func NewDriverService(repo ports.DriverRepository) *DriverService {
	return &DriverService{repo: repo}
}

func (s *DriverService) GetOverview(ctx context.Context, driverID string) (domain.DriverWorkspaceOverview, error) {
	if strings.TrimSpace(driverID) == "" {
		return domain.DriverWorkspaceOverview{}, domain.ErrForbidden
	}
	return s.repo.GetOverview(ctx, driverID)
}

func (s *DriverService) ListRoutes(ctx context.Context, driverID string) ([]domain.BatchRoute, error) {
	if strings.TrimSpace(driverID) == "" {
		return nil, domain.ErrForbidden
	}
	routes, err := s.repo.ListRoutes(ctx, driverID)
	if err != nil {
		return nil, err
	}
	if routes == nil {
		routes = []domain.BatchRoute{}
	}
	return routes, nil
}

func (s *DriverService) ListJobs(ctx context.Context, driverID string) (domain.JobsOverview, error) {
	if strings.TrimSpace(driverID) == "" {
		return domain.JobsOverview{}, domain.ErrForbidden
	}
	jobs, err := s.repo.ListJobs(ctx, driverID)
	if err != nil {
		return domain.JobsOverview{}, err
	}
	if jobs.Available == nil {
		jobs.Available = []domain.DeliveryJob{}
	}
	if jobs.Active == nil {
		jobs.Active = []domain.DeliveryJob{}
	}
	if jobs.Completed == nil {
		jobs.Completed = []domain.DeliveryJob{}
	}
	return jobs, nil
}

func (s *DriverService) AcceptOffer(ctx context.Context, driverID, deliveryID string) error {
	if strings.TrimSpace(driverID) == "" {
		return domain.ErrForbidden
	}
	deliveryID = strings.TrimSpace(deliveryID)
	if deliveryID == "" {
		return domain.ErrInvalidInput
	}
	return s.repo.AcceptOffer(ctx, driverID, deliveryID)
}

func (s *DriverService) DeclineOffer(ctx context.Context, driverID, deliveryID, reason string) error {
	if strings.TrimSpace(driverID) == "" {
		return domain.ErrForbidden
	}
	deliveryID = strings.TrimSpace(deliveryID)
	reason = strings.TrimSpace(reason)
	if deliveryID == "" || len(reason) > 240 {
		return domain.ErrInvalidInput
	}
	return s.repo.DeclineOffer(ctx, driverID, deliveryID, reason)
}

func (s *DriverService) UpdateDeliveryStatus(ctx context.Context, driverID, deliveryID string, input domain.UpdateStatusInput) (string, error) {
	if strings.TrimSpace(driverID) == "" {
		return "", domain.ErrForbidden
	}
	deliveryID = strings.TrimSpace(deliveryID)
	input.Status = strings.TrimSpace(input.Status)
	input.Note = strings.TrimSpace(input.Note)
	if deliveryID == "" || !domain.IsAllowedNextDeliveryStatus(input.Status) || len(input.Note) > 240 {
		return "", domain.ErrInvalidInput
	}
	if input.ReceivedQty != nil && *input.ReceivedQty <= 0 {
		return "", domain.ErrInvalidInput
	}
	return s.repo.UpdateDeliveryStatus(ctx, driverID, deliveryID, input)
}

func (s *DriverService) GetTracking(ctx context.Context, driverID string) (domain.TrackingTelemetry, error) {
	if strings.TrimSpace(driverID) == "" {
		return domain.TrackingTelemetry{}, domain.ErrForbidden
	}
	return s.repo.GetTracking(ctx, driverID)
}

func (s *DriverService) SetLocationSharing(ctx context.Context, driverID string, enabled bool) (bool, error) {
	if strings.TrimSpace(driverID) == "" {
		return false, domain.ErrForbidden
	}
	return s.repo.SetLocationSharing(ctx, driverID, enabled)
}

func (s *DriverService) SetAvailability(ctx context.Context, driverID string, available bool) (bool, error) {
	if strings.TrimSpace(driverID) == "" {
		return false, domain.ErrForbidden
	}
	return s.repo.SetAvailability(ctx, driverID, available)
}

func (s *DriverService) RecordTrackingPing(ctx context.Context, driverID string, input domain.TrackingPingInput) (domain.TrackingTelemetry, error) {
	if strings.TrimSpace(driverID) == "" {
		return domain.TrackingTelemetry{}, domain.ErrForbidden
	}
	validated, err := domain.ValidateTrackingPing(input)
	if err != nil {
		return domain.TrackingTelemetry{}, err
	}
	return s.repo.RecordTrackingPing(ctx, driverID, validated)
}

func (s *DriverService) ReportGPSIssue(ctx context.Context, driverID string, input domain.GPSIssueInput) (string, error) {
	if strings.TrimSpace(driverID) == "" {
		return "", domain.ErrForbidden
	}
	validated, err := domain.ValidateGPSIssue(input)
	if err != nil {
		return "", err
	}
	return s.repo.ReportGPSIssue(ctx, driverID, validated)
}

func (s *DriverService) GetEarnings(ctx context.Context, driverID, query, statusFilter string) (domain.EarningsOverview, error) {
	if strings.TrimSpace(driverID) == "" {
		return domain.EarningsOverview{}, domain.ErrForbidden
	}
	query = strings.TrimSpace(query)
	statusFilter = strings.ToLower(strings.TrimSpace(statusFilter))
	if len(query) > 120 {
		return domain.EarningsOverview{}, domain.ErrInvalidInput
	}
	switch statusFilter {
	case "", "all", "completed", "paid_out", "pending":
	default:
		return domain.EarningsOverview{}, domain.ErrInvalidInput
	}
	overview, err := s.repo.GetEarnings(ctx, driverID, query, statusFilter)
	if err != nil {
		return domain.EarningsOverview{}, err
	}
	if overview.Entries == nil {
		overview.Entries = []domain.EarningsEntry{}
	}
	if overview.Currency == "" {
		overview.Currency = "LKR"
	}
	return overview, nil
}

func (s *DriverService) GetProfile(ctx context.Context, driverID string) (domain.DriverProfile, error) {
	if strings.TrimSpace(driverID) == "" {
		return domain.DriverProfile{}, domain.ErrForbidden
	}
	profile, err := s.repo.GetProfile(ctx, driverID)
	if err != nil {
		return domain.DriverProfile{}, err
	}
	if profile.Documents == nil {
		profile.Documents = []domain.Document{}
	}
	return profile, nil
}

func (s *DriverService) UpdateProfile(ctx context.Context, driverID string, input domain.ProfileUpdateInput) (domain.DriverProfile, error) {
	if strings.TrimSpace(driverID) == "" {
		return domain.DriverProfile{}, domain.ErrForbidden
	}
	validated, err := domain.ValidateProfileUpdate(input)
	if err != nil {
		return domain.DriverProfile{}, err
	}
	return s.repo.UpdateProfile(ctx, driverID, validated)
}

func (s *DriverService) ListNotifications(ctx context.Context, driverID string) ([]domain.Notification, error) {
	if strings.TrimSpace(driverID) == "" {
		return nil, domain.ErrForbidden
	}
	items, err := s.repo.ListNotifications(ctx, driverID)
	if err != nil {
		return nil, err
	}
	if items == nil {
		items = []domain.Notification{}
	}
	return items, nil
}

func (s *DriverService) MarkNotificationRead(ctx context.Context, driverID, notificationID string) error {
	if strings.TrimSpace(driverID) == "" {
		return domain.ErrForbidden
	}
	notificationID = strings.TrimSpace(notificationID)
	if notificationID == "" {
		return domain.ErrInvalidInput
	}
	return s.repo.MarkNotificationRead(ctx, driverID, notificationID)
}
