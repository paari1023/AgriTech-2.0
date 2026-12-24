package postgres

import (
	"context"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
)

type ComplianceFinanceRepository struct {
	*SubAdminRepository
}

func NewComplianceFinanceRepository(pool *database.Pool) *ComplianceFinanceRepository {
	return &ComplianceFinanceRepository{SubAdminRepository: NewSubAdminRepository(pool)}
}

// ============================================================================
// Environmental Officer Repository Methods
// ============================================================================

func (r *ComplianceFinanceRepository) GetEnvironmentalOverview(ctx context.Context, actorID string) (domain.EnvironmentalOverview, error) {
	var ov domain.EnvironmentalOverview
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		var totalChecks, compliantChecks int64
		err := tx.QueryRow(ctx, `
			SELECT
				(SELECT count(*) FROM governance.environmental_inspections WHERE inspection_status = 'scheduled'),
				(SELECT count(*) FROM governance.environmental_inspections WHERE inspection_status = 'completed'),
				(SELECT count(*) FROM governance.environmental_inspections WHERE inspection_status = 'completed' AND compliance_outcome = 'compliant'),
				(SELECT count(*) FROM governance.environmental_violations WHERE is_complaint = false AND investigation_status NOT IN ('resolved', 'dismissed')),
				(SELECT count(*) FROM governance.environmental_permits WHERE permit_status IN ('pending', 'info_requested')),
				(SELECT count(*) FROM governance.environmental_violations WHERE is_complaint = true AND investigation_status NOT IN ('resolved', 'dismissed')),
				(SELECT count(*) FROM governance.environmental_monitoring_logs WHERE compliance_status = 'exceeded')
		`).Scan(
			&ov.PendingInspections,
			&totalChecks,
			&compliantChecks,
			&ov.ReportedViolations,
			&ov.PendingPermits,
			&ov.ActiveComplaints,
			&ov.ExceededMonitorLogs,
		)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		if totalChecks > 0 {
			ov.ComplianceRatePct = float64(compliantChecks) * 100 / float64(totalChecks)
		}
		return nil
	})
	if isGovernancePending015ReadError(err) {
		return domain.EnvironmentalOverview{}, nil
	}
	return ov, err
}

