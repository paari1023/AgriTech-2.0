package application

import (
	"context"
	"fmt"
	"sort"

	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type FieldLandGovernanceService struct {
	repo         ports.FieldLandRepository
	actors       sharedports.ActorDirectory
	cropland     sharedports.CroplandVerificationReader
	deedVerifier sharedports.DeedRegistryVerifier
	auditor      sharedports.AuditRecorder
}

func NewFieldLandGovernanceService(
	repo ports.FieldLandRepository,
	actors sharedports.ActorDirectory,
	cropland sharedports.CroplandVerificationReader,
	deedVerifier sharedports.DeedRegistryVerifier,
	auditor sharedports.AuditRecorder,
) *FieldLandGovernanceService {
	return &FieldLandGovernanceService{
		repo:         repo,
		actors:       actors,
		cropland:     cropland,
		deedVerifier: deedVerifier,
		auditor:      auditor,
	}
}

func (s *FieldLandGovernanceService) GetAgricultureOverview(
	ctx context.Context,
	actorID string,
	roles []string,
) (domain.AgricultureOfficerOverview, error) {
	counts, err := s.repo.GetAgriGovernanceCounts(ctx, actorID)
	if err != nil {
		return domain.AgricultureOfficerOverview{}, err
	}
	overview := domain.AgricultureOfficerOverview{
		AssignedFarmers:      counts.AssignedFarmers,
		AwaitingVerification: counts.AwaitingVerification,
		UpcomingInspections:  counts.UpcomingInspections,
		PendingRequests:      counts.PendingRequests,
	}
	if s.cropland != nil {
		if summary, cerr := s.cropland.GetCroplandVerificationSummary(ctx, actorID, roles); cerr == nil {
			overview.ActiveCultivations = summary.ActiveCultivations
			overview.ReportedCropDiseases = summary.ReportedCropDiseases
			overview.PendingPlanReviews = summary.PendingPlanReviews
		}
	}
	return overview, nil
}

func (s *FieldLandGovernanceService) ListFarmerVerifications(
	ctx context.Context,
	actorID string,
	filter ports.FarmerVerificationFilter,
) ([]domain.FarmerVerification, int64, error) {
	items, total, err := s.repo.ListFarmerVerifications(ctx, actorID, filter)
	if err != nil {
		return nil, 0, err
	}
	if s.actors != nil && len(items) > 0 {
		ids := make([]string, 0, len(items))
		for _, item := range items {
			if item.ReviewedBy != "" {
				ids = append(ids, item.ReviewedBy)
			}
		}
		if resolved, rerr := s.actors.ResolveActors(ctx, actorID, ids); rerr == nil {
			for i := range items {
				if actor, ok := resolved[items[i].ReviewedBy]; ok {
					items[i].ReviewedByName = actor.DisplayName
				}
			}
		}
	}
	return items, total, nil
}

func (s *FieldLandGovernanceService) UpdateFarmerVerification(
	ctx context.Context,
	actorID, verificationID string,
	in domain.UpdateFarmerVerificationInput,
) (domain.FarmerVerification, error) {
	if !domain.IsValidUUID(verificationID) {
		return domain.FarmerVerification{}, fmt.Errorf("%w: verification id must be a valid UUID", domain.ErrGovernanceInvalidInput)
	}
	validated, err := in.Validate()
	if err != nil {
		return domain.FarmerVerification{}, err
	}
	updated, err := s.repo.UpdateFarmerVerification(ctx, actorID, verificationID, validated)
	if err != nil {
		return domain.FarmerVerification{}, err
	}
	if s.auditor != nil {
		_ = s.auditor.RecordSubAdminAudit(
			ctx,
			actorID,
			"agriculture.farmer_verification_updated",
			"farmer_verification:"+updated.ID,
			nil,
			map[string]any{
				"verificationStatus": updated.VerificationStatus,
				"district":           updated.District,
				"assignedArea":       updated.AssignedArea,
			},
		)
	}
	return updated, nil
}

func (s *FieldLandGovernanceService) ListFieldInspections(
	ctx context.Context,
	actorID string,
	filter ports.FieldInspectionFilter,
) ([]domain.FieldInspection, int64, error) {
	items, total, err := s.repo.ListFieldInspections(ctx, actorID, filter)
	if err != nil {
		return nil, 0, err
	}
	if s.actors != nil && len(items) > 0 {
		ids := make([]string, 0, len(items))
		for _, item := range items {
			if item.InspectorID != "" {
				ids = append(ids, item.InspectorID)
			}
		}
		if resolved, rerr := s.actors.ResolveActors(ctx, actorID, ids); rerr == nil {
			for i := range items {
				if actor, ok := resolved[items[i].InspectorID]; ok {
					items[i].InspectorName = actor.DisplayName
				}
			}
		}
	}
	return items, total, nil
}

func (s *FieldLandGovernanceService) CreateFieldInspection(
	ctx context.Context,
	actorID string,
	in domain.CreateFieldInspectionInput,
) (domain.FieldInspection, error) {
	validated, err := in.Validate()
	if err != nil {
		return domain.FieldInspection{}, err
	}
	created, err := s.repo.CreateFieldInspection(ctx, actorID, validated)
	if err != nil {
		return domain.FieldInspection{}, err
	}
	if s.auditor != nil {
		_ = s.auditor.RecordSubAdminAudit(
			ctx,
			actorID,
			"agriculture.field_inspection_scheduled",
			"field_inspection:"+created.ID,
			nil,
			map[string]any{
				"plotLabel":      created.PlotLabel,
				"district":       created.District,
				"inspectionType": created.InspectionType,
				"scheduledDate":  created.ScheduledDate,
			},
		)
	}
	return created, nil
}

func (s *FieldLandGovernanceService) UpdateFieldInspection(
	ctx context.Context,
	actorID, inspectionID string,
	in domain.UpdateFieldInspectionInput,
) (domain.FieldInspection, error) {
	if !domain.IsValidUUID(inspectionID) {
		return domain.FieldInspection{}, fmt.Errorf("%w: inspection id must be a valid UUID", domain.ErrGovernanceInvalidInput)
	}
	validated, err := in.Validate()
	if err != nil {
		return domain.FieldInspection{}, err
	}
	updated, err := s.repo.UpdateFieldInspection(ctx, actorID, inspectionID, validated)
	if err != nil {
		return domain.FieldInspection{}, err
	}
	if s.auditor != nil {
		_ = s.auditor.RecordSubAdminAudit(
			ctx,
			actorID,
			"agriculture.field_inspection_updated",
			"field_inspection:"+updated.ID,
			nil,
			map[string]any{
				"inspectionStatus": updated.InspectionStatus,
				"evidenceCount":    len(updated.EvidenceRefs),
			},
		)
	}
	return updated, nil
}

func (s *FieldLandGovernanceService) ListAssistanceRequests(
	ctx context.Context,
	actorID string,
	filter ports.AssistanceRequestFilter,
) ([]domain.AssistanceRequest, int64, error) {
	items, total, err := s.repo.ListAssistanceRequests(ctx, actorID, filter)
	if err != nil {
		return nil, 0, err
	}
	if s.actors != nil && len(items) > 0 {
		ids := make([]string, 0, len(items))
		for _, item := range items {
			if item.ReviewedBy != "" {
				ids = append(ids, item.ReviewedBy)
			}
		}
		if resolved, rerr := s.actors.ResolveActors(ctx, actorID, ids); rerr == nil {
			for i := range items {
				if actor, ok := resolved[items[i].ReviewedBy]; ok {
					items[i].ReviewedByName = actor.DisplayName
				}
			}
		}
	}
	return items, total, nil
}

func (s *FieldLandGovernanceService) UpdateAssistanceRequest(
	ctx context.Context,
	actorID, requestID string,
	in domain.UpdateAssistanceRequestInput,
) (domain.AssistanceRequest, error) {
	if !domain.IsValidUUID(requestID) {
		return domain.AssistanceRequest{}, fmt.Errorf("%w: request id must be a valid UUID", domain.ErrGovernanceInvalidInput)
	}
	validated, err := in.Validate()
	if err != nil {
		return domain.AssistanceRequest{}, err
	}
	updated, err := s.repo.UpdateAssistanceRequest(ctx, actorID, requestID, validated)
	if err != nil {
		return domain.AssistanceRequest{}, err
	}
	if s.auditor != nil {
		_ = s.auditor.RecordSubAdminAudit(
			ctx,
			actorID,
			"agriculture.assistance_request_updated",
			"assistance_request:"+updated.ID,
			nil,
			map[string]any{
				"requestStatus":  updated.RequestStatus,
				"assistanceType": updated.AssistanceType,
				"district":       updated.District,
			},
		)
	}
	return updated, nil
}

func (s *FieldLandGovernanceService) ListDistrictReports(
	ctx context.Context,
	actorID string,
	roles []string,
) ([]domain.DistrictReportRow, error) {
	govStats, err := s.repo.ListDistrictGovernanceStats(ctx, actorID)
	if err != nil {
		return nil, err
	}
	merged := make(map[string]*domain.DistrictReportRow)
	ensure := func(district string) *domain.DistrictReportRow {
		row, ok := merged[district]
		if !ok {
			row = &domain.DistrictReportRow{District: district}
			merged[district] = row
		}
		return row
	}
	for _, g := range govStats {
		row := ensure(g.District)
		row.VerifiedFarmers = g.VerifiedFarmers
		row.PendingFarmers = g.PendingFarmers
		row.CompletedInspections = g.CompletedInspections
		row.ApprovedAssistanceLKR = g.ApprovedAssistanceLKR
	}
	if s.cropland != nil {
		if summary, cerr := s.cropland.GetCroplandVerificationSummary(ctx, actorID, roles); cerr == nil {
			for _, c := range summary.DistrictBreakdown {
				row := ensure(c.District)
				row.RegisteredPlots = c.PlotCount
				row.VerifiedPlots = c.VerifiedPlots
				row.ActiveCultivations = c.ActiveCultivations
				row.ReportedDiseases = c.ReportedDiseases
			}
		}
	}
	rows := make([]domain.DistrictReportRow, 0, len(merged))
	for _, row := range merged {
		rows = append(rows, *row)
	}
	sort.Slice(rows, func(i, j int) bool {
		return rows[i].District < rows[j].District
	})
	return rows, nil
}

func (s *FieldLandGovernanceService) GetLandRegistryOverview(
	ctx context.Context,
	actorID string,
	roles []string,
) (domain.LandRegistryOverview, error) {
	counts, err := s.repo.GetLandGovernanceCounts(ctx, actorID)
	if err != nil {
		return domain.LandRegistryOverview{}, err
	}
	overview := domain.LandRegistryOverview{
		PendingVerifications:       counts.PendingVerifications,
		VerifiedLands:              counts.VerifiedLands,
		RejectedLands:              counts.RejectedLands,
		InfoRequestedVerifications: counts.InfoRequestedVerifications,
		PendingTransfers:           counts.PendingTransfers,
		ActiveDisputes:             counts.ActiveDisputes,
	}
	if s.cropland != nil {
		if summary, cerr := s.cropland.GetCroplandVerificationSummary(ctx, actorID, roles); cerr == nil {
			if summary.PendingLandVerifications > overview.PendingVerifications {
				overview.PendingVerifications = summary.PendingLandVerifications
			}
			if summary.VerifiedLandPlots > overview.VerifiedLands {
				overview.VerifiedLands = summary.VerifiedLandPlots
			}
			if summary.RejectedLandPlots > overview.RejectedLands {
				overview.RejectedLands = summary.RejectedLandPlots
			}
			if summary.InfoRequestedLandPlots > overview.InfoRequestedVerifications {
				overview.InfoRequestedVerifications = summary.InfoRequestedLandPlots
			}
		}
	}
	return overview, nil
}

func (s *FieldLandGovernanceService) ListLandVerifications(
	ctx context.Context,
	actorID string,
	filter ports.LandVerificationFilter,
) ([]domain.LandVerificationRecord, int64, error) {
	items, total, err := s.repo.ListLandVerifications(ctx, actorID, filter)
	if err != nil {
		return nil, 0, err
	}
	if s.actors != nil && len(items) > 0 {
		ids := make([]string, 0, len(items))
		for _, item := range items {
			if item.VerifiedBy != "" {
				ids = append(ids, item.VerifiedBy)
			}
		}
		if resolved, rerr := s.actors.ResolveActors(ctx, actorID, ids); rerr == nil {
			for i := range items {
				if actor, ok := resolved[items[i].VerifiedBy]; ok {
					items[i].VerifiedByName = actor.DisplayName
				}
			}
		}
	}
	return items, total, nil
}

func (s *FieldLandGovernanceService) RecordLandVerification(
	ctx context.Context,
	actorID string,
	in domain.RecordLandVerificationInput,
) (domain.LandVerificationRecord, error) {
	validated, err := in.Validate()
	if err != nil {
		return domain.LandVerificationRecord{}, err
	}
	registryRef := ""
	if s.deedVerifier != nil {
		res, verr := s.deedVerifier.VerifyDeedRecord(ctx, sharedports.DeedRegistryCheckRequest{
			PlotID:           validated.PlotID,
			DeedNumber:       validated.DeedNumber,
			ExtentAcres:      validated.ExtentAcres,
			BoundaryVerified: validated.BoundaryVerified,
			Decision:         validated.DecisionStatus,
		})
		if verr != nil {
			return domain.LandVerificationRecord{}, verr
		}
		registryRef = res.RegistryReference
	}
	record, err := s.repo.RecordLandVerification(ctx, actorID, registryRef, validated)
	if err != nil {
		return domain.LandVerificationRecord{}, err
	}
	if s.auditor != nil {
		_ = s.auditor.RecordSubAdminAudit(
			ctx,
			actorID,
			"land_registry.deed_verification_recorded",
			"land_plot:"+record.PlotID,
			nil,
			map[string]any{
				"decisionStatus":    record.DecisionStatus,
				"deedNumber":        record.DeedNumber,
				"registryReference": record.RegistryReference,
				"boundaryVerified":  record.BoundaryVerified,
			},
		)
	}
	return record, nil
}

func (s *FieldLandGovernanceService) ListLandTransfers(
	ctx context.Context,
	actorID string,
	filter ports.LandTransferFilter,
) ([]domain.LandOwnershipTransfer, int64, error) {
	items, total, err := s.repo.ListLandTransfers(ctx, actorID, filter)
	if err != nil {
		return nil, 0, err
	}
	if s.actors != nil && len(items) > 0 {
		ids := make([]string, 0, len(items))
		for _, item := range items {
			if item.ReviewedBy != "" {
				ids = append(ids, item.ReviewedBy)
			}
		}
		if resolved, rerr := s.actors.ResolveActors(ctx, actorID, ids); rerr == nil {
			for i := range items {
				if actor, ok := resolved[items[i].ReviewedBy]; ok {
					items[i].ReviewedByName = actor.DisplayName
				}
			}
		}
	}
	return items, total, nil
}

func (s *FieldLandGovernanceService) UpdateLandTransfer(
	ctx context.Context,
	actorID, transferID string,
	in domain.UpdateLandTransferInput,
) (domain.LandOwnershipTransfer, error) {
	if !domain.IsValidUUID(transferID) {
		return domain.LandOwnershipTransfer{}, fmt.Errorf("%w: transfer id must be a valid UUID", domain.ErrGovernanceInvalidInput)
	}
	validated, err := in.Validate()
	if err != nil {
		return domain.LandOwnershipTransfer{}, err
	}
	updated, err := s.repo.UpdateLandTransfer(ctx, actorID, transferID, validated)
	if err != nil {
		return domain.LandOwnershipTransfer{}, err
	}
	if s.auditor != nil {
		_ = s.auditor.RecordSubAdminAudit(
			ctx,
			actorID,
			"land_registry.transfer_updated",
			"land_transfer:"+updated.ID,
			nil,
			map[string]any{
				"transferStatus": updated.TransferStatus,
				"disputeFlag":    updated.DisputeFlag,
				"plotId":         updated.PlotID,
			},
		)
	}
	return updated, nil
}
