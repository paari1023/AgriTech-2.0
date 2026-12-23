package application

import (
	"context"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/modules/payment/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type AuditorLedgerService struct {
	repository ports.AuditorLedgerRepository
	actors     sharedports.ActorDirectory
}

func NewAuditorLedgerService(
	repository ports.AuditorLedgerRepository,
	actors sharedports.ActorDirectory,
) *AuditorLedgerService {
	return &AuditorLedgerService{repository: repository, actors: actors}
}

func (s *AuditorLedgerService) ListLedgerTransactions(
	ctx context.Context,
	auditorID string,
	filter ports.AuditorTransactionFilter,
) ([]domain.AuditorLedgerTransaction, int, error) {
	filter.Search = strings.TrimSpace(filter.Search)
	filter.Status = strings.ToLower(strings.TrimSpace(filter.Status))
	filter.PaymentMethod = strings.ToLower(strings.TrimSpace(filter.PaymentMethod))
	items, total, err := s.repository.ListLedgerTransactions(ctx, auditorID, filter)
	if err != nil || s.actors == nil || len(items) == 0 {
		return items, total, err
	}
	userIDs := make([]string, 0, len(items)*2)
	for _, tx := range items {
		if tx.PayerID != "" {
			userIDs = append(userIDs, tx.PayerID)
		}
		if tx.PayeeID != "" {
			userIDs = append(userIDs, tx.PayeeID)
		}
	}
	if summaries, resolveErr := s.actors.ResolveActors(ctx, auditorID, userIDs); resolveErr == nil {
		for i := range items {
			if payer, ok := summaries[items[i].PayerID]; ok {
				items[i].PayerName = payer.DisplayName
			}
			if payee, ok := summaries[items[i].PayeeID]; ok {
				items[i].PayeeName = payee.DisplayName
			}
		}
	}
	return items, total, nil
}

func (s *AuditorLedgerService) GetAuditorLedgerSummary(
	ctx context.Context,
	principalID string,
) (sharedports.PaymentLedgerSummary, error) {
	return s.repository.GetLedgerSummary(ctx, principalID)
}

var _ sharedports.PaymentLedgerSummaryReader = (*AuditorLedgerService)(nil)
