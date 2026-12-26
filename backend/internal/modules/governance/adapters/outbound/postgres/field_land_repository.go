package postgres

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
)

type FieldLandRepository struct {
	*SubAdminRepository
}

func NewFieldLandRepository(pool *database.Pool) *FieldLandRepository {
	return &FieldLandRepository{SubAdminRepository: NewSubAdminRepository(pool)}
}

var (
	allowedFarmerVerifSort = map[string]string{
		"created_at":          "created_at",
		"farmer_name":         "farmer_name",
		"district":            "district",
		"verification_status": "verification_status",
	}
	allowedInspectionSort = map[string]string{
		"scheduled_date":    "scheduled_date",
		"inspection_status": "inspection_status",
		"district":          "district",
	}
	allowedAssistanceSort = map[string]string{
		"created_at":          "created_at",
		"request_status":      "request_status",
		"estimated_value_lkr": "estimated_value_lkr",
		"district":            "district",
	}
	allowedLandVerifSort = map[string]string{
		"verified_at":     "verified_at",
		"decision_status": "decision_status",
		"district":        "district",
	}
	allowedLandTransferSort = map[string]string{
		"created_at":      "created_at",
		"transfer_status": "transfer_status",
		"district":        "district",
	}
)

func normalizeSortDir(raw string) string {
	if strings.EqualFold(strings.TrimSpace(raw), "asc") {
		return "ASC"
	}
	return "DESC"
}

func nullableUUIDParam(raw string) any {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil
	}
	return trimmed
}

func (r *FieldLandRepository) GetAgriGovernanceCounts(ctx context.Context, actorID string) (ports.AgriGovernanceCounts, error) {
	var counts ports.AgriGovernanceCounts
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			SELECT
				(SELECT count(*) FROM governance.farmer_verifications),
				(SELECT count(*) FROM governance.farmer_verifications WHERE verification_status IN ('pending', 'info_requested')),
				(SELECT count(*) FROM governance.field_inspections WHERE inspection_status = 'scheduled' AND scheduled_date >= current_date),
				(SELECT count(*) FROM governance.assistance_requests WHERE request_status = 'pending')
		`).Scan(
			&counts.AssignedFarmers,
			&counts.AwaitingVerification,
			&counts.UpcomingInspections,
			&counts.PendingRequests,
		)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		return nil
	})
	if isGovernancePending015ReadError(err) {
		return ports.AgriGovernanceCounts{}, nil
	}
	return counts, err
}

func (r *FieldLandRepository) ListFarmerVerifications(
	ctx context.Context,
	actorID string,
	filter ports.FarmerVerificationFilter,
) ([]domain.FarmerVerification, int64, error) {
	sortCol := allowedFarmerVerifSort[filter.SortBy]
	if sortCol == "" {
		sortCol = "created_at"
	}
	sortDir := normalizeSortDir(filter.SortDir)
	searchPattern := ""
	if s := strings.TrimSpace(filter.Search); s != "" {
		searchPattern = "%" + escapeGovernanceLike(s) + "%"
	}

	var items []domain.FarmerVerification
	var total int64
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		query := fmt.Sprintf(`
			SELECT
				id::text, farmer_user_id::text, farmer_name, nic_or_reg_no, district, division,
				assigned_area, document_type, document_ref, verification_status, officer_notes,
				coalesce(reviewed_by::text, ''), reviewed_at, created_at, updated_at,
				count(*) OVER ()
			FROM governance.farmer_verifications
			WHERE ($1 = '' OR verification_status = $1)
			  AND ($2 = '' OR lower(district) = lower($2))
			  AND (
			    $3 = ''
			    OR farmer_name ILIKE $3 ESCAPE '\'
			    OR nic_or_reg_no ILIKE $3 ESCAPE '\'
			    OR district ILIKE $3 ESCAPE '\'
			    OR assigned_area ILIKE $3 ESCAPE '\'
			  )
			ORDER BY %s %s, id DESC
			LIMIT $4 OFFSET $5`, sortCol, sortDir)

		rows, err := tx.Query(ctx, query, strings.TrimSpace(filter.Status), strings.TrimSpace(filter.District), searchPattern, filter.Limit, filter.Offset)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.FarmerVerification, 0)
		for rows.Next() {
			var item domain.FarmerVerification
			if err := rows.Scan(
				&item.ID, &item.FarmerUserID, &item.FarmerName, &item.NICOrRegNo, &item.District,
				&item.Division, &item.AssignedArea, &item.DocumentType, &item.DocumentRef,
				&item.VerificationStatus, &item.OfficerNotes, &item.ReviewedBy, &item.ReviewedAt,
				&item.CreatedAt, &item.UpdatedAt, &total,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.FarmerVerification{}, 0, nil
	}
	return items, total, err
}

func (r *FieldLandRepository) UpdateFarmerVerification(
	ctx context.Context,
	actorID, verificationID string,
	in domain.UpdateFarmerVerificationInput,
) (domain.FarmerVerification, error) {
	var updated domain.FarmerVerification
	err := r.withGovernancePrincipal(ctx, actorID, false, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			UPDATE governance.farmer_verifications
			SET verification_status = $2,
				district = CASE WHEN $3 <> '' THEN $3 ELSE district END,
				division = CASE WHEN $4 <> '' THEN $4 ELSE division END,
				assigned_area = CASE WHEN $5 <> '' THEN $5 ELSE assigned_area END,
				officer_notes = $6,
				reviewed_by = $7::uuid,
				reviewed_at = now(),
				updated_at = now()
			WHERE id = $1::uuid
			RETURNING
				id::text, farmer_user_id::text, farmer_name, nic_or_reg_no, district, division,
				assigned_area, document_type, document_ref, verification_status, officer_notes,
				coalesce(reviewed_by::text, ''), reviewed_at, created_at, updated_at
		`, verificationID, in.VerificationStatus, in.District, in.Division, in.AssignedArea, in.OfficerNotes, actorID).Scan(
			&updated.ID, &updated.FarmerUserID, &updated.FarmerName, &updated.NICOrRegNo, &updated.District,
			&updated.Division, &updated.AssignedArea, &updated.DocumentType, &updated.DocumentRef,
			&updated.VerificationStatus, &updated.OfficerNotes, &updated.ReviewedBy, &updated.ReviewedAt,
			&updated.CreatedAt, &updated.UpdatedAt,
		)
		if err != nil {
			if err == pgx.ErrNoRows {
				return domain.ErrGovernanceNotFound
			}
			return mapSubAdminGovernanceError(err)
		}
		return nil
	})
	return updated, err
}