func (r *ComplianceFinanceRepository) ListEnvironmentalPermits(
	ctx context.Context,
	actorID string,
	filter ports.EnvPermitFilter,
) ([]domain.EnvironmentalPermit, int64, error) {
	search := ""
	if s := strings.TrimSpace(filter.Search); s != "" {
		search = "%" + escapeGovernanceLike(s) + "%"
	}
	var items []domain.EnvironmentalPermit
	var total int64
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT
				id::text, coalesce(plot_id::text, ''), coalesce(applicant_user_id::text, ''),
				applicant_name, plot_label, district, permit_type, permit_reference,
				permit_status, conditions_summary, officer_notes, coalesce(reviewed_by::text, ''),
				reviewed_at, coalesce(to_char(valid_until, 'YYYY-MM-DD'), ''),
				created_at, updated_at, count(*) OVER ()
			FROM governance.environmental_permits
			WHERE ($1 = '' OR permit_status = $1)
			  AND ($2 = '' OR permit_type = $2)
			  AND ($3 = '' OR lower(district) = lower($3))
			  AND ($4 = '' OR applicant_name ILIKE $4 ESCAPE '\' OR plot_label ILIKE $4 ESCAPE '\' OR permit_reference ILIKE $4 ESCAPE '\' OR district ILIKE $4 ESCAPE '\')
			ORDER BY created_at DESC, id DESC
			LIMIT $5 OFFSET $6
		`, strings.TrimSpace(filter.Status), strings.TrimSpace(filter.PermitType), strings.TrimSpace(filter.District), search, filter.Limit, filter.Offset)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.EnvironmentalPermit, 0)
		for rows.Next() {
			var item domain.EnvironmentalPermit
			if err := rows.Scan(
				&item.ID, &item.PlotID, &item.ApplicantUserID, &item.ApplicantName, &item.PlotLabel,
				&item.District, &item.PermitType, &item.PermitReference, &item.PermitStatus,
				&item.ConditionsSummary, &item.OfficerNotes, &item.ReviewedBy, &item.ReviewedAt,
				&item.ValidUntil, &item.CreatedAt, &item.UpdatedAt, &total,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.EnvironmentalPermit{}, 0, nil
	}
	return items, total, err
}

func (r *ComplianceFinanceRepository) UpdateEnvironmentalPermit(
	ctx context.Context,
	actorID, permitID string,
	in domain.UpdateEnvironmentalPermitInput,
) (domain.EnvironmentalPermit, error) {
	var updated domain.EnvironmentalPermit
	err := r.withGovernancePrincipal(ctx, actorID, false, func(tx pgx.Tx) error {
		var validUntil any
		if in.ValidUntil != "" {
			validUntil = in.ValidUntil
		}
		err := tx.QueryRow(ctx, `
			UPDATE governance.environmental_permits
			SET permit_status = $2,
				conditions_summary = $3,
				officer_notes = $4,
				valid_until = COALESCE($5::date, valid_until),
				reviewed_by = $6::uuid,
				reviewed_at = now(),
				updated_at = now()
			WHERE id = $1::uuid
			RETURNING
				id::text, coalesce(plot_id::text, ''), coalesce(applicant_user_id::text, ''),
				applicant_name, plot_label, district, permit_type, permit_reference,
				permit_status, conditions_summary, officer_notes, coalesce(reviewed_by::text, ''),
				reviewed_at, coalesce(to_char(valid_until, 'YYYY-MM-DD'), ''),
				created_at, updated_at
		`, permitID, in.PermitStatus, in.ConditionsSummary, in.OfficerNotes, validUntil, actorID).Scan(
			&updated.ID, &updated.PlotID, &updated.ApplicantUserID, &updated.ApplicantName, &updated.PlotLabel,
			&updated.District, &updated.PermitType, &updated.PermitReference, &updated.PermitStatus,
			&updated.ConditionsSummary, &updated.OfficerNotes, &updated.ReviewedBy, &updated.ReviewedAt,
			&updated.ValidUntil, &updated.CreatedAt, &updated.UpdatedAt,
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

func (r *ComplianceFinanceRepository) ListEnvironmentalInspections(
	ctx context.Context,
	actorID string,
	filter ports.EnvInspectionFilter,
) ([]domain.EnvironmentalInspection, int64, error) {
	search := ""
	if s := strings.TrimSpace(filter.Search); s != "" {
		search = "%" + escapeGovernanceLike(s) + "%"
	}
	var items []domain.EnvironmentalInspection
	var total int64
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT
				id::text, coalesce(plot_id::text, ''), plot_label, district, inspection_scope,
				to_char(scheduled_date, 'YYYY-MM-DD'), completed_at, inspection_status,
				compliance_outcome, findings, inspector_id::text, created_at, updated_at,
				count(*) OVER ()
			FROM governance.environmental_inspections
			WHERE ($1 = '' OR inspection_status = $1)
			  AND ($2 = '' OR inspection_scope = $2)
			  AND ($3 = '' OR lower(district) = lower($3))
			  AND ($4 = '' OR plot_label ILIKE $4 ESCAPE '\' OR district ILIKE $4 ESCAPE '\' OR findings ILIKE $4 ESCAPE '\')
			ORDER BY scheduled_date ASC, id DESC
			LIMIT $5 OFFSET $6
		`, strings.TrimSpace(filter.Status), strings.TrimSpace(filter.Scope), strings.TrimSpace(filter.District), search, filter.Limit, filter.Offset)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.EnvironmentalInspection, 0)
		for rows.Next() {
			var item domain.EnvironmentalInspection
			if err := rows.Scan(
				&item.ID, &item.PlotID, &item.PlotLabel, &item.District, &item.InspectionScope,
				&item.ScheduledDate, &item.CompletedAt, &item.InspectionStatus,
				&item.ComplianceOutcome, &item.Findings, &item.InspectorID, &item.CreatedAt, &item.UpdatedAt, &total,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.EnvironmentalInspection{}, 0, nil
	}
	return items, total, err
}

