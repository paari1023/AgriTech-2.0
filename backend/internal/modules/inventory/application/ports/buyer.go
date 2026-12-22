package ports

import (
	"context"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/domain"
)

type BuyerRepository interface {
	ListFacilities(context.Context, string) ([]domain.Facility, error)
	ListBookings(context.Context, string) ([]domain.Booking, error)
	ListMovements(context.Context, string) ([]domain.Movement, error)
	CreateBooking(context.Context, string, domain.CreateBooking) (domain.Booking, error)
	CancelBooking(context.Context, string, string, time.Time) error
}