func (r *FieldLandRepository) ListFieldInspections(
	ctx context.Context,
	actorID string,
	filter ports.FieldInspectionFilter,
) ([]domain.FieldInspection, int64, error) {
	sortCol := allowedInspectionSort[filter.SortBy]
	if sortCol == "" {
		sortCol = "scheduled_date"
	}
	sortDir := normalizeSortDir(filter.SortDir)
	searchPattern := ""
	if s := strings.TrimSpace(filter.Search); s != "" {
		searchPattern = "%" + escapeGovernanceLike(s) + "%"
	}

	var items []domain.FieldInspection
	var total int64
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		query := fmt.Sprintf(`
			SELECT
				id::text, coalesce(plot_id::text, ''), coalesce(cultivation_plan_id::text, ''),
				coalesce(farmer_user_id::text, ''), plot_label, district, inspection_type,
				to_char(scheduled_date, 'YYYY-MM-DD'), completed_at, inspection_status,
				findings, evidence_refs, inspector_id::text, created_at, updated_at,
				count(*) OVER ()
			FROM governance.field_inspections
			WHERE ($1 = '' OR inspection_status = $1)
			  AND ($2 = '' OR inspection_type = $2)
			  AND ($3 = '' OR lower(district) = lower($3))
			  AND (
			    $4 = ''
			    OR plot_label ILIKE $4 ESCAPE '\'
			    OR district ILIKE $4 ESCAPE '\'
			    OR findings ILIKE $4 ESCAPE '\'
			  )
			ORDER BY %s %s, id DESC
			LIMIT $5 OFFSET $6`, sortCol, sortDir)

		rows, err := tx.Query(ctx, query,
			strings.TrimSpace(filter.Status),
			strings.TrimSpace(filter.InspectionType),
			strings.TrimSpace(filter.District),
			searchPattern,
			filter.Limit,
			filter.Offset,
		)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.FieldInspection, 0)
		for rows.Next() {
			var item domain.FieldInspection
			if err := rows.Scan(
				&item.ID, &item.PlotID, &item.CultivationPlanID, &item.FarmerUserID,
				&item.PlotLabel, &item.District, &item.InspectionType, &item.ScheduledDate,
				&item.CompletedAt, &item.InspectionStatus, &item.Findings, &item.EvidenceRefs,
				&item.InspectorID, &item.CreatedAt, &item.UpdatedAt, &total,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			if item.EvidenceRefs == nil {
				item.EvidenceRefs = []string{}
			}
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.FieldInspection{}, 0, nil
	}
	return items, total, err
}

