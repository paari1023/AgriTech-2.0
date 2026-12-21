package application

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/payment/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/domain"
)

type SellerService struct {
	repository ports.SellerRepository
}

func NewSellerService(repository ports.SellerRepository) *SellerService {
	return &SellerService{repository: repository}
}

func (s *SellerService) ListSellerTransactions(ctx context.Context, sellerID string) ([]domain.SellerTransaction, error) {
	return s.repository.ListSellerTransactions(ctx, sellerID)
}
