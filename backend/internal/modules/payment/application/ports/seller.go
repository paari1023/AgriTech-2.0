package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/payment/domain"
)

type SellerRepository interface {
	ListSellerTransactions(context.Context, string) ([]domain.SellerTransaction, error)
}