func (r *FieldLandRepository) CreateFieldInspection(
	ctx context.Context,
	actorID string,
	in domain.CreateFieldInspectionInput,
) (domain.FieldInspection, error) {
	var created domain.FieldInspection
	err := r.withGovernancePrincipal(ctx, actorID, false, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			INSERT INTO governance.field_inspections (
				plot_id, cultivation_plan_id, farmer_user_id, plot_label, district,
				inspection_type, scheduled_date, inspection_status, findings, evidence_refs, inspector_id
			) VALUES (
				$1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7::date, 'scheduled', $8, $9, $10::uuid
			)
			RETURNING
				id::text, coalesce(plot_id::text, ''), coalesce(cultivation_plan_id::text, ''),
				coalesce(farmer_user_id::text, ''), plot_label, district, inspection_type,
				to_char(scheduled_date, 'YYYY-MM-DD'), completed_at, inspection_status,
				findings, evidence_refs, inspector_id::text, created_at, updated_at
		`,
			nullableUUIDParam(in.PlotID),
			nullableUUIDParam(in.CultivationPlanID),
			nullableUUIDParam(in.FarmerUserID),
			in.PlotLabel,
			in.District,
			in.InspectionType,
			in.ScheduledDate,
			in.Findings,
			in.EvidenceRefs,
			actorID,
		).Scan(
			&created.ID, &created.PlotID, &created.CultivationPlanID, &created.FarmerUserID,
			&created.PlotLabel, &created.District, &created.InspectionType, &created.ScheduledDate,
			&created.CompletedAt, &created.InspectionStatus, &created.Findings, &created.EvidenceRefs,
			&created.InspectorID, &created.CreatedAt, &created.UpdatedAt,
		)
		if err != nil {
			return mapSubAdminGovernanceError(err)
		}
		if created.EvidenceRefs == nil {
			created.EvidenceRefs = []string{}
		}
		return nil
	})
	return created, err
}

func (r *FieldLandRepository) UpdateFieldInspection(
	ctx context.Context,
	actorID, inspectionID string,
	in domain.UpdateFieldInspectionInput,
) (domain.FieldInspection, error) {
	var updated domain.FieldInspection
	err := r.withGovernancePrincipal(ctx, actorID, false, func(tx pgx.Tx) error {
		var completedAt any
		if in.InspectionStatus == "completed" {
			now := time.Now().UTC()
			completedAt = now
		}
		err := tx.QueryRow(ctx, `
			UPDATE governance.field_inspections
			SET inspection_status = $2,
				scheduled_date = CASE WHEN $3 <> '' THEN $3::date ELSE scheduled_date END,
				findings = $4,
				evidence_refs = $5,
				completed_at = CASE WHEN $2 = 'completed' THEN coalesce(completed_at, $6::timestamptz) ELSE completed_at END,
				updated_at = now()
			WHERE id = $1::uuid
			RETURNING
				id::text, coalesce(plot_id::text, ''), coalesce(cultivation_plan_id::text, ''),
				coalesce(farmer_user_id::text, ''), plot_label, district, inspection_type,
				to_char(scheduled_date, 'YYYY-MM-DD'), completed_at, inspection_status,
				findings, evidence_refs, inspector_id::text, created_at, updated_at
		`, inspectionID, in.InspectionStatus, in.ScheduledDate, in.Findings, in.EvidenceRefs, completedAt).Scan(
			&updated.ID, &updated.PlotID, &updated.CultivationPlanID, &updated.FarmerUserID,
			&updated.PlotLabel, &updated.District, &updated.InspectionType, &updated.ScheduledDate,
			&updated.CompletedAt, &updated.InspectionStatus, &updated.Findings, &updated.EvidenceRefs,
			&updated.InspectorID, &updated.CreatedAt, &updated.UpdatedAt,
		)
		if err != nil {
			if err == pgx.ErrNoRows {
				return domain.ErrGovernanceNotFound
			}
			return mapSubAdminGovernanceError(err)
		}
		if updated.EvidenceRefs == nil {
			updated.EvidenceRefs = []string{}
		}
		return nil
	})
	return updated, err
}

func (r *FieldLandRepository) ListAssistanceRequests(
	ctx context.Context,
	actorID string,
	filter ports.AssistanceRequestFilter,
) ([]domain.AssistanceRequest, int64, error) {
	sortCol := allowedAssistanceSort[filter.SortBy]
	if sortCol == "" {
		sortCol = "created_at"
	}
	sortDir := normalizeSortDir(filter.SortDir)
	searchPattern := ""
	if s := strings.TrimSpace(filter.Search); s != "" {
		searchPattern = "%" + escapeGovernanceLike(s) + "%"
	}

	var items []domain.AssistanceRequest
	var total int64
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		query := fmt.Sprintf(`
			SELECT
				id::text, farmer_user_id::text, farmer_name, district, assistance_type,
				crop_type, requested_qty::float8, unit, estimated_value_lkr::float8,
				request_status, justification, decision_notes, coalesce(reviewed_by::text, ''),
				reviewed_at, created_at, updated_at, count(*) OVER ()
			FROM governance.assistance_requests
			WHERE ($1 = '' OR request_status = $1)
			  AND ($2 = '' OR assistance_type = $2)
			  AND ($3 = '' OR lower(district) = lower($3))
			  AND (
			    $4 = ''
			    OR farmer_name ILIKE $4 ESCAPE '\'
			    OR crop_type ILIKE $4 ESCAPE '\'
			    OR district ILIKE $4 ESCAPE '\'
			  )
			ORDER BY %s %s, id DESC
			LIMIT $5 OFFSET $6`, sortCol, sortDir)

		rows, err := tx.Query(ctx, query,
			strings.TrimSpace(filter.Status),
			strings.TrimSpace(filter.AssistanceType),
			strings.TrimSpace(filter.District),
			searchPattern,
			filter.Limit,
			filter.Offset,
		)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.AssistanceRequest, 0)
		for rows.Next() {
			var item domain.AssistanceRequest
			if err := rows.Scan(
				&item.ID, &item.FarmerUserID, &item.FarmerName, &item.District, &item.AssistanceType,
				&item.CropType, &item.RequestedQty, &item.Unit, &item.EstimatedValueLKR,
				&item.RequestStatus, &item.Justification, &item.DecisionNotes, &item.ReviewedBy,
				&item.ReviewedAt, &item.CreatedAt, &item.UpdatedAt, &total,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.AssistanceRequest{}, 0, nil
	}
	return items, total, err
}

func (r *FieldLandRepository) UpdateAssistanceRequest(
	ctx context.Context,
	actorID, requestID string,
	in domain.UpdateAssistanceRequestInput,
) (domain.AssistanceRequest, error) {
	var updated domain.AssistanceRequest
	err := r.withGovernancePrincipal(ctx, actorID, false, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			UPDATE governance.assistance_requests
			SET request_status = $2,
				decision_notes = $3,
				reviewed_by = $4::uuid,
				reviewed_at = now(),
				updated_at = now()
			WHERE id = $1::uuid
			RETURNING
				id::text, farmer_user_id::text, farmer_name, district, assistance_type,
				crop_type, requested_qty::float8, unit, estimated_value_lkr::float8,
				request_status, justification, decision_notes, coalesce(reviewed_by::text, ''),
				reviewed_at, created_at, updated_at
		`, requestID, in.RequestStatus, in.DecisionNotes, actorID).Scan(
			&updated.ID, &updated.FarmerUserID, &updated.FarmerName, &updated.District, &updated.AssistanceType,
			&updated.CropType, &updated.RequestedQty, &updated.Unit, &updated.EstimatedValueLKR,
			&updated.RequestStatus, &updated.Justification, &updated.DecisionNotes, &updated.ReviewedBy,
			&updated.ReviewedAt, &updated.CreatedAt, &updated.UpdatedAt,
		)
		if err != nil {
			if err == pgx.ErrNoRows {
				return domain.ErrGovernanceNotFound
			}
			return mapSubAdminGovernanceError(err)
		}
		return nil
	})
	return updated, err
}

