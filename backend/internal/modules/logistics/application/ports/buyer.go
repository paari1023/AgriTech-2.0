package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
)

type BuyerRepository interface {
	ListDeliveries(context.Context, string) ([]domain.BuyerDelivery, error)
	RequestDelivery(context.Context, string, domain.RequestBuyerDelivery) (domain.BuyerDelivery, error)
	CancelDelivery(context.Context, string, string) error
}
