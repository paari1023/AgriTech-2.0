package application

import (
	"context"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/domain"
)

type WarehouseService struct {
	repo ports.WarehouseRepository
}

func NewWarehouseService(repo ports.WarehouseRepository) *WarehouseService {
	return &WarehouseService{repo: repo}
}

func (s *WarehouseService) GetSettingsOverview(ctx context.Context, operatorID, warehouseID string) (domain.WarehouseSettingsOverview, error) {
	if strings.TrimSpace(operatorID) == "" {
		return domain.WarehouseSettingsOverview{}, domain.ErrForbidden
	}
	res, err := s.repo.GetSettingsOverview(ctx, operatorID, strings.TrimSpace(warehouseID))
	if err != nil {
		return domain.WarehouseSettingsOverview{}, err
	}
	if res.Bays == nil {
		res.Bays = []domain.WarehouseBay{}
	}
	if res.Warehouses == nil {
		res.Warehouses = []domain.WarehouseRecord{}
	}
	if res.Capacity.Bays == nil {
		res.Capacity.Bays = []domain.WarehouseBay{}
	}
	if res.Capacity.AllocatedUnits == nil {
		res.Capacity.AllocatedUnits = []domain.AllocatedStorageUnit{}
	}
	return res, nil
}

func (s *WarehouseService) SaveSettings(ctx context.Context, operatorID string, input domain.SaveWarehouseSettingsInput) (domain.WarehouseSettingsOverview, error) {
	if strings.TrimSpace(operatorID) == "" {
		return domain.WarehouseSettingsOverview{}, domain.ErrForbidden
	}
	validated, err := domain.ValidateWarehouseSettings(input)
	if err != nil {
		return domain.WarehouseSettingsOverview{}, err
	}
	return s.repo.SaveSettings(ctx, operatorID, validated)
}

func (s *WarehouseService) CreateWarehouse(ctx context.Context, operatorID string, input domain.SaveWarehouseSettingsInput) (domain.WarehouseSettingsOverview, error) {
	if strings.TrimSpace(operatorID) == "" {
		return domain.WarehouseSettingsOverview{}, domain.ErrForbidden
	}
	validated, err := domain.ValidateWarehouseSettings(input)
	if err != nil {
		return domain.WarehouseSettingsOverview{}, err
	}
	return s.repo.CreateWarehouse(ctx, operatorID, validated)
}

func (s *WarehouseService) GetReceivingOverview(ctx context.Context, operatorID, warehouseID string) (domain.ReceivingOverview, error) {
	if strings.TrimSpace(operatorID) == "" {
		return domain.ReceivingOverview{}, domain.ErrForbidden
	}
	res, err := s.repo.GetReceivingOverview(ctx, operatorID, strings.TrimSpace(warehouseID))
	if err != nil {
		return domain.ReceivingOverview{}, err
	}
	if res.Bays == nil {
		res.Bays = []domain.WarehouseBay{}
	}
	if res.DraftReceipts == nil {
		res.DraftReceipts = []domain.StockMovement{}
	}
	if res.IncomingDeliveries == nil {
		res.IncomingDeliveries = []domain.IncomingDelivery{}
	}
	if res.IncomingBookings == nil {
		res.IncomingBookings = []domain.IncomingStorageBooking{}
	}
	return res, nil
}

func (s *WarehouseService) ConfirmHandover(ctx context.Context, operatorID, deliveryID string) error {
	if strings.TrimSpace(operatorID) == "" {
		return domain.ErrForbidden
	}
	deliveryID = strings.TrimSpace(deliveryID)
	if deliveryID == "" {
		return domain.ErrInvalidInput
	}
	return s.repo.ConfirmHandover(ctx, operatorID, deliveryID)
}

func (s *WarehouseService) ApproveBooking(ctx context.Context, operatorID, bookingID string) error {
	if strings.TrimSpace(operatorID) == "" {
		return domain.ErrForbidden
	}
	bookingID = strings.TrimSpace(bookingID)
	if bookingID == "" {
		return domain.ErrInvalidInput
	}
	return s.repo.ApproveBooking(ctx, operatorID, bookingID)
}

func (s *WarehouseService) DeclineBooking(ctx context.Context, operatorID, bookingID string) error {
	if strings.TrimSpace(operatorID) == "" {
		return domain.ErrForbidden
	}
	bookingID = strings.TrimSpace(bookingID)
	if bookingID == "" {
		return domain.ErrInvalidInput
	}
	return s.repo.DeclineBooking(ctx, operatorID, bookingID)
}

func (s *WarehouseService) ApproveDeallocation(ctx context.Context, operatorID, bookingID string) error {
	if strings.TrimSpace(operatorID) == "" {
		return domain.ErrForbidden
	}
	bookingID = strings.TrimSpace(bookingID)
	if bookingID == "" {
		return domain.ErrInvalidInput
	}
	return s.repo.ApproveDeallocation(ctx, operatorID, bookingID)
}

func (s *WarehouseService) RecordGoodsReceived(ctx context.Context, operatorID string, input domain.RecordMovementInput) (domain.StockMovement, error) {
	if strings.TrimSpace(operatorID) == "" {
		return domain.StockMovement{}, domain.ErrForbidden
	}
	input.MovementType = "in"
	if strings.TrimSpace(input.PostingStatus) == "" {
		input.PostingStatus = "draft"
	}
	validated, err := domain.ValidateRecordMovement(input)
	if err != nil {
		return domain.StockMovement{}, err
	}
	return s.repo.RecordMovement(ctx, operatorID, validated)
}