func (r *FieldLandRepository) ListDistrictGovernanceStats(ctx context.Context, actorID string) ([]ports.DistrictGovernanceAgg, error) {
	var stats []ports.DistrictGovernanceAgg
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			WITH districts AS (
				SELECT DISTINCT nullif(btrim(district), '') AS district FROM governance.farmer_verifications
				UNION
				SELECT DISTINCT nullif(btrim(district), '') AS district FROM governance.field_inspections
				UNION
				SELECT DISTINCT nullif(btrim(district), '') AS district FROM governance.assistance_requests
			)
			SELECT
				coalesce(d.district, 'Unassigned'),
				(SELECT count(*) FROM governance.farmer_verifications fv WHERE fv.district = d.district AND fv.verification_status = 'verified'),
				(SELECT count(*) FROM governance.farmer_verifications fv WHERE fv.district = d.district AND fv.verification_status IN ('pending', 'info_requested')),
				(SELECT count(*) FROM governance.field_inspections fi WHERE fi.district = d.district AND fi.inspection_status = 'completed'),
				coalesce((SELECT sum(ar.estimated_value_lkr)::float8 FROM governance.assistance_requests ar WHERE ar.district = d.district AND ar.request_status IN ('approved', 'disbursed')), 0)
			FROM districts d
			WHERE d.district IS NOT NULL
			ORDER BY d.district ASC
		`)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		stats = make([]ports.DistrictGovernanceAgg, 0)
		for rows.Next() {
			var item ports.DistrictGovernanceAgg
			if err := rows.Scan(
				&item.District,
				&item.VerifiedFarmers,
				&item.PendingFarmers,
				&item.CompletedInspections,
				&item.ApprovedAssistanceLKR,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			stats = append(stats, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []ports.DistrictGovernanceAgg{}, nil
	}
	return stats, err
}

func (r *FieldLandRepository) GetLandGovernanceCounts(ctx context.Context, actorID string) (ports.LandGovernanceCounts, error) {
	var counts ports.LandGovernanceCounts
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			WITH latest AS (
				SELECT DISTINCT ON (plot_id) plot_id, decision_status
				FROM governance.land_verification_history
				ORDER BY plot_id, verified_at DESC, id DESC
			)
			SELECT
				(SELECT count(*) FROM latest WHERE decision_status = 'pending'),
				(SELECT count(*) FROM latest WHERE decision_status = 'verified'),
				(SELECT count(*) FROM latest WHERE decision_status = 'rejected'),
				(SELECT count(*) FROM latest WHERE decision_status = 'info_requested'),
				(SELECT count(*) FROM governance.land_ownership_transfers WHERE transfer_status = 'pending'),
				(SELECT count(*) FROM governance.land_ownership_transfers WHERE dispute_flag = true)
		`).Scan(
			&counts.PendingVerifications,
			&counts.VerifiedLands,
			&counts.RejectedLands,
			&counts.InfoRequestedVerifications,
			&counts.PendingTransfers,
			&counts.ActiveDisputes,
		)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		return nil
	})
	if isGovernancePending015ReadError(err) {
		return ports.LandGovernanceCounts{}, nil
	}
	return counts, err
}