func (r *ComplianceFinanceRepository) CreateEnvironmentalInspection(
	ctx context.Context,
	actorID string,
	in domain.CreateEnvironmentalInspectionInput,
) (domain.EnvironmentalInspection, error) {
	var created domain.EnvironmentalInspection
	err := r.withGovernancePrincipal(ctx, actorID, false, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			INSERT INTO governance.environmental_inspections (
				plot_id, plot_label, district, inspection_scope, scheduled_date,
				inspection_status, compliance_outcome, findings, inspector_id
			) VALUES (
				$1::uuid, $2, $3, $4, $5::date, 'scheduled', 'pending', $6, $7::uuid
			)
			RETURNING
				id::text, coalesce(plot_id::text, ''), plot_label, district, inspection_scope,
				to_char(scheduled_date, 'YYYY-MM-DD'), completed_at, inspection_status,
				compliance_outcome, findings, inspector_id::text, created_at, updated_at
		`, nullableUUIDParam(in.PlotID), in.PlotLabel, in.District, in.InspectionScope, in.ScheduledDate, in.Findings, actorID).Scan(
			&created.ID, &created.PlotID, &created.PlotLabel, &created.District, &created.InspectionScope,
			&created.ScheduledDate, &created.CompletedAt, &created.InspectionStatus,
			&created.ComplianceOutcome, &created.Findings, &created.InspectorID, &created.CreatedAt, &created.UpdatedAt,
		)
		if err != nil {
			return mapSubAdminGovernanceError(err)
		}
		return nil
	})
	return created, err
}

func (r *ComplianceFinanceRepository) UpdateEnvironmentalInspection(
	ctx context.Context,
	actorID, inspectionID string,
	in domain.UpdateEnvironmentalInspectionInput,
) (domain.EnvironmentalInspection, error) {
	var updated domain.EnvironmentalInspection
	err := r.withGovernancePrincipal(ctx, actorID, false, func(tx pgx.Tx) error {
		var completedAt any
		if in.InspectionStatus == "completed" {
			completedAt = time.Now().UTC()
		}
		err := tx.QueryRow(ctx, `
			UPDATE governance.environmental_inspections
			SET inspection_status = $2,
				compliance_outcome = $3,
				findings = $4,
				completed_at = CASE WHEN $2 = 'completed' THEN coalesce(completed_at, $5::timestamptz) ELSE completed_at END,
				updated_at = now()
			WHERE id = $1::uuid
			RETURNING
				id::text, coalesce(plot_id::text, ''), plot_label, district, inspection_scope,
				to_char(scheduled_date, 'YYYY-MM-DD'), completed_at, inspection_status,
				compliance_outcome, findings, inspector_id::text, created_at, updated_at
		`, inspectionID, in.InspectionStatus, in.ComplianceOutcome, in.Findings, completedAt).Scan(
			&updated.ID, &updated.PlotID, &updated.PlotLabel, &updated.District, &updated.InspectionScope,
			&updated.ScheduledDate, &updated.CompletedAt, &updated.InspectionStatus,
			&updated.ComplianceOutcome, &updated.Findings, &updated.InspectorID, &updated.CreatedAt, &updated.UpdatedAt,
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

func (r *ComplianceFinanceRepository) ListEnvironmentalMonitoring(
	ctx context.Context,
	actorID string,
	filter ports.EnvMonitoringFilter,
) ([]domain.EnvironmentalMonitoringLog, int64, error) {
	search := ""
	if s := strings.TrimSpace(filter.Search); s != "" {
		search = "%" + escapeGovernanceLike(s) + "%"
	}
	var items []domain.EnvironmentalMonitoringLog
	var total int64
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT
				id::text, coalesce(plot_id::text, ''), plot_label, district, metric_category,
				parameter_name, measured_value::float8, unit, threshold_limit::float8,
				compliance_status, notes, recorded_by::text, recorded_at, count(*) OVER ()
			FROM governance.environmental_monitoring_logs
			WHERE ($1 = '' OR metric_category = $1)
			  AND ($2 = '' OR compliance_status = $2)
			  AND ($3 = '' OR lower(district) = lower($3))
			  AND ($4 = '' OR plot_label ILIKE $4 ESCAPE '\' OR parameter_name ILIKE $4 ESCAPE '\' OR district ILIKE $4 ESCAPE '\')
			ORDER BY recorded_at DESC, id DESC
			LIMIT $5 OFFSET $6
		`, strings.TrimSpace(filter.Category), strings.TrimSpace(filter.ComplianceStatus), strings.TrimSpace(filter.District), search, filter.Limit, filter.Offset)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.EnvironmentalMonitoringLog, 0)
		for rows.Next() {
			var item domain.EnvironmentalMonitoringLog
			if err := rows.Scan(
				&item.ID, &item.PlotID, &item.PlotLabel, &item.District, &item.MetricCategory,
				&item.ParameterName, &item.MeasuredValue, &item.Unit, &item.ThresholdLimit,
				&item.ComplianceStatus, &item.Notes, &item.RecordedBy, &item.RecordedAt, &total,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.EnvironmentalMonitoringLog{}, 0, nil
	}
	return items, total, err
}

