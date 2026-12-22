package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/domain"
)

type WarehouseRepository interface {
	GetSettingsOverview(ctx context.Context, operatorID string) (domain.WarehouseSettingsOverview, error)
	SaveSettings(ctx context.Context, operatorID string, input domain.SaveWarehouseSettingsInput) (domain.WarehouseSettingsOverview, error)
	GetReceivingOverview(ctx context.Context, operatorID string) (domain.ReceivingOverview, error)
	RecordMovement(ctx context.Context, operatorID string, input domain.RecordMovementInput) (domain.StockMovement, error)
	GetCapacity(ctx context.Context, operatorID string) (domain.CapacitySnapshot, error)
	ListPostedMovements(ctx context.Context, operatorID, query, movementType string) ([]domain.StockMovement, error)
	ListTransactions(ctx context.Context, operatorID, query, dateRange, feeType, status string) (domain.TransactionHistoryOverview, error)
	GetProfile(ctx context.Context, operatorID string) (domain.OperatorProfile, error)
	UpdateProfile(ctx context.Context, operatorID string, input domain.OperatorProfileUpdateInput) (domain.OperatorProfile, error)
	ListNotifications(ctx context.Context, operatorID string) ([]domain.OperatorNotification, error)
	MarkNotificationRead(ctx context.Context, operatorID, notificationID string) error
}
