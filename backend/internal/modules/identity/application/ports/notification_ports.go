package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

type NotificationRepository interface {
	ListNotifications(ctx context.Context, userID string, filter domain.NotificationFilter) (domain.NotificationPage, error)
	CountUnreadNotifications(ctx context.Context, userID string) (int, error)
	MarkNotificationRead(ctx context.Context, userID, notificationID string) error
	MarkAllNotificationsRead(ctx context.Context, userID string) (int64, error)
	CreateNotification(ctx context.Context, input domain.CreateNotificationInput) error
}
