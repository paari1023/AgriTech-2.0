package application

import (
	"context"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

const (
	DefaultNotificationLimit = 20
	MaxNotificationLimit     = 100
)

type NotificationService struct {
	repo ports.NotificationRepository
}

func NewNotificationService(repo ports.NotificationRepository) *NotificationService {
	return &NotificationService{repo: repo}
}

func (s *NotificationService) ListNotifications(ctx context.Context, userID string, filter domain.NotificationFilter) (domain.NotificationPage, error) {
	if strings.TrimSpace(userID) == "" {
		return domain.NotificationPage{}, domain.ErrInvalidNotification
	}
	filter.Status = domain.NormalizeNotificationStatus(filter.Status)
	filter.Category = domain.NormalizeNotificationCategory(filter.Category)
	if filter.Limit <= 0 {
		filter.Limit = DefaultNotificationLimit
	}
	if filter.Limit > MaxNotificationLimit {
		filter.Limit = MaxNotificationLimit
	}
	if filter.Offset < 0 {
		filter.Offset = 0
	}
	page, err := s.repo.ListNotifications(ctx, userID, filter)
	if err != nil {
		return domain.NotificationPage{}, err
	}
	if page.Items == nil {
		page.Items = []domain.Notification{}
	}
	page.Limit = filter.Limit
	page.Offset = filter.Offset
	return page, nil
}

func (s *NotificationService) CountUnread(ctx context.Context, userID string) (int, error) {
	if strings.TrimSpace(userID) == "" {
		return 0, domain.ErrInvalidNotification
	}
	return s.repo.CountUnreadNotifications(ctx, userID)
}

func (s *NotificationService) MarkRead(ctx context.Context, userID, notificationID string) error {
	if strings.TrimSpace(userID) == "" || strings.TrimSpace(notificationID) == "" {
		return domain.ErrInvalidNotification
	}
	return s.repo.MarkNotificationRead(ctx, userID, strings.TrimSpace(notificationID))
}

func (s *NotificationService) MarkAllRead(ctx context.Context, userID string) (int64, error) {
	if strings.TrimSpace(userID) == "" {
		return 0, domain.ErrInvalidNotification
	}
	return s.repo.MarkAllNotificationsRead(ctx, userID)
}

func (s *NotificationService) Emit(ctx context.Context, input domain.CreateNotificationInput) error {
	input.UserID = strings.TrimSpace(input.UserID)
	input.Type = strings.TrimSpace(input.Type)
	input.SubjectRef = strings.TrimSpace(input.SubjectRef)
	input.Message = strings.TrimSpace(input.Message)
	if input.UserID == "" || input.Message == "" {
		return domain.ErrInvalidNotification
	}
	if input.Type == "" {
		input.Type = domain.NotificationCategoryGeneral
	}
	return s.repo.CreateNotification(ctx, input)
}
