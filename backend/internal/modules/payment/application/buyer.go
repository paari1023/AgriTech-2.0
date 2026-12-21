package application

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/payment/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/domain"
)

type BuyerService struct {
	repository ports.BuyerRepository
}

func NewBuyerService(repository ports.BuyerRepository) *BuyerService {
	return &BuyerService{repository: repository}
}

func (s *BuyerService) ListBuyerTransactions(ctx context.Context, buyerID string) ([]domain.BuyerTransaction, error) {
	return s.repository.ListBuyerTransactions(ctx, buyerID)
}
