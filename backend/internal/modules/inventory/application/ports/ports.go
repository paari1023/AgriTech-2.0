package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/domain"
)

type WarehouseRepository interface {
	GetSettingsOverview(ctx context.Context, operatorID, warehouseID string) (domain.WarehouseSettingsOverview, error)
	SaveSettings(ctx context.Context, operatorID string, input domain.SaveWarehouseSettingsInput) (domain.WarehouseSettingsOverview, error)
	CreateWarehouse(ctx context.Context, operatorID string, input domain.SaveWarehouseSettingsInput) (domain.WarehouseSettingsOverview, error)
	GetReceivingOverview(ctx context.Context, operatorID, warehouseID string) (domain.ReceivingOverview, error)
	ConfirmHandover(ctx context.Context, operatorID, deliveryID string) error
	RecordMovement(ctx context.Context, operatorID string, input domain.RecordMovementInput) (domain.StockMovement, error)
	GetCapacity(ctx context.Context, operatorID, warehouseID string) (domain.CapacitySnapshot, error)
	ApproveBooking(ctx context.Context, operatorID, bookingID string) error
	DeclineBooking(ctx context.Context, operatorID, bookingID string) error
	ApproveDeallocation(ctx context.Context, operatorID, bookingID string) error
	ListPostedMovements(ctx context.Context, operatorID, warehouseID, query, movementType string) ([]domain.StockMovement, error)
	ListTransactions(ctx context.Context, operatorID, warehouseID, query, dateRange, feeType, status string) (domain.TransactionHistoryOverview, error)
	GetProfile(ctx context.Context, operatorID string) (domain.OperatorProfile, error)
	UpdateProfile(ctx context.Context, operatorID string, input domain.OperatorProfileUpdateInput) (domain.OperatorProfile, error)
	UploadDocument(ctx context.Context, operatorID string, input domain.UploadDocumentInput) (domain.OperatorDocument, error)
	ListNotifications(ctx context.Context, operatorID string) ([]domain.OperatorNotification, error)
	MarkNotificationRead(ctx context.Context, operatorID, notificationID string) error
}