func (r *ComplianceFinanceRepository) CreateEnvironmentalMonitoring(
	ctx context.Context,
	actorID string,
	in domain.CreateEnvironmentalMonitoringInput,
) (domain.EnvironmentalMonitoringLog, error) {
	var created domain.EnvironmentalMonitoringLog
	err := r.withGovernancePrincipal(ctx, actorID, false, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			INSERT INTO governance.environmental_monitoring_logs (
				plot_id, plot_label, district, metric_category, parameter_name,
				measured_value, unit, threshold_limit, compliance_status, notes, recorded_by
			) VALUES (
				$1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::uuid
			)
			RETURNING
				id::text, coalesce(plot_id::text, ''), plot_label, district, metric_category,
				parameter_name, measured_value::float8, unit, threshold_limit::float8,
				compliance_status, notes, recorded_by::text, recorded_at
		`, nullableUUIDParam(in.PlotID), in.PlotLabel, in.District, in.MetricCategory, in.ParameterName,
			in.MeasuredValue, in.Unit, in.ThresholdLimit, in.ComplianceStatus, in.Notes, actorID).Scan(
			&created.ID, &created.PlotID, &created.PlotLabel, &created.District, &created.MetricCategory,
			&created.ParameterName, &created.MeasuredValue, &created.Unit, &created.ThresholdLimit,
			&created.ComplianceStatus, &created.Notes, &created.RecordedBy, &created.RecordedAt,
		)
		if err != nil {
			return mapSubAdminGovernanceError(err)
		}
		return nil
	})
	return created, err
}

func (r *ComplianceFinanceRepository) ListEnvironmentalViolations(
	ctx context.Context,
	actorID string,
	filter ports.EnvViolationFilter,
) ([]domain.EnvironmentalViolation, int64, error) {
	search := ""
	if s := strings.TrimSpace(filter.Search); s != "" {
		search = "%" + escapeGovernanceLike(s) + "%"
	}
	var items []domain.EnvironmentalViolation
	var total int64
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT
				id::text, coalesce(plot_id::text, ''), plot_label, district, violation_category,
				is_complaint, severity, investigation_status, summary, resolution_notes,
				coalesce(assigned_officer_id::text, ''), reported_at, updated_at, count(*) OVER ()
			FROM governance.environmental_violations
			WHERE ($1 = '' OR investigation_status = $1)
			  AND ($2 = '' OR violation_category = $2)
			  AND ($3 = '' OR severity = $3)
			  AND ($4 = false OR is_complaint = true)
			  AND ($5 = '' OR plot_label ILIKE $5 ESCAPE '\' OR district ILIKE $5 ESCAPE '\' OR summary ILIKE $5 ESCAPE '\')
			ORDER BY reported_at DESC, id DESC
			LIMIT $6 OFFSET $7
		`, strings.TrimSpace(filter.Status), strings.TrimSpace(filter.Category), strings.TrimSpace(filter.Severity),
			filter.ComplaintOnly, search, filter.Limit, filter.Offset)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.EnvironmentalViolation, 0)
		for rows.Next() {
			var item domain.EnvironmentalViolation
			if err := rows.Scan(
				&item.ID, &item.PlotID, &item.PlotLabel, &item.District, &item.ViolationCategory,
				&item.IsComplaint, &item.Severity, &item.InvestigationStatus, &item.Summary,
				&item.ResolutionNotes, &item.AssignedOfficerID, &item.ReportedAt, &item.UpdatedAt, &total,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.EnvironmentalViolation{}, 0, nil
	}
	return items, total, err
}

