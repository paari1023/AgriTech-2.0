package application

import (
	"context"
	"encoding/json"
	"math"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/modules/market/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/domain"
)

type BuyerService struct {
	repository ports.BuyerRepository
	geocoder   ports.Geocoder
}

func NewBuyerService(repository ports.BuyerRepository) *BuyerService {
	return &BuyerService{repository: repository}
}

func (s *BuyerService) WithGeocoder(geocoder ports.Geocoder) *BuyerService {
	s.geocoder = geocoder
	return s
}

func (s *BuyerService) SearchLocations(ctx context.Context, query string, limit int) (json.RawMessage, error) {
	if s.geocoder == nil {
		return nil, domain.ErrUnavailable
	}
	trimmed := strings.TrimSpace(query)
	if len([]rune(trimmed)) < 2 || len([]rune(trimmed)) > 200 {
		return nil, domain.ErrInvalidInput
	}
	if limit <= 0 {
		limit = 10
	}
	if limit > 15 {
		limit = 15
	}
	raw, err := s.geocoder.SearchLocations(ctx, trimmed, limit)
	if err != nil {
		return nil, domain.ErrUnavailable
	}
	return raw, nil
}

func (s *BuyerService) ReverseGeocode(ctx context.Context, lat, lng float64) (json.RawMessage, error) {
	if s.geocoder == nil {
		return nil, domain.ErrUnavailable
	}
	if math.IsNaN(lat) || math.IsInf(lat, 0) || math.IsNaN(lng) || math.IsInf(lng, 0) ||
		lat < -90 || lat > 90 || lng < -180 || lng > 180 {
		return nil, domain.ErrInvalidInput
	}
	raw, err := s.geocoder.ReverseGeocode(ctx, lat, lng)
	if err != nil {
		return nil, domain.ErrUnavailable
	}
	return raw, nil
}

func (s *BuyerService) ListListings(
	ctx context.Context,
	buyerID string,
	filter domain.ListingFilter,
) (domain.ListingPage, error) {
	filter, err := domain.NormalizeFilter(filter)
	if err != nil {
		return domain.ListingPage{}, err
	}
	return s.repository.ListListings(ctx, buyerID, filter)
}

func (s *BuyerService) GetListing(ctx context.Context, buyerID, listingID string) (domain.Listing, error) {
	if strings.TrimSpace(listingID) == "" {
		return domain.Listing{}, domain.ErrInvalidInput
	}
	return s.repository.GetListing(ctx, buyerID, listingID)
}

func (s *BuyerService) ListPriceHistory(ctx context.Context, buyerID string) ([]domain.BuyerPriceRecord, error) {
	return s.repository.ListPriceHistory(ctx, buyerID)
}

func (s *BuyerService) ListBids(ctx context.Context, buyerID string) ([]domain.Bid, error) {
	return s.repository.ListBids(ctx, buyerID)
}

func (s *BuyerService) CreateBid(ctx context.Context, buyerID string, input domain.CreateBid) (domain.Bid, error) {
	if err := domain.ValidateCreateBid(input); err != nil {
		return domain.Bid{}, err
	}
	return s.repository.CreateBid(ctx, buyerID, input)
}

func (s *BuyerService) UpdateBid(ctx context.Context, buyerID, bidID string, input domain.UpdateBid) (domain.Bid, error) {
	if strings.TrimSpace(bidID) == "" {
		return domain.Bid{}, domain.ErrInvalidInput
	}
	if err := domain.ValidateUpdateBid(input); err != nil {
		return domain.Bid{}, err
	}
	return s.repository.UpdateBid(ctx, buyerID, bidID, input)
}

func (s *BuyerService) WithdrawBid(ctx context.Context, buyerID, bidID string) error {
	if strings.TrimSpace(bidID) == "" {
		return domain.ErrInvalidInput
	}
	return s.repository.WithdrawBid(ctx, buyerID, bidID)
}

func (s *BuyerService) DecideBid(ctx context.Context, sellerID, bidID, decision string) error {
	if strings.TrimSpace(bidID) == "" || (decision != "accept" && decision != "decline") {
		return domain.ErrInvalidInput
	}
	return s.repository.DecideBid(ctx, sellerID, bidID, decision)
}

func (s *BuyerService) ListOrders(ctx context.Context, buyerID string) ([]domain.Order, error) {
	return s.repository.ListOrders(ctx, buyerID)
}

func (s *BuyerService) CreateOrder(ctx context.Context, buyerID string, input domain.CreateOrder) (domain.Order, error) {
	if err := domain.ValidateCreateOrder(input); err != nil {
		return domain.Order{}, err
	}
	return s.repository.CreateOrder(ctx, buyerID, input)
}

func (s *BuyerService) CancelOrder(ctx context.Context, buyerID, orderID string) error {
	if strings.TrimSpace(orderID) == "" {
		return domain.ErrInvalidInput
	}
	return s.repository.CancelOrder(ctx, buyerID, orderID)
}

func (s *BuyerService) CreateReview(
	ctx context.Context,
	buyerID,
	orderID string,
	rating int,
	comment string,
) error {
	comment = strings.TrimSpace(comment)
	if strings.TrimSpace(orderID) == "" || rating < 1 || rating > 5 || len([]rune(comment)) > 2000 {
		return domain.ErrInvalidInput
	}
	return s.repository.CreateReview(ctx, buyerID, orderID, rating, comment)
}
