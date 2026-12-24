package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
)

type SubAdminRepository struct {
	pool *database.Pool
}

func NewSubAdminRepository(pool *database.Pool) *SubAdminRepository {
	return &SubAdminRepository{pool: pool}
}

var (
	allowedThresholdSort = map[string]string{
		"effective_from": "effective_from",
		"crop_type":      "crop_type",
		"region":         "region",
		"threshold_qty":  "threshold_qty",
	}
	allowedDisputeSort = map[string]string{
		"raised_date":       "d.raised_date",
		"resolution_status": "d.resolution_status",
		"dispute_type":      "d.dispute_type",
	}
	allowedAuditSort = map[string]string{
		"action_time": "action_time",
		"action_type": "action_type",
	}
	allowedReportSort = map[string]string{
		"generated_date": "generated_date",
		"report_type":    "report_type",
		"report_status":  "report_status",
	}
	allowedAnomalySort = map[string]string{
		"detected_date":     "detected_date",
		"severity":          "severity",
		"resolution_status": "resolution_status",
	}
)

func escapeGovernanceLike(raw string) string {
	escaped := strings.ReplaceAll(raw, `\`, `\\`)
	escaped = strings.ReplaceAll(escaped, `%`, `\%`)
	escaped = strings.ReplaceAll(escaped, `_`, `\_`)
	return escaped
}

func encodeOptionalJSON(value map[string]any) *string {
	if len(value) == 0 {
		return nil
	}
	raw, err := json.Marshal(value)
	if err != nil {
		return nil
	}
	text := string(raw)
	return &text
}

func decodeJSONMap(raw []byte) map[string]any {
	if len(raw) == 0 {
		return nil
	}
	var parsed map[string]any
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return nil
	}
	return parsed
}

func (r *SubAdminRepository) withGovernancePrincipal(
	ctx context.Context,
	actorID string,
	readOnly bool,
	fn func(pgx.Tx) error,
) error {
	opts := pgx.TxOptions{}
	if readOnly {
		opts.AccessMode = pgx.ReadOnly
	}
	tx, err := r.pool.BeginTx(ctx, opts)
	if err != nil {
		return mapSubAdminGovernanceError(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, tx, actorID); err != nil {
		return mapSubAdminGovernanceError(err)
	}
	if err := fn(tx); err != nil {
		return err
	}
	return mapSubAdminGovernanceError(tx.Commit(ctx))
}

func (r *SubAdminRepository) RecordSubAdminAudit(
	ctx context.Context,
	actorID, actionType, entityRef string,
	oldValue, newValue map[string]any,
) error {
	return r.withGovernancePrincipal(ctx, actorID, false, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
			SELECT governance.record_sub_admin_audit($1::uuid, $2::text, $3::text, $4::jsonb, $5::jsonb)`,
			actorID, actionType, entityRef, encodeOptionalJSON(oldValue), encodeOptionalJSON(newValue),
		)
		return mapSubAdminGovernanceError(err)
	})
}

func isGovernancePending015ReadError(err error) bool {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		return false
	}
	if pgErr.Code == "42883" || pgErr.Code == "42P01" {
		return true
	}
	return pgErr.Code == "42501" && strings.Contains(strings.ToLower(pgErr.Message), "permission denied for ")
}