func (r *ComplianceFinanceRepository) UpdateEnvironmentalViolation(
	ctx context.Context,
	actorID, violationID string,
	in domain.UpdateEnvironmentalViolationInput,
) (domain.EnvironmentalViolation, error) {
	var updated domain.EnvironmentalViolation
	err := r.withGovernancePrincipal(ctx, actorID, false, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			UPDATE governance.environmental_violations
			SET severity = $2,
				investigation_status = $3,
				resolution_notes = $4,
				assigned_officer_id = $5::uuid,
				updated_at = now()
			WHERE id = $1::uuid
			RETURNING
				id::text, coalesce(plot_id::text, ''), plot_label, district, violation_category,
				is_complaint, severity, investigation_status, summary, resolution_notes,
				coalesce(assigned_officer_id::text, ''), reported_at, updated_at
		`, violationID, in.Severity, in.InvestigationStatus, in.ResolutionNotes, actorID).Scan(
			&updated.ID, &updated.PlotID, &updated.PlotLabel, &updated.District, &updated.ViolationCategory,
			&updated.IsComplaint, &updated.Severity, &updated.InvestigationStatus, &updated.Summary,
			&updated.ResolutionNotes, &updated.AssignedOfficerID, &updated.ReportedAt, &updated.UpdatedAt,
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

func (r *ComplianceFinanceRepository) ListEnvironmentalReports(ctx context.Context, actorID string) ([]domain.EnvironmentalReportRow, error) {
	var items []domain.EnvironmentalReportRow
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			WITH districts AS (
				SELECT DISTINCT nullif(btrim(district), '') AS district FROM governance.environmental_permits
				UNION
				SELECT DISTINCT nullif(btrim(district), '') AS district FROM governance.environmental_inspections
				UNION
				SELECT DISTINCT nullif(btrim(district), '') AS district FROM governance.environmental_monitoring_logs
				UNION
				SELECT DISTINCT nullif(btrim(district), '') AS district FROM governance.environmental_violations
			)
			SELECT
				d.district,
				(SELECT count(*) FROM governance.environmental_permits p WHERE p.district = d.district AND p.permit_status = 'approved'),
				(SELECT count(*) FROM governance.environmental_permits p WHERE p.district = d.district AND p.permit_status IN ('pending', 'info_requested')),
				(SELECT count(*) FROM governance.environmental_inspections i WHERE i.district = d.district AND i.inspection_status = 'completed'),
				(SELECT count(*) FROM governance.environmental_inspections i WHERE i.district = d.district AND i.compliance_outcome = 'compliant'),
				(SELECT count(*) FROM governance.environmental_monitoring_logs m WHERE m.district = d.district AND m.compliance_status = 'exceeded'),
				(SELECT count(*) FROM governance.environmental_violations v WHERE v.district = d.district AND v.investigation_status NOT IN ('resolved', 'dismissed'))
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
		items = make([]domain.EnvironmentalReportRow, 0)
		for rows.Next() {
			var item domain.EnvironmentalReportRow
			if err := rows.Scan(
				&item.District, &item.ApprovedPermits, &item.PendingPermits,
				&item.CompletedInspections, &item.CompliantChecks,
				&item.ExceededReadings, &item.OpenViolations,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.EnvironmentalReportRow{}, nil
	}
	return items, err
}

// ============================================================================
// Bank Officer Repository Methods
// ============================================================================

func (r *ComplianceFinanceRepository) GetBankOverview(ctx context.Context, actorID string) (domain.BankOfficerOverview, error) {
	var ov domain.BankOfficerOverview
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			SELECT
				count(*),
				count(*) FILTER (WHERE status IN ('pending', 'under_review')),
				count(*) FILTER (WHERE status IN ('approved', 'disbursed', 'repaid')),
				count(*) FILTER (WHERE status = 'rejected'),
				count(*) FILTER (WHERE status = 'docs_requested' OR (status IN ('pending', 'under_review') AND documents_verified = false)),
				coalesce(sum(CASE WHEN status IN ('approved', 'disbursed', 'repaid') THEN amount ELSE 0 END)::float8, 0),
				count(*) FILTER (WHERE repayment_status = 'current'),
				count(*) FILTER (WHERE repayment_status IN ('overdue', 'defaulted')),
				count(*) FILTER (WHERE repayment_status = 'repaid')
			FROM governance.finance_applications
		`).Scan(
			&ov.TotalLoans, &ov.PendingLoans, &ov.ApprovedLoans, &ov.RejectedLoans,
			&ov.AwaitingDocs, &ov.TotalFinancingValue, &ov.RepayingCount,
			&ov.OverdueCount, &ov.RepaidCount,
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
		return domain.BankOfficerOverview{}, nil
	}
	return ov, err
}

