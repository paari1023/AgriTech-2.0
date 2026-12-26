package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
)

type DemandThresholdFilter struct {
	Search     string
	Region     string
	SortColumn string
	SortDesc   bool
	Limit      int
	Offset     int
}

type DisputeQueueFilter struct {
	Search      string
	Status      string
	DisputeType string
	SortColumn  string
	SortDesc    bool
	Limit       int
	Offset      int
}

type AuditLogFilter struct {
	Search     string
	ActionType string
	SortColumn string
	SortDesc   bool
	Limit      int
	Offset     int
}

type ReportFilter struct {
	Search     string
	ReportType string
	Status     string
	SortColumn string
	SortDesc   bool
	Limit      int
	Offset     int
}

type AnomalyFilter struct {
	Search     string
	Severity   string
	Status     string
	SortColumn string
	SortDesc   bool
	Limit      int
	Offset     int
}

type GovernanceSubAdminCounts struct {
	OpenDisputes           int64
	UnderReviewDisputes    int64
	ResolvedDisputes       int64
	ActiveDemandThresholds int64
}

type AuditorGovernanceCounts struct {
	TotalAuditEvents int64
	AuditEvents24h   int64
	OpenAnomalies    int64
	PublishedReports int64
	OpenDisputes     int64
}

type SubAdminGovernanceRepository interface {
	RecordSubAdminAudit(ctx context.Context, actorID, actionType, entityRef string, oldValue, newValue map[string]any) error
	GetConsumerAffairsCounts(ctx context.Context, officerID string) (GovernanceSubAdminCounts, error)
	ListDemandThresholdsPage(ctx context.Context, actorID string, filter DemandThresholdFilter) ([]domain.DemandThresholdRecord, int, error)
	CreateDemandThreshold(ctx context.Context, officerID string, input domain.CreateDemandThresholdInput) (domain.DemandThresholdRecord, error)
	ListDisputesPage(ctx context.Context, actorID string, filter DisputeQueueFilter) ([]domain.GovernanceDisputeRecord, int, error)
	UpdateDisputeResolution(ctx context.Context, officerID string, input domain.ResolveDisputeInput) (domain.GovernanceDisputeRecord, error)
	GetAuditorCounts(ctx context.Context, auditorID string) (AuditorGovernanceCounts, error)
	ListAuditLogsPage(ctx context.Context, auditorID string, filter AuditLogFilter) ([]domain.GovernanceAuditEvent, int, error)
	ListComplianceReportsPage(ctx context.Context, auditorID string, filter ReportFilter) ([]domain.ComplianceAssuranceReport, int, error)
	ListAnomaliesPage(ctx context.Context, auditorID string, filter AnomalyFilter) ([]domain.GovernanceAnomaly, int, error)
}
