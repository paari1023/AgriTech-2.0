package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/payment/domain"
)

type BuyerRepository interface {
	ListBuyerTransactions(context.Context, string) ([]domain.BuyerTransaction, error)
}