func (r *ComplianceFinanceRepository) ListFinancialProducts(ctx context.Context, actorID string) ([]domain.FinancialProduct, error) {
	var items []domain.FinancialProduct
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT
				id::text, coalesce(provider_id::text, ''), plan_name, coalesce(plan_type, ''),
				coalesce(interest_rate::float8, 0), coalesce(max_amount::float8, 0),
				coalesce(tenure_months, 12), description, eligibility_criteria,
				is_active, created_at, updated_at
			FROM governance.financial_plans
			ORDER BY is_active DESC, created_at DESC, id DESC
		`)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.FinancialProduct, 0)
		for rows.Next() {
			var item domain.FinancialProduct
			if err := rows.Scan(
				&item.ID, &item.ProviderID, &item.PlanName, &item.PlanType,
				&item.InterestRate, &item.MaxAmount, &item.TenureMonths,
				&item.Description, &item.EligibilityCriteria, &item.IsActive,
				&item.CreatedAt, &item.UpdatedAt,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.FinancialProduct{}, nil
	}
	return items, err
}

func (r *ComplianceFinanceRepository) CreateFinancialProduct(
	ctx context.Context,
	actorID string,
	in domain.CreateFinancialProductInput,
) (domain.FinancialProduct, error) {
	var created domain.FinancialProduct
	err := r.withGovernancePrincipal(ctx, actorID, false, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			INSERT INTO governance.financial_plans (
				provider_id, plan_name, plan_type, interest_rate, max_amount,
				tenure_months, description, eligibility_criteria, is_active
			) VALUES (
				$1::uuid, $2, $3, $4, $5, $6, $7, $8, $9
			)
			RETURNING
				id::text, coalesce(provider_id::text, ''), plan_name, coalesce(plan_type, ''),
				coalesce(interest_rate::float8, 0), coalesce(max_amount::float8, 0),
				coalesce(tenure_months, 12), description, eligibility_criteria,
				is_active, created_at, updated_at
		`, actorID, in.PlanName, in.PlanType, in.InterestRate, in.MaxAmount,
			in.TenureMonths, in.Description, in.EligibilityCriteria, in.IsActive).Scan(
			&created.ID, &created.ProviderID, &created.PlanName, &created.PlanType,
			&created.InterestRate, &created.MaxAmount, &created.TenureMonths,
			&created.Description, &created.EligibilityCriteria, &created.IsActive,
			&created.CreatedAt, &created.UpdatedAt,
		)
		if err != nil {
			return mapSubAdminGovernanceError(err)
		}
		return nil
	})
	return created, err
}

