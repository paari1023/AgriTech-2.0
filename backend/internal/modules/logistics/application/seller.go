package application

import (
	"context"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
)

type SellerService struct {
	repository ports.SellerRepository
}

func NewSellerService(repository ports.SellerRepository) *SellerService {
	return &SellerService{repository: repository}
}

func (s *SellerService) ListDeliveries(ctx context.Context, sellerID string) ([]domain.SellerDelivery, error) {
	return s.repository.ListDeliveries(ctx, sellerID)
}

func (s *SellerService) RequestDelivery(
	ctx context.Context,
	sellerID,
	orderID string,
	input domain.RequestSellerDelivery,
) (domain.SellerDelivery, error) {
	if strings.TrimSpace(orderID) == "" {
		return domain.SellerDelivery{}, domain.ErrInvalidInput
	}
	normalized, err := domain.NormalizeRequestSellerDelivery(input)
	if err != nil {
		return domain.SellerDelivery{}, err
	}
	return s.repository.RequestDelivery(ctx, sellerID, orderID, normalized)
}

func (s *SellerService) UpdateDeliveryStatus(
	ctx context.Context,
	sellerID,
	deliveryID,
	status,
	note string,
) (domain.SellerDelivery, error) {
	if strings.TrimSpace(deliveryID) == "" {
		return domain.SellerDelivery{}, domain.ErrInvalidInput
	}
	normalizedStatus, err := domain.ValidateDeliveryStatus(status)
	if err != nil {
		return domain.SellerDelivery{}, err
	}
	note = strings.TrimSpace(note)
	if len([]rune(note)) > 500 {
		return domain.SellerDelivery{}, domain.ErrInvalidInput
	}
	return s.repository.UpdateDeliveryStatus(ctx, sellerID, deliveryID, normalizedStatus, note)
}
