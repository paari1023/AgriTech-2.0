package application

import (
	"context"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/domain"
)

type BuyerService struct {
	repository ports.BuyerRepository
}

func NewBuyerService(repository ports.BuyerRepository) *BuyerService {
	return &BuyerService{repository: repository}
}

func (s *BuyerService) ListFacilities(ctx context.Context, buyerID string) ([]domain.Facility, error) {
	return s.repository.ListFacilities(ctx, buyerID)
}

func (s *BuyerService) ListBookings(ctx context.Context, buyerID string) ([]domain.Booking, error) {
	return s.repository.ListBookings(ctx, buyerID)
}

func (s *BuyerService) ListMovements(ctx context.Context, buyerID string) ([]domain.Movement, error) {
	return s.repository.ListMovements(ctx, buyerID)
}

func (s *BuyerService) CreateBooking(ctx context.Context, buyerID string, input domain.CreateBooking) (domain.Booking, error) {
	if err := domain.ValidateCreateBooking(input); err != nil {
		return domain.Booking{}, err
	}
	return s.repository.CreateBooking(ctx, buyerID, input)
}

func (s *BuyerService) CancelBooking(ctx context.Context, buyerID, bookingID string) error {
	return s.repository.CancelBooking(ctx, buyerID, bookingID, time.Now().UTC())
}
