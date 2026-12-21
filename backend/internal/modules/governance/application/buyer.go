package application

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
)

type BuyerService struct {
	repository ports.BuyerRepository
}

func NewBuyerService(repository ports.BuyerRepository) *BuyerService {
	return &BuyerService{repository: repository}
}

func (s *BuyerService) ListDemandThresholds(ctx context.Context, buyerID string) ([]domain.BuyerDemandThreshold, error) {
	return s.repository.ListDemandThresholds(ctx, buyerID)
}

func (s *BuyerService) ListBuyerDisputes(ctx context.Context, buyerID string) ([]domain.BuyerDispute, error) {
	return s.repository.ListBuyerDisputes(ctx, buyerID)
}

func (s *BuyerService) CreateBuyerDispute(ctx context.Context, buyerID string, input domain.CreateBuyerDispute) (domain.BuyerDispute, error) {
	if err := domain.ValidateBuyerDispute(input); err != nil {
		return domain.BuyerDispute{}, err
	}
	return s.repository.CreateBuyerDispute(ctx, buyerID, input)
}
