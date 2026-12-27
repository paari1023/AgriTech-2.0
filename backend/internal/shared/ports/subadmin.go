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

type DistrictCroplandStat struct {
	District           string
	PlotCount          int64
	VerifiedPlots      int64
	ActiveCultivations int64
	ReportedDiseases   int64
}

type CroplandOverviewSummary struct {
	TotalPlots               int64
	ActiveCultivations       int64
	PendingPlanReviews       int64
	ReportedCropDiseases     int64
	PendingLandVerifications int64
	VerifiedLandPlots        int64
	RejectedLandPlots        int64
	InfoRequestedLandPlots   int64
	DistrictBreakdown        []DistrictCroplandStat
}

// CroplandVerificationReader exposes read-only cropland cultivation, disease,
// and land verification summaries from the cropland module to governance
// portals without cross-schema SQL queries.
type CroplandVerificationReader interface {
	GetCroplandVerificationSummary(ctx context.Context, principalID string, roles []string) (CroplandOverviewSummary, error)
}

type DeedRegistryCheckRequest struct {
	PlotID           string
	DeedNumber       string
	ExtentAcres      float64
	BoundaryVerified bool
	Decision         string
}

type DeedRegistryCheckResult struct {
	RegistryReference string
	Matched           bool
	Summary           string
}

// DeedRegistryVerifier is an outbound port for institutional Land Registry
// deed/extent/boundary verification (backed by a deterministic simulated adapter
// until external government registry APIs are integrated).
type DeedRegistryVerifier interface {
	VerifyDeedRecord(ctx context.Context, req DeedRegistryCheckRequest) (DeedRegistryCheckResult, error)
}

type CreditRiskRequest struct {
	ApplicationID      string
	ApplicantUserID    string
	RequestedAmountLKR float64
	MaxPlanAmountLKR   float64
	TenureMonths       int
	DocumentsVerified  bool
	VerifiedLandCount  int
	ActiveConsentCount int
	District           string
}

type CreditRiskEvaluation struct {
	ScoreValue        float64
	ScoreBand         string
	RecommendedAction string
	BasisSummary      string
	ModelVersion      string
	HumanDecisionNote string
}

// CreditRiskAssessor is a Go backend outbound port for AI Credit Assessment
// decision support (stubbed until Phase 7 live AI integration). The bank
// officer always makes the final loan approval or rejection decision.
type CreditRiskAssessor interface {
	EvaluateCreditRisk(ctx context.Context, req CreditRiskRequest) (CreditRiskEvaluation, error)
}