func (r *SubAdminRepository) GetConsumerAffairsCounts(
	ctx context.Context,
	officerID string,
) (ports.GovernanceSubAdminCounts, error) {
	var counts ports.GovernanceSubAdminCounts
	pending015 := false
	err := r.withGovernancePrincipal(ctx, officerID, true, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			SELECT
			  (SELECT count(*) FROM governance.disputes WHERE lower(coalesce(resolution_status, 'open')) = 'open'),
			  (SELECT count(*) FROM governance.disputes WHERE lower(coalesce(resolution_status, '')) IN ('under_review', 'escalated')),
			  (SELECT count(*) FROM governance.disputes WHERE lower(coalesce(resolution_status, '')) IN ('resolved', 'dismissed')),
			  (SELECT count(*) FROM governance.demand_thresholds WHERE effective_from IS NULL OR effective_from <= statement_timestamp())`,
		).Scan(
			&counts.OpenDisputes,
			&counts.UnderReviewDisputes,
			&counts.ResolvedDisputes,
			&counts.ActiveDemandThresholds,
		)
		if isGovernancePending015ReadError(err) {
			pending015 = true
			return err
		}
		return mapSubAdminGovernanceError(err)
	})
	if pending015 {
		return ports.GovernanceSubAdminCounts{}, nil
	}
	return counts, err
}

func (r *SubAdminRepository) ListDemandThresholdsPage(
	ctx context.Context,
	actorID string,
	filter ports.DemandThresholdFilter,
) ([]domain.DemandThresholdRecord, int, error) {
	sortCol, ok := allowedThresholdSort[filter.SortColumn]
	if !ok {
		sortCol = "effective_from"
	}
	sortDir := "ASC"
	if filter.SortDesc {
		sortDir = "DESC"
	}
	searchPattern := ""
	if filter.Search != "" {
		searchPattern = "%" + escapeGovernanceLike(filter.Search) + "%"
	}

	var items []domain.DemandThresholdRecord
	total := 0
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		query := fmt.Sprintf(`
			SELECT id::text,
			       crop_type,
			       coalesce(region, ''),
			       coalesce(threshold_qty, 0)::float8,
			       coalesce(effective_from, now()),
			       coalesce(set_by::text, ''),
			       count(*) OVER ()
			FROM governance.demand_thresholds
			WHERE ($1::text = '' OR crop_type ILIKE $1 ESCAPE '\' OR coalesce(region, '') ILIKE $1 ESCAPE '\')
			  AND ($2::text = '' OR lower(coalesce(region, '')) = lower($2))
			ORDER BY %s %s NULLS LAST, id DESC
			LIMIT $3 OFFSET $4`, sortCol, sortDir)

		rows, err := tx.Query(ctx, query, searchPattern, filter.Region, filter.Limit, filter.Offset)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.DemandThresholdRecord, 0)
		for rows.Next() {
			var item domain.DemandThresholdRecord
			var rowTotal int64
			if err := rows.Scan(
				&item.ID,
				&item.CropType,
				&item.Region,
				&item.ThresholdQty,
				&item.EffectiveFrom,
				&item.SetBy,
				&rowTotal,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			total = int(rowTotal)
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.DemandThresholdRecord{}, 0, nil
	}
	return items, total, err
}

func (r *SubAdminRepository) CreateDemandThreshold(
	ctx context.Context,
	officerID string,
	input domain.CreateDemandThresholdInput,
) (domain.DemandThresholdRecord, error) {
	var created domain.DemandThresholdRecord
	err := r.withGovernancePrincipal(ctx, officerID, false, func(tx pgx.Tx) error {
		effective := time.Now().UTC()
		if input.EffectiveFrom != nil {
			effective = input.EffectiveFrom.UTC()
		}
		err := tx.QueryRow(ctx, `
			INSERT INTO governance.demand_thresholds (crop_type, region, threshold_qty, effective_from, set_by)
			VALUES ($1, NULLIF($2, ''), $3::numeric, $4, $5::uuid)
			RETURNING id::text, crop_type, coalesce(region, ''), coalesce(threshold_qty, 0)::float8,
			          coalesce(effective_from, now()), set_by::text`,
			input.CropType,
			input.Region,
			input.ThresholdQty,
			effective,
			officerID,
		).Scan(
			&created.ID,
			&created.CropType,
			&created.Region,
			&created.ThresholdQty,
			&created.EffectiveFrom,
			&created.SetBy,
		)
		if err != nil {
			return mapSubAdminGovernanceError(err)
		}
		auditPayload := encodeOptionalJSON(map[string]any{
			"cropType":     created.CropType,
			"region":       created.Region,
			"thresholdQty": created.ThresholdQty,
		})
		_, err = tx.Exec(ctx, `
			SELECT governance.record_sub_admin_audit($1::uuid, 'governance.demand_threshold_set', $2::text, NULL, $3::jsonb)`,
			officerID, "demand_threshold:"+created.ID, auditPayload,
		)
		return mapSubAdminGovernanceError(err)
	})
	return created, err
}

func (r *SubAdminRepository) ListDisputesPage(
	ctx context.Context,
	actorID string,
	filter ports.DisputeQueueFilter,
) ([]domain.GovernanceDisputeRecord, int, error) {
	sortCol, ok := allowedDisputeSort[filter.SortColumn]
	if !ok {
		sortCol = "d.raised_date"
	}
	sortDir := "ASC"
	if filter.SortDesc {
		sortDir = "DESC"
	}
	searchPattern := ""
	if filter.Search != "" {
		searchPattern = "%" + escapeGovernanceLike(filter.Search) + "%"
	}

	var items []domain.GovernanceDisputeRecord
	total := 0
	err := r.withGovernancePrincipal(ctx, actorID, true, func(tx pgx.Tx) error {
		query := fmt.Sprintf(`
			SELECT d.id::text,
			       d.raised_by::text,
			       coalesce(d.assigned_to::text, ''),
			       coalesce(d.subject_ref, ''),
			       coalesce(d.raised_date, now()),
			       lower(coalesce(d.resolution_status, 'open')),
			       coalesce(d.dispute_type, 'general'),
			       coalesce(d.description, ''),
			       (SELECT count(*) FROM governance.dispute_evidence ev WHERE ev.dispute_id = d.id),
			       count(*) OVER ()
			FROM governance.disputes d
			WHERE ($1::text = '' OR lower(coalesce(d.resolution_status, 'open')) = $1)
			  AND ($2::text = '' OR lower(coalesce(d.dispute_type, '')) = lower($2))
			  AND (
			    $3::text = ''
			    OR coalesce(d.subject_ref, '') ILIKE $3 ESCAPE '\'
			    OR coalesce(d.description, '') ILIKE $3 ESCAPE '\'
			    OR coalesce(d.dispute_type, '') ILIKE $3 ESCAPE '\'
			  )
			ORDER BY %s %s NULLS LAST, d.id DESC
			LIMIT $4 OFFSET $5`, sortCol, sortDir)

		rows, err := tx.Query(ctx, query, filter.Status, filter.DisputeType, searchPattern, filter.Limit, filter.Offset)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.GovernanceDisputeRecord, 0)
		for rows.Next() {
			var item domain.GovernanceDisputeRecord
			var rowTotal int64
			if err := rows.Scan(
				&item.ID,
				&item.RaisedBy,
				&item.AssignedTo,
				&item.SubjectRef,
				&item.RaisedDate,
				&item.ResolutionStatus,
				&item.DisputeType,
				&item.Description,
				&item.EvidenceCount,
				&rowTotal,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			total = int(rowTotal)
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.GovernanceDisputeRecord{}, 0, nil
	}
	return items, total, err
}

func (r *SubAdminRepository) UpdateDisputeResolution(
	ctx context.Context,
	officerID string,
	input domain.ResolveDisputeInput,
) (domain.GovernanceDisputeRecord, error) {
	var updated domain.GovernanceDisputeRecord
	err := r.withGovernancePrincipal(ctx, officerID, false, func(tx pgx.Tx) error {
		var previousStatus string
		if err := tx.QueryRow(ctx, `
			SELECT lower(coalesce(resolution_status, 'open'))
			FROM governance.disputes
			WHERE id = $1::uuid
			FOR UPDATE`, input.ID,
		).Scan(&previousStatus); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrGovernanceNotFound
			}
			return mapSubAdminGovernanceError(err)
		}

		err := tx.QueryRow(ctx, `
			UPDATE governance.disputes d
			SET resolution_status = $2,
			    assigned_to = $3::uuid
			WHERE d.id = $1::uuid
			RETURNING d.id::text,
			          d.raised_by::text,
			          coalesce(d.assigned_to::text, ''),
			          coalesce(d.subject_ref, ''),
			          coalesce(d.raised_date, now()),
			          lower(coalesce(d.resolution_status, 'open')),
			          coalesce(d.dispute_type, 'general'),
			          coalesce(d.description, ''),
			          (SELECT count(*) FROM governance.dispute_evidence ev WHERE ev.dispute_id = d.id)`,
			input.ID, input.ResolutionStatus, officerID,
		).Scan(
			&updated.ID,
			&updated.RaisedBy,
			&updated.AssignedTo,
			&updated.SubjectRef,
			&updated.RaisedDate,
			&updated.ResolutionStatus,
			&updated.DisputeType,
			&updated.Description,
			&updated.EvidenceCount,
		)
		if err != nil {
			return mapSubAdminGovernanceError(err)
		}

		oldJSON := encodeOptionalJSON(map[string]any{"status": previousStatus})
		newJSON := encodeOptionalJSON(map[string]any{
			"status":     updated.ResolutionStatus,
			"subjectRef": updated.SubjectRef,
			"note":       input.ResolutionNote,
		})
		_, err = tx.Exec(ctx, `
			SELECT governance.record_sub_admin_audit($1::uuid, 'governance.dispute_updated', $2::text, $3::jsonb, $4::jsonb)`,
			officerID, "dispute:"+updated.ID, oldJSON, newJSON,
		)
		return mapSubAdminGovernanceError(err)
	})
	return updated, err
}

func (r *SubAdminRepository) GetAuditorCounts(
	ctx context.Context,
	auditorID string,
) (ports.AuditorGovernanceCounts, error) {
	var counts ports.AuditorGovernanceCounts
	pending015 := false
	err := r.withGovernancePrincipal(ctx, auditorID, true, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			SELECT
			  (SELECT count(*) FROM governance.audit_logs),
			  (SELECT count(*) FROM governance.audit_logs WHERE action_time >= now() - interval '24 hours'),
			  (SELECT count(*) FROM governance.anomalies WHERE lower(coalesce(resolution_status, 'open')) = 'open'),
			  (SELECT count(*) FROM governance.reports),
			  (SELECT count(*) FROM governance.disputes WHERE lower(coalesce(resolution_status, 'open')) IN ('open', 'under_review', 'escalated'))`,
		).Scan(
			&counts.TotalAuditEvents,
			&counts.AuditEvents24h,
			&counts.OpenAnomalies,
			&counts.PublishedReports,
			&counts.OpenDisputes,
		)
		if isGovernancePending015ReadError(err) {
			pending015 = true
			return err
		}
		return mapSubAdminGovernanceError(err)
	})
	if pending015 {
		return ports.AuditorGovernanceCounts{}, nil
	}
	return counts, err
}