func (r *ComplianceFinanceRepository) ListLoanApplications(
	ctx context.Context,
	actorID string,
	filter ports.LoanApplicationFilter,
) ([]domain.LoanApplication, int64, error) {
	search := ""
	if s := strings.TrimSpace(filter.Search); s != "" {
		search = "%" + escapeGovernanceLike(s) + "%"
	}
	var items []domain.LoanApplication
	var total int64
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT
				a.id::text, a.user_id::text, a.applicant_name, a.plan_id::text,
				coalesce(fp.plan_name, fp.plan_type, ''), coalesce(fp.max_amount::float8, 0),
				coalesce(fp.tenure_months, 12), coalesce(a.assessment_id::text, ''),
				ca.score_value::float8, coalesce(ca.score_band, ''), coalesce(ca.basis_summary, ''),
				a.district, a.purpose, coalesce(a.amount::float8, 0), coalesce(a.status, 'pending'),
				a.documents_verified, a.disbursed_amount::float8, a.disbursed_at,
				a.repayment_status, a.repaid_amount::float8, a.officer_notes,
				coalesce(a.reviewed_by::text, ''),
				EXISTS (
					SELECT 1 FROM governance.data_access_consents c
					WHERE c.application_id = a.id AND c.revoked_at IS NULL
				),
				a.created_at, a.updated_at, count(*) OVER ()
			FROM governance.finance_applications a
			LEFT JOIN governance.financial_plans fp ON fp.id = a.plan_id
			LEFT JOIN governance.credit_assessments ca ON ca.id = a.assessment_id
			WHERE ($1 = '' OR a.status = $1)
			  AND ($2 = '' OR a.repayment_status = $2)
			  AND ($3 = '' OR lower(a.district) = lower($3))
			  AND ($4 = '' OR a.applicant_name ILIKE $4 ESCAPE '\' OR a.district ILIKE $4 ESCAPE '\' OR a.purpose ILIKE $4 ESCAPE '\')
			ORDER BY a.created_at DESC, a.id DESC
			LIMIT $5 OFFSET $6
		`, strings.TrimSpace(filter.Status), strings.TrimSpace(filter.RepaymentStatus), strings.TrimSpace(filter.District), search, filter.Limit, filter.Offset)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.LoanApplication, 0)
		for rows.Next() {
			var item domain.LoanApplication
			if err := rows.Scan(
				&item.ID, &item.UserID, &item.ApplicantName, &item.PlanID, &item.PlanName,
				&item.PlanMaxAmount, &item.PlanTenureMonths, &item.AssessmentID,
				&item.CreditScore, &item.CreditBand, &item.CreditBasis,
				&item.District, &item.Purpose, &item.Amount, &item.Status,
				&item.DocumentsVerified, &item.DisbursedAmount, &item.DisbursedAt,
				&item.RepaymentStatus, &item.RepaidAmount, &item.OfficerNotes,
				&item.ReviewedBy, &item.HasActiveConsent, &item.CreatedAt, &item.UpdatedAt, &total,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.LoanApplication{}, 0, nil
	}
	return items, total, err
}

func (r *ComplianceFinanceRepository) GetLoanApplication(ctx context.Context, actorID, applicationID string) (domain.LoanApplication, error) {
	var item domain.LoanApplication
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			SELECT
				a.id::text, a.user_id::text, a.applicant_name, a.plan_id::text,
				coalesce(fp.plan_name, fp.plan_type, ''), coalesce(fp.max_amount::float8, 0),
				coalesce(fp.tenure_months, 12), coalesce(a.assessment_id::text, ''),
				ca.score_value::float8, coalesce(ca.score_band, ''), coalesce(ca.basis_summary, ''),
				a.district, a.purpose, coalesce(a.amount::float8, 0), coalesce(a.status, 'pending'),
				a.documents_verified, a.disbursed_amount::float8, a.disbursed_at,
				a.repayment_status, a.repaid_amount::float8, a.officer_notes,
				coalesce(a.reviewed_by::text, ''),
				EXISTS (
					SELECT 1 FROM governance.data_access_consents c
					WHERE c.application_id = a.id AND c.revoked_at IS NULL
				),
				a.created_at, a.updated_at
			FROM governance.finance_applications a
			LEFT JOIN governance.financial_plans fp ON fp.id = a.plan_id
			LEFT JOIN governance.credit_assessments ca ON ca.id = a.assessment_id
			WHERE a.id = $1::uuid
		`, applicationID).Scan(
			&item.ID, &item.UserID, &item.ApplicantName, &item.PlanID, &item.PlanName,
			&item.PlanMaxAmount, &item.PlanTenureMonths, &item.AssessmentID,
			&item.CreditScore, &item.CreditBand, &item.CreditBasis,
			&item.District, &item.Purpose, &item.Amount, &item.Status,
			&item.DocumentsVerified, &item.DisbursedAmount, &item.DisbursedAt,
			&item.RepaymentStatus, &item.RepaidAmount, &item.OfficerNotes,
			&item.ReviewedBy, &item.HasActiveConsent, &item.CreatedAt, &item.UpdatedAt,
		)
		if err != nil {
			if err == pgx.ErrNoRows {
				return domain.ErrGovernanceNotFound
			}
			return mapSubAdminGovernanceError(err)
		}
		return nil
	})
	return item, err
}

func (r *ComplianceFinanceRepository) UpdateLoanApplication(
	ctx context.Context,
	actorID, applicationID string,
	in domain.UpdateLoanApplicationInput,
) (domain.LoanApplication, error) {
	err := r.withGovernancePrincipal(ctx, actorID, false, func(tx pgx.Tx) error {
		var disbursedAt any
		if in.Status == "disbursed" || in.DisbursedAmount > 0 {
			disbursedAt = time.Now().UTC()
		}
		tag, err := tx.Exec(ctx, `
			UPDATE governance.finance_applications
			SET status = $2,
				documents_verified = $3,
				disbursed_amount = $4,
				disbursed_at = CASE WHEN $5::timestamptz IS NOT NULL THEN coalesce(disbursed_at, $5::timestamptz) ELSE disbursed_at END,
				repayment_status = $6,
				repaid_amount = $7,
				officer_notes = $8,
				reviewed_by = $9::uuid,
				updated_at = now()
			WHERE id = $1::uuid
		`, applicationID, in.Status, in.DocumentsVerified, in.DisbursedAmount, disbursedAt,
			in.RepaymentStatus, in.RepaidAmount, in.OfficerNotes, actorID)
		if err != nil {
			return mapSubAdminGovernanceError(err)
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrGovernanceNotFound
		}
		return nil
	})
	if err != nil {
		return domain.LoanApplication{}, err
	}
	return r.GetLoanApplication(ctx, actorID, applicationID)
}