func (r *FieldLandRepository) ListLandVerifications(
	ctx context.Context,
	actorID string,
	filter ports.LandVerificationFilter,
) ([]domain.LandVerificationRecord, int64, error) {
	sortCol := allowedLandVerifSort[filter.SortBy]
	if sortCol == "" {
		sortCol = "verified_at"
	}
	sortDir := normalizeSortDir(filter.SortDir)
	searchPattern := ""
	if s := strings.TrimSpace(filter.Search); s != "" {
		searchPattern = "%" + escapeGovernanceLike(s) + "%"
	}

	var items []domain.LandVerificationRecord
	var total int64
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		query := fmt.Sprintf(`
			SELECT
				id::text, plot_id::text, plot_label, coalesce(owner_user_id::text, ''),
				owner_name, district, deed_number, extent_acres::float8, boundary_verified,
				decision_status, registry_reference, officer_notes, coalesce(verified_by::text, ''),
				verified_at, count(*) OVER ()
			FROM governance.land_verification_history
			WHERE ($1 = '' OR decision_status = $1)
			  AND ($2 = '' OR lower(district) = lower($2))
			  AND ($3 = '' OR plot_id::text = $3)
			  AND (
			    $4 = ''
			    OR plot_label ILIKE $4 ESCAPE '\'
			    OR owner_name ILIKE $4 ESCAPE '\'
			    OR deed_number ILIKE $4 ESCAPE '\'
			    OR registry_reference ILIKE $4 ESCAPE '\'
			    OR district ILIKE $4 ESCAPE '\'
			  )
			ORDER BY %s %s, id DESC
			LIMIT $5 OFFSET $6`, sortCol, sortDir)

		rows, err := tx.Query(ctx, query,
			strings.TrimSpace(filter.Status),
			strings.TrimSpace(filter.District),
			strings.TrimSpace(filter.PlotID),
			searchPattern,
			filter.Limit,
			filter.Offset,
		)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.LandVerificationRecord, 0)
		for rows.Next() {
			var item domain.LandVerificationRecord
			if err := rows.Scan(
				&item.ID, &item.PlotID, &item.PlotLabel, &item.OwnerUserID, &item.OwnerName,
				&item.District, &item.DeedNumber, &item.ExtentAcres, &item.BoundaryVerified,
				&item.DecisionStatus, &item.RegistryReference, &item.OfficerNotes,
				&item.VerifiedBy, &item.VerifiedAt, &total,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.LandVerificationRecord{}, 0, nil
	}
	return items, total, err
}