func (s *WarehouseService) RecordMovement(ctx context.Context, operatorID string, input domain.RecordMovementInput) (domain.StockMovement, error) {
	if strings.TrimSpace(operatorID) == "" {
		return domain.StockMovement{}, domain.ErrForbidden
	}
	validated, err := domain.ValidateRecordMovement(input)
	if err != nil {
		return domain.StockMovement{}, err
	}
	return s.repo.RecordMovement(ctx, operatorID, validated)
}

func (s *WarehouseService) GetCapacity(ctx context.Context, operatorID, warehouseID string) (domain.CapacitySnapshot, error) {
	if strings.TrimSpace(operatorID) == "" {
		return domain.CapacitySnapshot{}, domain.ErrForbidden
	}
	res, err := s.repo.GetCapacity(ctx, operatorID, strings.TrimSpace(warehouseID))
	if err != nil {
		return domain.CapacitySnapshot{}, err
	}
	if res.Bays == nil {
		res.Bays = []domain.WarehouseBay{}
	}
	if res.AllocatedUnits == nil {
		res.AllocatedUnits = []domain.AllocatedStorageUnit{}
	}
	return res, nil
}

func (s *WarehouseService) ListPostedMovements(ctx context.Context, operatorID, warehouseID, query, movementType string) ([]domain.StockMovement, error) {
	if strings.TrimSpace(operatorID) == "" {
		return nil, domain.ErrForbidden
	}
	query = strings.TrimSpace(query)
	movementType = strings.ToLower(strings.TrimSpace(movementType))
	if len(query) > 120 {
		return nil, domain.ErrInvalidInput
	}
	switch movementType {
	case "", "all", "in", "out":
	default:
		return nil, domain.ErrInvalidInput
	}
	items, err := s.repo.ListPostedMovements(ctx, operatorID, strings.TrimSpace(warehouseID), query, movementType)
	if err != nil {
		return nil, err
	}
	if items == nil {
		items = []domain.StockMovement{}
	}
	return items, nil
}

func (s *WarehouseService) ListTransactions(ctx context.Context, operatorID, warehouseID, query, dateRange, feeType, status string) (domain.TransactionHistoryOverview, error) {
	if strings.TrimSpace(operatorID) == "" {
		return domain.TransactionHistoryOverview{}, domain.ErrForbidden
	}
	query = strings.TrimSpace(query)
	dateRange = strings.ToLower(strings.TrimSpace(dateRange))
	feeType = strings.ToLower(strings.TrimSpace(feeType))
	status = strings.ToLower(strings.TrimSpace(status))
	if len(query) > 120 {
		return domain.TransactionHistoryOverview{}, domain.ErrInvalidInput
	}
	switch dateRange {
	case "", "all", "30d", "90d":
	default:
		return domain.TransactionHistoryOverview{}, domain.ErrInvalidInput
	}
	switch status {
	case "", "all", "incoming", "pending", "verified":
	default:
		return domain.TransactionHistoryOverview{}, domain.ErrInvalidInput
	}
	res, err := s.repo.ListTransactions(ctx, operatorID, strings.TrimSpace(warehouseID), query, dateRange, feeType, status)
	if err != nil {
		return domain.TransactionHistoryOverview{}, err
	}
	if res.Entries == nil {
		res.Entries = []domain.StorageFeeTransaction{}
	}
	if res.FutureBookings == nil {
		res.FutureBookings = []domain.StorageBookingSummary{}
	}
	if res.Currency == "" {
		res.Currency = "LKR"
	}
	return res, nil
}

func (s *WarehouseService) GetProfile(ctx context.Context, operatorID string) (domain.OperatorProfile, error) {
	if strings.TrimSpace(operatorID) == "" {
		return domain.OperatorProfile{}, domain.ErrForbidden
	}
	res, err := s.repo.GetProfile(ctx, operatorID)
	if err != nil {
		return domain.OperatorProfile{}, err
	}
	if res.Documents == nil {
		res.Documents = []domain.OperatorDocument{}
	}
	return res, nil
}

func (s *WarehouseService) UpdateProfile(ctx context.Context, operatorID string, input domain.OperatorProfileUpdateInput) (domain.OperatorProfile, error) {
	if strings.TrimSpace(operatorID) == "" {
		return domain.OperatorProfile{}, domain.ErrForbidden
	}
	validated, err := domain.ValidateOperatorProfileUpdate(input)
	if err != nil {
		return domain.OperatorProfile{}, err
	}
	return s.repo.UpdateProfile(ctx, operatorID, validated)
}

func (s *WarehouseService) UploadDocument(ctx context.Context, operatorID string, input domain.UploadDocumentInput) (domain.OperatorDocument, error) {
	if strings.TrimSpace(operatorID) == "" {
		return domain.OperatorDocument{}, domain.ErrForbidden
	}
	validated, err := domain.ValidateUploadDocument(input)
	if err != nil {
		return domain.OperatorDocument{}, err
	}
	return s.repo.UploadDocument(ctx, operatorID, validated)
}

func (s *WarehouseService) ListNotifications(ctx context.Context, operatorID string) ([]domain.OperatorNotification, error) {
	if strings.TrimSpace(operatorID) == "" {
		return nil, domain.ErrForbidden
	}
	items, err := s.repo.ListNotifications(ctx, operatorID)
	if err != nil {
		return nil, err
	}
	if items == nil {
		items = []domain.OperatorNotification{}
	}
	return items, nil
}

func (s *WarehouseService) MarkNotificationRead(ctx context.Context, operatorID, notificationID string) error {
	if strings.TrimSpace(operatorID) == "" {
		return domain.ErrForbidden
	}
	notificationID = strings.TrimSpace(notificationID)
	if notificationID == "" {
		return domain.ErrInvalidInput
	}
	return s.repo.MarkNotificationRead(ctx, operatorID, notificationID)
}
