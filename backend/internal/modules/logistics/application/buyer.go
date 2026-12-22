package application

import (
	"context"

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