func (r *SubAdminRepository) ListAuditLogsPage(
	ctx context.Context,
	auditorID string,
	filter ports.AuditLogFilter,
) ([]domain.GovernanceAuditEvent, int, error) {
	sortCol, ok := allowedAuditSort[filter.SortColumn]
	if !ok {
		sortCol = "action_time"
	}
	sortDir := "ASC"
	if filter.SortDesc {
		sortDir = "DESC"
	}
	searchPattern := ""
	if filter.Search != "" {
		searchPattern = "%" + escapeGovernanceLike(filter.Search) + "%"
	}

	var items []domain.GovernanceAuditEvent
	total := 0
	err := r.withGovernancePrincipal(ctx, auditorID, true, func(tx pgx.Tx) error {
		query := fmt.Sprintf(`
			SELECT id::text,
			       coalesce(actor_id::text, ''),
			       action_type,
			       coalesce(entity_reference, ''),
			       coalesce(action_time, now()),
			       old_value,
			       new_value,
			       count(*) OVER ()
			FROM governance.audit_logs
			WHERE ($1::text = '' OR action_type = $1)
			  AND (
			    $2::text = ''
			    OR action_type ILIKE $2 ESCAPE '\'
			    OR coalesce(entity_reference, '') ILIKE $2 ESCAPE '\'
			  )
			ORDER BY %s %s NULLS LAST, id DESC
			LIMIT $3 OFFSET $4`, sortCol, sortDir)

		rows, err := tx.Query(ctx, query, filter.ActionType, searchPattern, filter.Limit, filter.Offset)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.GovernanceAuditEvent, 0)
		for rows.Next() {
			var item domain.GovernanceAuditEvent
			var oldRaw, newRaw []byte
			var rowTotal int64
			if err := rows.Scan(
				&item.ID,
				&item.ActorID,
				&item.ActionType,
				&item.EntityReference,
				&item.ActionTime,
				&oldRaw,
				&newRaw,
				&rowTotal,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			item.ActorName = "System"
			if item.ActorID != "" {
				item.ActorName = "User " + item.ActorID[:min(8, len(item.ActorID))]
			}
			item.OldValue = decodeJSONMap(oldRaw)
			item.NewValue = decodeJSONMap(newRaw)
			total = int(rowTotal)
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.GovernanceAuditEvent{}, 0, nil
	}
	return items, total, err
}

func (r *SubAdminRepository) ListComplianceReportsPage(
	ctx context.Context,
	auditorID string,
	filter ports.ReportFilter,
) ([]domain.ComplianceAssuranceReport, int, error) {
	sortCol, ok := allowedReportSort[filter.SortColumn]
	if !ok {
		sortCol = "generated_date"
	}
	sortDir := "ASC"
	if filter.SortDesc {
		sortDir = "DESC"
	}
	searchPattern := ""
	if filter.Search != "" {
		searchPattern = "%" + escapeGovernanceLike(filter.Search) + "%"
	}

	var items []domain.ComplianceAssuranceReport
	total := 0
	err := r.withGovernancePrincipal(ctx, auditorID, true, func(tx pgx.Tx) error {
		query := fmt.Sprintf(`
			SELECT id::text,
			       coalesce(requested_by::text, ''),
			       coalesce(report_type, 'compliance_assurance'),
			       coalesce(subject_ref, ''),
			       coalesce(period::text, ''),
			       coalesce(generated_date, now()),
			       findings,
			       lower(coalesce(report_status, 'published')),
			       count(*) OVER ()
			FROM governance.reports
			WHERE ($1::text = '' OR lower(coalesce(report_type, '')) = lower($1))
			  AND ($2::text = '' OR lower(coalesce(report_status, '')) = $2)
			  AND (
			    $3::text = ''
			    OR coalesce(report_type, '') ILIKE $3 ESCAPE '\'
			    OR coalesce(subject_ref, '') ILIKE $3 ESCAPE '\'
			  )
			ORDER BY %s %s NULLS LAST, id DESC
			LIMIT $4 OFFSET $5`, sortCol, sortDir)

		rows, err := tx.Query(ctx, query, filter.ReportType, filter.Status, searchPattern, filter.Limit, filter.Offset)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.ComplianceAssuranceReport, 0)
		for rows.Next() {
			var item domain.ComplianceAssuranceReport
			var findingsRaw []byte
			var rowTotal int64
			if err := rows.Scan(
				&item.ID,
				&item.RequestedBy,
				&item.ReportType,
				&item.SubjectRef,
				&item.Period,
				&item.GeneratedDate,
				&findingsRaw,
				&item.ReportStatus,
				&rowTotal,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			item.Findings = decodeJSONMap(findingsRaw)
			total = int(rowTotal)
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.ComplianceAssuranceReport{}, 0, nil
	}
	return items, total, err
}

func (r *SubAdminRepository) ListAnomaliesPage(
	ctx context.Context,
	auditorID string,
	filter ports.AnomalyFilter,
) ([]domain.GovernanceAnomaly, int, error) {
	sortCol, ok := allowedAnomalySort[filter.SortColumn]
	if !ok {
		sortCol = "detected_date"
	}
	sortDir := "ASC"
	if filter.SortDesc {
		sortDir = "DESC"
	}
	searchPattern := ""
	if filter.Search != "" {
		searchPattern = "%" + escapeGovernanceLike(filter.Search) + "%"
	}

	var items []domain.GovernanceAnomaly
	total := 0
	err := r.withGovernancePrincipal(ctx, auditorID, true, func(tx pgx.Tx) error {
		query := fmt.Sprintf(`
			SELECT id::text,
			       coalesce(reviewer_id::text, ''),
			       coalesce(anomaly_type, 'general'),
			       coalesce(subject_ref, ''),
			       lower(coalesce(severity, 'medium')),
			       coalesce(detected_date, now()),
			       lower(coalesce(resolution_status, 'open')),
			       count(*) OVER ()
			FROM governance.anomalies
			WHERE ($1::text = '' OR lower(coalesce(severity, '')) = $1)
			  AND ($2::text = '' OR lower(coalesce(resolution_status, 'open')) = $2)
			  AND (
			    $3::text = ''
			    OR coalesce(anomaly_type, '') ILIKE $3 ESCAPE '\'
			    OR coalesce(subject_ref, '') ILIKE $3 ESCAPE '\'
			  )
			ORDER BY %s %s NULLS LAST, id DESC
			LIMIT $4 OFFSET $5`, sortCol, sortDir)

		rows, err := tx.Query(ctx, query, filter.Severity, filter.Status, searchPattern, filter.Limit, filter.Offset)
		if err != nil {
			if isGovernancePending015ReadError(err) {
				return err
			}
			return mapSubAdminGovernanceError(err)
		}
		defer rows.Close()
		items = make([]domain.GovernanceAnomaly, 0)
		for rows.Next() {
			var item domain.GovernanceAnomaly
			var rowTotal int64
			if err := rows.Scan(
				&item.ID,
				&item.ReviewerID,
				&item.AnomalyType,
				&item.SubjectRef,
				&item.Severity,
				&item.DetectedDate,
				&item.ResolutionStatus,
				&rowTotal,
			); err != nil {
				return mapSubAdminGovernanceError(err)
			}
			total = int(rowTotal)
			items = append(items, item)
		}
		return mapSubAdminGovernanceError(rows.Err())
	})
	if isGovernancePending015ReadError(err) {
		return []domain.GovernanceAnomaly{}, 0, nil
	}
	return items, total, err
}

func mapSubAdminGovernanceError(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, domain.ErrGovernanceNotFound) ||
		errors.Is(err, domain.ErrGovernanceInvalidInput) ||
		errors.Is(err, domain.ErrGovernanceForbidden) {
		return err
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "22P02", "22023", "23514":
			return domain.ErrGovernanceInvalidInput
		case "P0002":
			return domain.ErrGovernanceNotFound
		case "42501", "42P01", "42883":
			return domain.ErrGovernanceUnavailable
		}
	}
	return domain.ErrGovernanceUnavailable
}

var _ ports.SubAdminGovernanceRepository = (*SubAdminRepository)(nil)