func (r *ComplianceFinanceRepository) GetActiveConsentForApplication(
	ctx context.Context,
	actorID, applicationID string,
) (*ports.ActiveConsentRecord, error) {
	var consent *ports.ActiveConsentRecord
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		var rec ports.ActiveConsentRecord
		err := tx.QueryRow(ctx, `
			SELECT id::text, scope, granted_at
			FROM governance.data_access_consents
			WHERE application_id = $1::uuid
			  AND revoked_at IS NULL
			ORDER BY granted_at DESC
			LIMIT 1
		`, applicationID).Scan(&rec.ID, &rec.Scope, &rec.GrantedAt)
		if err != nil {
			if err == pgx.ErrNoRows {
				return nil
			}
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		consent = &rec
		return nil
	})
	if isGovernancePending015ReadError(err) {
		return nil, nil
	}
	return consent, err
}

func (r *ComplianceFinanceRepository) ListVerifiedLandsForOwner(
	ctx context.Context,
	actorID, ownerUserID string,
) ([]domain.LandVerificationRecord, error) {
	var items []domain.LandVerificationRecord
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT
				id::text, plot_id::text, plot_label, coalesce(owner_user_id::text, ''),
				owner_name, district, deed_number, extent_acres::float8, boundary_verified,
				decision_status, registry_reference, officer_notes, coalesce(verified_by::text, ''),
				verified_at
			FROM governance.land_verification_history
			WHERE owner_user_id = $1::uuid
			  AND decision_status = 'verified'
			ORDER BY verified_at DESC
			LIMIT 20
		`, ownerUserID)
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
				&item.VerifiedBy, &item.VerifiedAt,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.LandVerificationRecord{}, nil
	}
	return items, err
}

func (r *ComplianceFinanceRepository) SaveCreditAssessment(
	ctx context.Context,
	actorID, applicationID, applicantUserID string,
	score float64,
	band, basis string,
) (string, time.Time, error) {
	var assessmentID string
	var computedAt time.Time
	err := r.withGovernancePrincipal(ctx, actorID, false, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			INSERT INTO governance.credit_assessments (user_id, score_value, score_band, computed_date, basis_summary)
			VALUES ($1::uuid, $2, $3, now(), $4)
			RETURNING id::text, computed_date
		`, applicantUserID, score, band, basis).Scan(&assessmentID, &computedAt)
		if err != nil {
			return mapSubAdminGovernanceError(err)
		}
		_, err = tx.Exec(ctx, `
			UPDATE governance.finance_applications
			SET assessment_id = $2::uuid, reviewed_by = $3::uuid, updated_at = now()
			WHERE id = $1::uuid
		`, applicationID, assessmentID, actorID)
		return mapSubAdminGovernanceError(err)
	})
	return assessmentID, computedAt, err
}

func (r *ComplianceFinanceRepository) ListDistrictFinancingReports(
	ctx context.Context,
	actorID string,
) ([]domain.DistrictFinancingReportRow, error) {
	var items []domain.DistrictFinancingReportRow
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT
				coalesce(nullif(btrim(district), ''), 'Unassigned') AS district,
				count(*),
				count(*) FILTER (WHERE status IN ('approved', 'disbursed', 'repaid')),
				coalesce(sum(amount)::float8, 0),
				coalesce(sum(disbursed_amount)::float8, 0),
				coalesce(sum(repaid_amount)::float8, 0),
				count(*) FILTER (WHERE repayment_status IN ('overdue', 'defaulted'))
			FROM governance.finance_applications
			GROUP BY 1
			ORDER BY 1 ASC
		`)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.DistrictFinancingReportRow, 0)
		for rows.Next() {
			var item domain.DistrictFinancingReportRow
			if err := rows.Scan(
				&item.District, &item.TotalApplications, &item.ApprovedOrDisbursed,
				&item.TotalRequestedLKR, &item.TotalDisbursedLKR, &item.TotalRepaidLKR,
				&item.OverdueLoans,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.DistrictFinancingReportRow{}, nil
	}
	return items, err
}

var _ ports.ComplianceFinanceRepository = (*ComplianceFinanceRepository)(nil)
