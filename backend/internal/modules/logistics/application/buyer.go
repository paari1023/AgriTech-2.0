package application

import (
	"context"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
)

type BuyerService struct {
	repository ports.BuyerRepository
}

func NewBuyerService(repository ports.BuyerRepository) *BuyerService {
	return &BuyerService{repository: repository}
}

func (s *BuyerService) ListDeliveries(ctx context.Context, buyerID string) ([]domain.BuyerDelivery, error) {
	return s.repository.ListDeliveries(ctx, buyerID)
}

func (s *BuyerService) RequestDelivery(ctx context.Context, buyerID string, input domain.RequestBuyerDelivery) (domain.BuyerDelivery, error) {
	input.OrderID = strings.TrimSpace(input.OrderID)
	input.VehicleType = strings.TrimSpace(input.VehicleType)
	input.PickupAddress = strings.TrimSpace(input.PickupAddress)
	input.DropAddress = strings.TrimSpace(input.DropAddress)
	input.Notes = strings.TrimSpace(input.Notes)

	if input.PickupAddress == "" || input.DropAddress == "" {
		return domain.BuyerDelivery{}, domain.ErrInvalidInput
	}
	if input.VehicleType == "" {
		input.VehicleType = "Small Lorry"
	}
	return s.repository.RequestDelivery(ctx, buyerID, input)
}

func (s *BuyerService) CancelDelivery(ctx context.Context, buyerID, deliveryID string) error {
	id := strings.TrimSpace(deliveryID)
	if id == "" {
		return domain.ErrInvalidInput
	}
	return s.repository.CancelDelivery(ctx, buyerID, id)
}
