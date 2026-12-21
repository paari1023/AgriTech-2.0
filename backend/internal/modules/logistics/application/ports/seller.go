package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
)

type SellerRepository interface {
	ListDeliveries(context.Context, string) ([]domain.SellerDelivery, error)
	RequestDelivery(context.Context, string, string, domain.RequestSellerDelivery) (domain.SellerDelivery, error)
	UpdateDeliveryStatus(context.Context, string, string, string, string) (domain.SellerDelivery, error)
}
