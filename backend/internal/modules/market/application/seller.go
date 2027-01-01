package application

import (
	"context"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/modules/market/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/domain"
)

type SellerService struct {
	repository ports.SellerRepository
}

func NewSellerService(repository ports.SellerRepository) *SellerService {
	return &SellerService{repository: repository}
}

func (s *SellerService) ListListings(ctx context.Context, sellerID string) ([]domain.SellerListing, error) {
	return s.repository.ListListings(ctx, sellerID)
}

func (s *SellerService) CreateListing(
	ctx context.Context,
	sellerID string,
	input domain.CreateSellerListing,
) (domain.SellerListing, error) {
	normalized, err := domain.NormalizeCreateSellerListing(input)
	if err != nil {
		return domain.SellerListing{}, err
	}
	return s.repository.CreateListing(ctx, sellerID, normalized)
}

func (s *SellerService) UpdateListing(
	ctx context.Context,
	sellerID,
	listingID string,
	input domain.UpdateSellerListing,
) (domain.SellerListing, error) {
	if strings.TrimSpace(listingID) == "" {
		return domain.SellerListing{}, domain.ErrInvalidInput
	}
	normalized, err := domain.NormalizeUpdateSellerListing(input)
	if err != nil {
		return domain.SellerListing{}, err
	}
	return s.repository.UpdateListing(ctx, sellerID, listingID, normalized)
}

func (s *SellerService) DeleteListing(ctx context.Context, sellerID, listingID string) error {
	if strings.TrimSpace(listingID) == "" {
		return domain.ErrInvalidInput
	}
	return s.repository.DeleteListing(ctx, sellerID, listingID)
}

func (s *SellerService) ListBids(ctx context.Context, sellerID string) ([]domain.SellerBid, error) {
	return s.repository.ListBids(ctx, sellerID)
}

func (s *SellerService) ListOrders(ctx context.Context, sellerID string) ([]domain.SellerOrder, error) {
	return s.repository.ListOrders(ctx, sellerID)
}

func (s *SellerService) UpdateOrderStatus(
	ctx context.Context,
	sellerID,
	orderID,
	status,
	note string,
) (domain.SellerOrder, error) {
	if strings.TrimSpace(orderID) == "" {
		return domain.SellerOrder{}, domain.ErrInvalidInput
	}
	normalizedStatus, err := domain.ValidateSellerOrderStatus(status)
	if err != nil {
		return domain.SellerOrder{}, err
	}
	normalizedNote, err := domain.ValidateOrderStatusNote(note)
	if err != nil {
		return domain.SellerOrder{}, err
	}
	return s.repository.UpdateOrderStatus(ctx, sellerID, orderID, normalizedStatus, normalizedNote)
}

func (s *SellerService) ListReviews(ctx context.Context, sellerID string) (domain.SellerReviewsSummary, error) {
	return s.repository.ListReviews(ctx, sellerID)
}
