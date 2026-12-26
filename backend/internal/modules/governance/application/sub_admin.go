package application

import (
	"context"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type SubAdminGovernanceService struct {
	repository    ports.SubAdminGovernanceRepository
	actors        sharedports.ActorDirectory
	marketPrices  sharedports.MarketPriceSummaryReader
	paymentLedger sharedports.PaymentLedgerSummaryReader
}

func NewSubAdminGovernanceService(
	repository ports.SubAdminGovernanceRepository,
	actors sharedports.ActorDirectory,
	marketPrices sharedports.MarketPriceSummaryReader,
	paymentLedger sharedports.PaymentLedgerSummaryReader,
) *SubAdminGovernanceService {
	return &SubAdminGovernanceService{
		repository:    repository,
		actors:        actors,
		marketPrices:  marketPrices,
		paymentLedger: paymentLedger,
	}
}

func (s *SubAdminGovernanceService) RecordSubAdminAudit(
	ctx context.Context,
	actorID, actionType, entityReference string,
	oldValue, newValue map[string]any,
) error {
	return s.repository.RecordSubAdminAudit(ctx, actorID, actionType, entityReference, oldValue, newValue)
}

func (s *SubAdminGovernanceService) GetConsumerAffairsOverview(
	ctx context.Context,
	officerID string,
) (domain.ConsumerAffairsOverview, error) {
	counts, err := s.repository.GetConsumerAffairsCounts(ctx, officerID)
	if err != nil {
		return domain.ConsumerAffairsOverview{}, err
	}
	overview := domain.ConsumerAffairsOverview{
		OpenDisputes:           counts.OpenDisputes,
		UnderReviewDisputes:    counts.UnderReviewDisputes,
		ResolvedDisputes:       counts.ResolvedDisputes,
		ActiveDemandThresholds: counts.ActiveDemandThresholds,
	}
	if s.marketPrices != nil {
		if priceSummary, priceErr := s.marketPrices.GetPriceRecordsSummary(ctx, officerID); priceErr == nil {
			overview.MonitoredPriceRecords = priceSummary.TotalPriceRecords
			overview.ActivePriceOverrides = priceSummary.ActivePriceOverrides
		}
	}
	return overview, nil
}

func (s *SubAdminGovernanceService) ListDemandThresholds(
	ctx context.Context,
	actorID string,
	filter ports.DemandThresholdFilter,
) ([]domain.DemandThresholdRecord, int, error) {
	filter.Search = strings.TrimSpace(filter.Search)
	filter.Region = strings.TrimSpace(filter.Region)
	items, total, err := s.repository.ListDemandThresholdsPage(ctx, actorID, filter)
	if err != nil || s.actors == nil || len(items) == 0 {
		return items, total, err
	}
	ids := make([]string, 0, len(items))
	for _, item := range items {
		if item.SetBy != "" {
			ids = append(ids, item.SetBy)
		}
	}
	if summaries, resolveErr := s.actors.ResolveActors(ctx, actorID, ids); resolveErr == nil {
		for i := range items {
			if actor, ok := summaries[items[i].SetBy]; ok {
				items[i].SetByName = actor.DisplayName
			}
		}
	}
	return items, total, nil
}

func (s *SubAdminGovernanceService) CreateDemandThreshold(
	ctx context.Context,
	officerID string,
	input domain.CreateDemandThresholdInput,
) (domain.DemandThresholdRecord, error) {
	validated, err := domain.ValidateCreateDemandThreshold(input)
	if err != nil {
		return domain.DemandThresholdRecord{}, err
	}
	return s.repository.CreateDemandThreshold(ctx, officerID, validated)
}

func (s *SubAdminGovernanceService) ListDisputes(
	ctx context.Context,
	actorID string,
	filter ports.DisputeQueueFilter,
) ([]domain.GovernanceDisputeRecord, int, error) {
	filter.Search = strings.TrimSpace(filter.Search)
	filter.Status = strings.ToLower(strings.TrimSpace(filter.Status))
	filter.DisputeType = strings.TrimSpace(filter.DisputeType)
	items, total, err := s.repository.ListDisputesPage(ctx, actorID, filter)
	if err != nil || s.actors == nil || len(items) == 0 {
		return items, total, err
	}
	ids := make([]string, 0, len(items)*2)
	for _, item := range items {
		if item.RaisedBy != "" {
			ids = append(ids, item.RaisedBy)
		}
		if item.AssignedTo != "" {
			ids = append(ids, item.AssignedTo)
		}
	}
	if summaries, resolveErr := s.actors.ResolveActors(ctx, actorID, ids); resolveErr == nil {
		for i := range items {
			if actor, ok := summaries[items[i].RaisedBy]; ok {
				items[i].RaisedByName = actor.DisplayName
			}
			if actor, ok := summaries[items[i].AssignedTo]; ok {
				items[i].AssignedToName = actor.DisplayName
			}
		}
	}
	return items, total, nil
}

func (s *SubAdminGovernanceService) ResolveDispute(
	ctx context.Context,
	officerID string,
	input domain.ResolveDisputeInput,
) (domain.GovernanceDisputeRecord, error) {
	validated, err := domain.ValidateResolveDispute(input)
	if err != nil {
		return domain.GovernanceDisputeRecord{}, err
	}
	return s.repository.UpdateDisputeResolution(ctx, officerID, validated)
}

func (s *SubAdminGovernanceService) GetAuditorOverview(
	ctx context.Context,
	auditorID string,
) (domain.AuditorOverview, error) {
	counts, err := s.repository.GetAuditorCounts(ctx, auditorID)
	if err != nil {
		return domain.AuditorOverview{}, err
	}
	overview := domain.AuditorOverview{
		TotalAuditEvents: counts.TotalAuditEvents,
		AuditEvents24h:   counts.AuditEvents24h,
		OpenAnomalies:    counts.OpenAnomalies,
		PublishedReports: counts.PublishedReports,
		OpenDisputes:     counts.OpenDisputes,
	}
	if s.paymentLedger != nil {
		if ledger, ledgerErr := s.paymentLedger.GetAuditorLedgerSummary(ctx, auditorID); ledgerErr == nil {
			overview.TotalTransactions = ledger.TotalTransactions
			overview.SettledVolumeLKR = ledger.SettledVolumeLKR
			overview.HeldEscrowCount = ledger.HeldEscrowCount
			overview.PendingRefundCount = ledger.PendingRefundCount
		}
	}
	return overview, nil
}

func (s *SubAdminGovernanceService) ListAuditLogs(
	ctx context.Context,
	auditorID string,
	filter ports.AuditLogFilter,
) ([]domain.GovernanceAuditEvent, int, error) {
	filter.Search = strings.TrimSpace(filter.Search)
	filter.ActionType = strings.TrimSpace(filter.ActionType)
	items, total, err := s.repository.ListAuditLogsPage(ctx, auditorID, filter)
	if err != nil || s.actors == nil || len(items) == 0 {
		return items, total, err
	}
	ids := make([]string, 0, len(items))
	for _, item := range items {
		if item.ActorID != "" {
			ids = append(ids, item.ActorID)
		}
	}
	if summaries, resolveErr := s.actors.ResolveActors(ctx, auditorID, ids); resolveErr == nil {
		for i := range items {
			if actor, ok := summaries[items[i].ActorID]; ok {
				items[i].ActorName = actor.DisplayName
				items[i].ActorEmail = actor.Email
			}
		}
	}
	return items, total, nil
}

func (s *SubAdminGovernanceService) ListComplianceReports(
	ctx context.Context,
	auditorID string,
	filter ports.ReportFilter,
) ([]domain.ComplianceAssuranceReport, int, error) {
	filter.Search = strings.TrimSpace(filter.Search)
	filter.ReportType = strings.TrimSpace(filter.ReportType)
	filter.Status = strings.ToLower(strings.TrimSpace(filter.Status))
	items, total, err := s.repository.ListComplianceReportsPage(ctx, auditorID, filter)
	if err != nil || s.actors == nil || len(items) == 0 {
		return items, total, err
	}
	ids := make([]string, 0, len(items))
	for _, item := range items {
		if item.RequestedBy != "" {
			ids = append(ids, item.RequestedBy)
		}
	}
	if summaries, resolveErr := s.actors.ResolveActors(ctx, auditorID, ids); resolveErr == nil {
		for i := range items {
			if actor, ok := summaries[items[i].RequestedBy]; ok {
				items[i].RequesterName = actor.DisplayName
			}
		}
	}
	return items, total, nil
}

func (s *SubAdminGovernanceService) ListAnomalies(
	ctx context.Context,
	auditorID string,
	filter ports.AnomalyFilter,
) ([]domain.GovernanceAnomaly, int, error) {
	filter.Search = strings.TrimSpace(filter.Search)
	filter.Severity = strings.ToLower(strings.TrimSpace(filter.Severity))
	filter.Status = strings.ToLower(strings.TrimSpace(filter.Status))
	items, total, err := s.repository.ListAnomaliesPage(ctx, auditorID, filter)
	if err != nil || s.actors == nil || len(items) == 0 {
		return items, total, err
	}
	ids := make([]string, 0, len(items))
	for _, item := range items {
		if item.ReviewerID != "" {
			ids = append(ids, item.ReviewerID)
		}
	}
	if summaries, resolveErr := s.actors.ResolveActors(ctx, auditorID, ids); resolveErr == nil {
		for i := range items {
			if actor, ok := summaries[items[i].ReviewerID]; ok {
				items[i].ReviewerName = actor.DisplayName
			}
		}
	}
	return items, total, nil
}

var _ sharedports.AuditRecorder = (*SubAdminGovernanceService)(nil)