func (r *FieldLandRepository) RecordLandVerification(
	ctx context.Context,
	actorID, registryRef string,
	in domain.RecordLandVerificationInput,
) (domain.LandVerificationRecord, error) {
	var created domain.LandVerificationRecord
	err := r.withGovernancePrincipal(ctx, actorID, false, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			INSERT INTO governance.land_verification_history (
				plot_id, plot_label, owner_user_id, owner_name, district, deed_number,
				extent_acres, boundary_verified, decision_status, registry_reference,
				officer_notes, verified_by, verified_at
			) VALUES (
				$1::uuid, $2, $3::uuid, $4, $5, $6, $7, $8, $9, $10, $11, $12::uuid, now()
			)
			RETURNING
				id::text, plot_id::text, plot_label, coalesce(owner_user_id::text, ''),
				owner_name, district, deed_number, extent_acres::float8, boundary_verified,
				decision_status, registry_reference, officer_notes, coalesce(verified_by::text, ''),
				verified_at
		`,
			in.PlotID,
			in.PlotLabel,
			nullableUUIDParam(in.OwnerUserID),
			in.OwnerName,
			in.District,
			in.DeedNumber,
			in.ExtentAcres,
			in.BoundaryVerified,
			in.DecisionStatus,
			registryRef,
			in.OfficerNotes,
			actorID,
		).Scan(
			&created.ID, &created.PlotID, &created.PlotLabel, &created.OwnerUserID, &created.OwnerName,
			&created.District, &created.DeedNumber, &created.ExtentAcres, &created.BoundaryVerified,
			&created.DecisionStatus, &created.RegistryReference, &created.OfficerNotes,
			&created.VerifiedBy, &created.VerifiedAt,
		)
		if err != nil {
			return mapSubAdminGovernanceError(err)
		}
		return nil
	})
	return created, err
}

func (r *FieldLandRepository) ListLandTransfers(
	ctx context.Context,
	actorID string,
	filter ports.LandTransferFilter,
) ([]domain.LandOwnershipTransfer, int64, error) {
	sortCol := allowedLandTransferSort[filter.SortBy]
	if sortCol == "" {
		sortCol = "created_at"
	}
	sortDir := normalizeSortDir(filter.SortDir)
	searchPattern := ""
	if s := strings.TrimSpace(filter.Search); s != "" {
		searchPattern = "%" + escapeGovernanceLike(s) + "%"
	}

	var items []domain.LandOwnershipTransfer
	var total int64
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		query := fmt.Sprintf(`
			SELECT
				id::text, plot_id::text, plot_label, deed_number, district,
				from_owner_name, to_owner_name, transfer_type, transfer_status,
				dispute_flag, dispute_summary, officer_notes, coalesce(reviewed_by::text, ''),
				reviewed_at, created_at, updated_at, count(*) OVER ()
			FROM governance.land_ownership_transfers
			WHERE ($1 = '' OR transfer_status = $1)
			  AND ($2 = '' OR lower(district) = lower($2))
			  AND ($3 = false OR dispute_flag = true)
			  AND (
			    $4 = ''
			    OR plot_label ILIKE $4 ESCAPE '\'
			    OR deed_number ILIKE $4 ESCAPE '\'
			    OR from_owner_name ILIKE $4 ESCAPE '\'
			    OR to_owner_name ILIKE $4 ESCAPE '\'
			    OR district ILIKE $4 ESCAPE '\'
			  )
			ORDER BY %s %s, id DESC
			LIMIT $5 OFFSET $6`, sortCol, sortDir)

		rows, err := tx.Query(ctx, query,
			strings.TrimSpace(filter.Status),
			strings.TrimSpace(filter.District),
			filter.DisputeOnly,
			searchPattern,
			filter.Limit,
			filter.Offset,
		)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.LandOwnershipTransfer, 0)
		for rows.Next() {
			var item domain.LandOwnershipTransfer
			if err := rows.Scan(
				&item.ID, &item.PlotID, &item.PlotLabel, &item.DeedNumber, &item.District,
				&item.FromOwnerName, &item.ToOwnerName, &item.TransferType, &item.TransferStatus,
				&item.DisputeFlag, &item.DisputeSummary, &item.OfficerNotes, &item.ReviewedBy,
				&item.ReviewedAt, &item.CreatedAt, &item.UpdatedAt, &total,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.LandOwnershipTransfer{}, 0, nil
	}
	return items, total, err
}

func (r *FieldLandRepository) UpdateLandTransfer(
	ctx context.Context,
	actorID, transferID string,
	in domain.UpdateLandTransferInput,
) (domain.LandOwnershipTransfer, error) {
	var updated domain.LandOwnershipTransfer
	err := r.withGovernancePrincipal(ctx, actorID, false, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			UPDATE governance.land_ownership_transfers
			SET transfer_status = $2,
				dispute_flag = $3,
				dispute_summary = $4,
				officer_notes = $5,
				reviewed_by = $6::uuid,
				reviewed_at = now(),
				updated_at = now()
			WHERE id = $1::uuid
			RETURNING
				id::text, plot_id::text, plot_label, deed_number, district,
				from_owner_name, to_owner_name, transfer_type, transfer_status,
				dispute_flag, dispute_summary, officer_notes, coalesce(reviewed_by::text, ''),
				reviewed_at, created_at, updated_at
		`, transferID, in.TransferStatus, in.DisputeFlag, in.DisputeSummary, in.OfficerNotes, actorID).Scan(
			&updated.ID, &updated.PlotID, &updated.PlotLabel, &updated.DeedNumber, &updated.District,
			&updated.FromOwnerName, &updated.ToOwnerName, &updated.TransferType, &updated.TransferStatus,
			&updated.DisputeFlag, &updated.DisputeSummary, &updated.OfficerNotes, &updated.ReviewedBy,
			&updated.ReviewedAt, &updated.CreatedAt, &updated.UpdatedAt,
		)
		if err != nil {
			if err == pgx.ErrNoRows {
				return domain.ErrGovernanceNotFound
			}
			return mapSubAdminGovernanceError(err)
		}
		return nil
	})
	return updated, err
}

var _ ports.FieldLandRepository = (*FieldLandRepository)(nil)
