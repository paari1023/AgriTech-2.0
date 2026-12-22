package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/market/domain"
)

type BuyerRepository interface {
	ListListings(context.Context, string, domain.ListingFilter) (domain.ListingPage, error)
	GetListing(context.Context, string, string) (domain.Listing, error)
	ListPriceHistory(context.Context, string) ([]domain.BuyerPriceRecord, error)
	ListBids(context.Context, string) ([]domain.Bid, error)
	CreateBid(context.Context, string, domain.CreateBid) (domain.Bid, error)
	UpdateBid(context.Context, string, string, domain.UpdateBid) (domain.Bid, error)
	WithdrawBid(context.Context, string, string) error
	DecideBid(context.Context, string, string, string) error
	ListOrders(context.Context, string) ([]domain.Order, error)
	CreateOrder(context.Context, string, domain.CreateOrder) (domain.Order, error)
	CancelOrder(context.Context, string, string) error
	CreateReview(context.Context, string, string, int, string) error
}
