package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/market/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type PriceRecordFilter struct {
	Search         string
	Region         string
	OverriddenOnly *bool
	SortColumn     string
	SortDesc       bool
	Limit          int
	Offset         int
}

type ConsumerAffairsMarketRepository interface {
	ListPriceRecords(ctx context.Context, officerID string, filter PriceRecordFilter) ([]domain.RegulatedPriceRecord, int, error)
	CreatePriceRecord(ctx context.Context, officerID string, input domain.CreatePriceRecordInput) (domain.RegulatedPriceRecord, error)
	UpdatePriceRecord(ctx context.Context, officerID string, input domain.UpdatePriceRecordInput) (domain.RegulatedPriceRecord, error)
	CountPriceRecordsSummary(ctx context.Context, officerID string) (sharedports.MarketPriceSummary, error)
}
