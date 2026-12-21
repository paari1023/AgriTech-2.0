package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
)

type BuyerRepository interface {
	ListDemandThresholds(context.Context, string) ([]domain.BuyerDemandThreshold, error)
	ListBuyerDisputes(context.Context, string) ([]domain.BuyerDispute, error)
	CreateBuyerDispute(context.Context, string, domain.CreateBuyerDispute) (domain.BuyerDispute, error)
}
