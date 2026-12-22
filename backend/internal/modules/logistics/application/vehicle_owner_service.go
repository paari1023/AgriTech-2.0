package application

import (
	"context"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
)

type VehicleOwnerService struct {
	repo ports.VehicleOwnerRepository
}

func NewVehicleOwnerService(repo ports.VehicleOwnerRepository) *VehicleOwnerService {
	return &VehicleOwnerService{repo: repo}
}

func (s *VehicleOwnerService) GetOverview(ctx context.Context, ownerID string) (domain.VehicleOwnerOverview, error) {
	if strings.TrimSpace(ownerID) == "" {
		return domain.VehicleOwnerOverview{}, domain.ErrForbidden
	}
	res, err := s.repo.GetOverview(ctx, ownerID)
	if err != nil {
		return domain.VehicleOwnerOverview{}, err
	}
	if res.RecentRentals == nil {
		res.RecentRentals = []domain.VehicleRental{}
	}
	if res.Currency == "" {
		res.Currency = "LKR"
	}
	return res, nil
}

func (s *VehicleOwnerService) ListVehicles(ctx context.Context, ownerID string) ([]domain.FleetVehicle, error) {
	if strings.TrimSpace(ownerID) == "" {
		return nil, domain.ErrForbidden
	}
	vehicles, err := s.repo.ListVehicles(ctx, ownerID)
	if err != nil {
		return nil, err
	}
	if vehicles == nil {
		vehicles = []domain.FleetVehicle{}
	}
	return vehicles, nil
}

func (s *VehicleOwnerService) CreateVehicle(ctx context.Context, ownerID string, input domain.VehicleUpsertInput) (domain.FleetVehicle, error) {
	if strings.TrimSpace(ownerID) == "" {
		return domain.FleetVehicle{}, domain.ErrForbidden
	}
	validated, err := domain.ValidateVehicleUpsert(input)
	if err != nil {
		return domain.FleetVehicle{}, err
	}
	return s.repo.CreateVehicle(ctx, ownerID, validated)
}

func (s *VehicleOwnerService) UpdateVehicle(ctx context.Context, ownerID, vehicleID string, input domain.VehicleUpsertInput) (domain.FleetVehicle, error) {
	if strings.TrimSpace(ownerID) == "" {
		return domain.FleetVehicle{}, domain.ErrForbidden
	}
	vehicleID = strings.TrimSpace(vehicleID)
	if vehicleID == "" {
		return domain.FleetVehicle{}, domain.ErrInvalidInput
	}
	validated, err := domain.ValidateVehicleUpsert(input)
	if err != nil {
		return domain.FleetVehicle{}, err
	}
	return s.repo.UpdateVehicle(ctx, ownerID, vehicleID, validated)
}

func (s *VehicleOwnerService) SetVehicleAvailability(ctx context.Context, ownerID, vehicleID string, available bool) (domain.FleetVehicle, error) {
	if strings.TrimSpace(ownerID) == "" {
		return domain.FleetVehicle{}, domain.ErrForbidden
	}
	vehicleID = strings.TrimSpace(vehicleID)
	if vehicleID == "" {
		return domain.FleetVehicle{}, domain.ErrInvalidInput
	}
	return s.repo.SetVehicleAvailability(ctx, ownerID, vehicleID, available)
}

func (s *VehicleOwnerService) ListRentals(ctx context.Context, ownerID string) (domain.RentalsOverview, error) {
	if strings.TrimSpace(ownerID) == "" {
		return domain.RentalsOverview{}, domain.ErrForbidden
	}
	res, err := s.repo.ListRentals(ctx, ownerID)
	if err != nil {
		return domain.RentalsOverview{}, err
	}
	if res.All == nil {
		res.All = []domain.VehicleRental{}
	}
	if res.Pending == nil {
		res.Pending = []domain.VehicleRental{}
	}
	if res.Active == nil {
		res.Active = []domain.VehicleRental{}
	}
	if res.Completed == nil {
		res.Completed = []domain.VehicleRental{}
	}
	return res, nil
}

func (s *VehicleOwnerService) ApproveRental(ctx context.Context, ownerID, rentalID string) error {
	if strings.TrimSpace(ownerID) == "" {
		return domain.ErrForbidden
	}
	rentalID = strings.TrimSpace(rentalID)
	if rentalID == "" {
		return domain.ErrInvalidInput
	}
	return s.repo.ApproveRental(ctx, ownerID, rentalID)
}

