package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/payment/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type AuditorTransactionFilter struct {
	Search        string
	Status        string
	PaymentMethod string
	SortColumn    string
	SortDesc      bool
	Limit         int
	Offset        int
}

type AuditorLedgerRepository interface {
	ListLedgerTransactions(ctx context.Context, auditorID string, filter AuditorTransactionFilter) ([]domain.AuditorLedgerTransaction, int, error)
	GetLedgerSummary(ctx context.Context, auditorID string) (sharedports.PaymentLedgerSummary, error)
}
