package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
)

type DriverRepository interface {
	GetOverview(ctx context.Context, driverID string) (domain.DriverWorkspaceOverview, error)
	ListRoutes(ctx context.Context, driverID string) ([]domain.BatchRoute, error)
	ListJobs(ctx context.Context, driverID string) (domain.JobsOverview, error)
	AcceptOffer(ctx context.Context, driverID, deliveryID string) error
	DeclineOffer(ctx context.Context, driverID, deliveryID, reason string) error
	UpdateDeliveryStatus(ctx context.Context, driverID, deliveryID string, input domain.UpdateStatusInput) (string, error)
	GetTracking(ctx context.Context, driverID string) (domain.TrackingTelemetry, error)
	SetLocationSharing(ctx context.Context, driverID string, enabled bool) (bool, error)
	SetAvailability(ctx context.Context, driverID string, available bool) (bool, error)
	RecordTrackingPing(ctx context.Context, driverID string, input domain.TrackingPingInput) (domain.TrackingTelemetry, error)
	ReportGPSIssue(ctx context.Context, driverID string, input domain.GPSIssueInput) (string, error)
	GetEarnings(ctx context.Context, driverID, query, statusFilter string) (domain.EarningsOverview, error)
	GetProfile(ctx context.Context, driverID string) (domain.DriverProfile, error)
	UpdateProfile(ctx context.Context, driverID string, input domain.ProfileUpdateInput) (domain.DriverProfile, error)
	ListNotifications(ctx context.Context, driverID string) ([]domain.Notification, error)
	MarkNotificationRead(ctx context.Context, driverID, notificationID string) error
}