func (s *VehicleOwnerService) DeclineRental(ctx context.Context, ownerID, rentalID, reason string) error {
	if strings.TrimSpace(ownerID) == "" {
		return domain.ErrForbidden
	}
	rentalID = strings.TrimSpace(rentalID)
	reason = strings.TrimSpace(reason)
	if rentalID == "" || len(reason) > 240 {
		return domain.ErrInvalidInput
	}
	return s.repo.DeclineRental(ctx, ownerID, rentalID, reason)
}

func (s *VehicleOwnerService) CompleteRentalReturn(ctx context.Context, ownerID, rentalID string, input domain.CompleteReturnInput) error {
	if strings.TrimSpace(ownerID) == "" {
		return domain.ErrForbidden
	}
	rentalID = strings.TrimSpace(rentalID)
	if rentalID == "" {
		return domain.ErrInvalidInput
	}
	validated, err := domain.ValidateCompleteReturn(input)
	if err != nil {
		return err
	}
	return s.repo.CompleteRentalReturn(ctx, ownerID, rentalID, validated)
}

func (s *VehicleOwnerService) ListTransactions(ctx context.Context, ownerID, query, statusFilter, dateRange string) (domain.OwnerTransactionsOverview, error) {
	if strings.TrimSpace(ownerID) == "" {
		return domain.OwnerTransactionsOverview{}, domain.ErrForbidden
	}
	query = strings.TrimSpace(query)
	statusFilter = strings.ToLower(strings.TrimSpace(statusFilter))
	dateRange = strings.ToLower(strings.TrimSpace(dateRange))
	if len(query) > 120 {
		return domain.OwnerTransactionsOverview{}, domain.ErrInvalidInput
	}
	switch statusFilter {
	case "", "all", "held", "released", "paid_out":
	default:
		return domain.OwnerTransactionsOverview{}, domain.ErrInvalidInput
	}
	switch dateRange {
	case "", "all", "30d", "90d":
	default:
		return domain.OwnerTransactionsOverview{}, domain.ErrInvalidInput
	}
	res, err := s.repo.ListTransactions(ctx, ownerID, query, statusFilter, dateRange)
	if err != nil {
		return domain.OwnerTransactionsOverview{}, err
	}
	if res.Entries == nil {
		res.Entries = []domain.VehicleRental{}
	}
	if res.PendingOffers == nil {
		res.PendingOffers = []domain.VehicleRental{}
	}
	if res.Currency == "" {
		res.Currency = "LKR"
	}
	return res, nil
}

func (s *VehicleOwnerService) GetProfile(ctx context.Context, ownerID string) (domain.OwnerProfile, error) {
	if strings.TrimSpace(ownerID) == "" {
		return domain.OwnerProfile{}, domain.ErrForbidden
	}
	res, err := s.repo.GetProfile(ctx, ownerID)
	if err != nil {
		return domain.OwnerProfile{}, err
	}
	if res.Documents == nil {
		res.Documents = []domain.Document{}
	}
	return res, nil
}

func (s *VehicleOwnerService) UpdateProfile(ctx context.Context, ownerID string, input domain.OwnerProfileUpdateInput) (domain.OwnerProfile, error) {
	if strings.TrimSpace(ownerID) == "" {
		return domain.OwnerProfile{}, domain.ErrForbidden
	}
	validated, err := domain.ValidateOwnerProfileUpdate(input)
	if err != nil {
		return domain.OwnerProfile{}, err
	}
	return s.repo.UpdateProfile(ctx, ownerID, validated)
}

func (s *VehicleOwnerService) SetActAsDriver(ctx context.Context, ownerID string, enabled bool) (bool, error) {
	if strings.TrimSpace(ownerID) == "" {
		return false, domain.ErrForbidden
	}
	return s.repo.SetActAsDriver(ctx, ownerID, enabled)
}

func (s *VehicleOwnerService) ListNotifications(ctx context.Context, ownerID string) ([]domain.Notification, error) {
	if strings.TrimSpace(ownerID) == "" {
		return nil, domain.ErrForbidden
	}
	items, err := s.repo.ListNotifications(ctx, ownerID)
	if err != nil {
		return nil, err
	}
	if items == nil {
		items = []domain.Notification{}
	}
	return items, nil
}

func (s *VehicleOwnerService) MarkNotificationRead(ctx context.Context, ownerID, notificationID string) error {
	if strings.TrimSpace(ownerID) == "" {
		return domain.ErrForbidden
	}
	notificationID = strings.TrimSpace(notificationID)
	if notificationID == "" {
		return domain.ErrInvalidInput
	}
	return s.repo.MarkNotificationRead(ctx, ownerID, notificationID)
}
