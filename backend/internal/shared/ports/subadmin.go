package ports

import "context"

type ActorSummary struct {
	UserID      string
	DisplayName string
	Email       string
}

// ActorDirectory resolves basic profile display names and emails across modules
// without permitting cross-schema SQL joins outside the identity module.
type ActorDirectory interface {
	ResolveActors(ctx context.Context, principalID string, userIDs []string) (map[string]ActorSummary, error)
}

// AuditRecorder appends operational sub-admin events to governance.audit_logs
// from non-governance modules without cross-schema table access.
type AuditRecorder interface {
	RecordSubAdminAudit(
		ctx context.Context,
		actorID string,
		actionType string,
		entityReference string,
		oldValue map[string]any,
		newValue map[string]any,
	) error
}

type MarketPriceSummary struct {
	TotalPriceRecords    int64
	ActivePriceOverrides int64
}

// MarketPriceSummaryReader exposes read-only price regulation counts from the
// market module to the governance Consumer Affairs overview endpoint.
type MarketPriceSummaryReader interface {
	GetPriceRecordsSummary(ctx context.Context, principalID string) (MarketPriceSummary, error)
}

type PaymentLedgerSummary struct {
	TotalTransactions  int64
	SettledVolumeLKR   float64
	HeldEscrowCount    int64
	PendingRefundCount int64
}

// PaymentLedgerSummaryReader exposes read-only ledger assurance counts from the
// payment module to the governance Auditor overview endpoint.
type PaymentLedgerSummaryReader interface {
	GetAuditorLedgerSummary(ctx context.Context, principalID string) (PaymentLedgerSummary, error)
}
