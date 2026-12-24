package application

import (
	"context"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/modules/market/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type ConsumerAffairsService struct {
	repository ports.ConsumerAffairsMarketRepository
	actors     sharedports.ActorDirectory
	auditor    sharedports.AuditRecorder
}

func NewConsumerAffairsService(
	repository ports.ConsumerAffairsMarketRepository,
	actors sharedports.ActorDirectory,
	auditor sharedports.AuditRecorder,
) *ConsumerAffairsService {
	return &ConsumerAffairsService{
		repository: repository,
		actors:     actors,
		auditor:    auditor,
	}
}

func (s *ConsumerAffairsService) SetAuditRecorder(auditor sharedports.AuditRecorder) {
	s.auditor = auditor
}

func (s *ConsumerAffairsService) ListPriceRecords(
	ctx context.Context,
	officerID string,
	filter ports.PriceRecordFilter,
) ([]domain.RegulatedPriceRecord, int, error) {
	filter.Search = strings.TrimSpace(filter.Search)
	filter.Region = strings.TrimSpace(filter.Region)
	records, total, err := s.repository.ListPriceRecords(ctx, officerID, filter)
	if err != nil || s.actors == nil || len(records) == 0 {
		return records, total, err
	}
	ids := make([]string, 0, len(records))
	for _, item := range records {
		if item.OverriddenBy != "" {
			ids = append(ids, item.OverriddenBy)
		}
	}
	if len(ids) == 0 {
		return records, total, nil
	}
	if summaries, resolveErr := s.actors.ResolveActors(ctx, officerID, ids); resolveErr == nil {
		for i := range records {
			if actor, ok := summaries[records[i].OverriddenBy]; ok {
				records[i].OverriddenName = actor.DisplayName
			}
		}
	}
	return records, total, nil
}

func (s *ConsumerAffairsService) CreatePriceRecord(
	ctx context.Context,
	officerID string,
	input domain.CreatePriceRecordInput,
) (domain.RegulatedPriceRecord, error) {
	validated, err := domain.ValidateCreatePriceRecord(input)
	if err != nil {
		return domain.RegulatedPriceRecord{}, err
	}
	created, err := s.repository.CreatePriceRecord(ctx, officerID, validated)
	if err != nil {
		return domain.RegulatedPriceRecord{}, err
	}
	if s.auditor != nil {
		_ = s.auditor.RecordSubAdminAudit(
			ctx,
			officerID,
			"market.price_record_created",
			"price_record:"+created.ID,
			nil,
			map[string]any{
				"cropType":     created.CropType,
				"region":       created.Region,
				"fairPrice":    created.FairPrice,
				"isOverridden": created.IsOverridden,
			},
		)
	}
	return created, nil
}

func (s *ConsumerAffairsService) UpdatePriceRecord(
	ctx context.Context,
	officerID string,
	input domain.UpdatePriceRecordInput,
) (domain.RegulatedPriceRecord, error) {
	validated, err := domain.ValidateUpdatePriceRecord(input)
	if err != nil {
		return domain.RegulatedPriceRecord{}, err
	}
	updated, err := s.repository.UpdatePriceRecord(ctx, officerID, validated)
	if err != nil {
		return domain.RegulatedPriceRecord{}, err
	}
	if s.auditor != nil {
		action := "market.price_record_updated"
		if updated.IsOverridden {
			action = "market.price_overridden"
		}
		details := map[string]any{
			"cropType":     updated.CropType,
			"region":       updated.Region,
			"fairPrice":    updated.FairPrice,
			"isOverridden": updated.IsOverridden,
		}
		if updated.OverridePrice != nil {
			details["overridePrice"] = *updated.OverridePrice
		}
		if updated.OverrideReason != "" {
			details["overrideReason"] = updated.OverrideReason
		}
		_ = s.auditor.RecordSubAdminAudit(
			ctx,
			officerID,
			action,
			"price_record:"+updated.ID,
			nil,
			details,
		)
	}
	return updated, nil
}

func (s *ConsumerAffairsService) GetPriceRecordsSummary(
	ctx context.Context,
	principalID string,
) (sharedports.MarketPriceSummary, error) {
	return s.repository.CountPriceRecordsSummary(ctx, principalID)
}

var _ sharedports.MarketPriceSummaryReader = (*ConsumerAffairsService)(nil)
