package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
)

type VehicleOwnerRepository interface {
	GetOverview(ctx context.Context, ownerID string) (domain.VehicleOwnerOverview, error)
	ListVehicles(ctx context.Context, ownerID string) ([]domain.FleetVehicle, error)
	CreateVehicle(ctx context.Context, ownerID string, input domain.VehicleUpsertInput) (domain.FleetVehicle, error)
	UpdateVehicle(ctx context.Context, ownerID, vehicleID string, input domain.VehicleUpsertInput) (domain.FleetVehicle, error)
	SetVehicleAvailability(ctx context.Context, ownerID, vehicleID string, available bool) (domain.FleetVehicle, error)
	ListRentals(ctx context.Context, ownerID string) (domain.RentalsOverview, error)
	ApproveRental(ctx context.Context, ownerID, rentalID string) error
	DeclineRental(ctx context.Context, ownerID, rentalID, reason string) error
	CompleteRentalReturn(ctx context.Context, ownerID, rentalID string, input domain.CompleteReturnInput) error
	ListTransactions(ctx context.Context, ownerID, query, statusFilter, dateRange string) (domain.OwnerTransactionsOverview, error)
	GetProfile(ctx context.Context, ownerID string) (domain.OwnerProfile, error)
	UpdateProfile(ctx context.Context, ownerID string, input domain.OwnerProfileUpdateInput) (domain.OwnerProfile, error)
	SetActAsDriver(ctx context.Context, ownerID string, enabled bool) (bool, error)
	ListNotifications(ctx context.Context, ownerID string) ([]domain.Notification, error)
	MarkNotificationRead(ctx context.Context, ownerID, notificationID string) error
}
