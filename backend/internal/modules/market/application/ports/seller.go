package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/market/domain"
)

type SellerRepository interface {
	ListListings(context.Context, string) ([]domain.SellerListing, error)
	CreateListing(context.Context, string, domain.CreateSellerListing) (domain.SellerListing, error)
	UpdateListing(context.Context, string, string, domain.UpdateSellerListing) (domain.SellerListing, error)
	DeleteListing(context.Context, string, string) error
	ListBids(context.Context, string) ([]domain.SellerBid, error)
	ListOrders(context.Context, string) ([]domain.SellerOrder, error)
	UpdateOrderStatus(context.Context, string, string, string, string) (domain.SellerOrder, error)
	ListReviews(context.Context, string) (domain.SellerReviewsSummary, error)
}
