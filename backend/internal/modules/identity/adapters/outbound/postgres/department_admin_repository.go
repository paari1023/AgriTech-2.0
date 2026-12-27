package postgres

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

func (r *Repository) withDepartmentPrincipal(
	ctx context.Context,
	actorID string,
	readOnly bool,
	operation string,
	fn func(pgx.Tx) error,
) error {
	opts := pgx.TxOptions{}
	if readOnly {
		opts.AccessMode = pgx.ReadOnly
	}
	tx, err := r.pool.BeginTx(ctx, opts)
	if err != nil {
		return mapDepartmentAdminDBError(operation, err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, tx, actorID); err != nil {
		return mapDepartmentAdminDBError(operation, err)
	}
	if err := fn(tx); err != nil {
		return mapDepartmentAdminDBError(operation, err)
	}
	return mapDepartmentAdminDBError(operation, tx.Commit(ctx))
}

func isPendingMigration015Error(err error) bool {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		return false
	}
	if pgErr.Code == "42883" || pgErr.Code == "42P01" {
		return true
	}
	if pgErr.Code == "42501" {
		msg := strings.ToLower(pgErr.Message)
		return strings.Contains(msg, "permission denied for ")
	}
	return false
}

func (r *Repository) ResolveActors(
	ctx context.Context,
	principalID string,
	userIDs []string,
) (map[string]sharedports.ActorSummary, error) {
	result := make(map[string]sharedports.ActorSummary, len(userIDs))
	err := r.withDepartmentPrincipal(ctx, principalID, true, "resolve_actor_summaries", func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			select actor_user_id::text, actor_display_name, actor_email
			from identity.resolve_actor_summaries($1::uuid, $2::uuid[])`,
			principalID, userIDs,
		)
		if err != nil {
			if isPendingMigration015Error(err) {
				return nil
			}
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var item sharedports.ActorSummary
			if err := rows.Scan(&item.UserID, &item.DisplayName, &item.Email); err != nil {
				return err
			}
			result[item.UserID] = item
		}
		return rows.Err()
	})
	if errors.Is(err, domain.ErrSubAdminSchemaMissing) {
		return result, nil
	}
	return result, err
}

func (r *Repository) GetDepartmentOverview(
	ctx context.Context,
	actorID string,
) (domain.DepartmentAdminOverview, error) {
	var stats domain.DepartmentAdminOverview
	err := r.withDepartmentPrincipal(ctx, actorID, true, "dept_admin_overview_stats", func(tx pgx.Tx) error {
		scanErr := tx.QueryRow(ctx, `
			select active_units, total_staff, active_staff, suspended_staff,
			       pending_requests, reviewed_requests_30d
			from identity.dept_admin_overview_stats($1::uuid)`, actorID,
		).Scan(
			&stats.ActiveUnits,
			&stats.TotalStaff,
			&stats.ActiveStaff,
			&stats.SuspendedStaff,
			&stats.PendingRequests,
			&stats.ReviewedRequests30d,
		)
		if isPendingMigration015Error(scanErr) {
			return nil
		}
		return scanErr
	})
	if errors.Is(err, domain.ErrSubAdminSchemaMissing) {
		return domain.DepartmentAdminOverview{}, nil
	}
	return stats, err
}

func (r *Repository) ListDepartmentUnits(
	ctx context.Context,
	actorID string,
) ([]domain.DepartmentUnitSummary, error) {
	units := make([]domain.DepartmentUnitSummary, 0)
	err := r.withDepartmentPrincipal(ctx, actorID, true, "dept_admin_list_units", func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			select unit_id::text, sector_id::text, sector_code, sector_name,
			       unit_type, unit_code, unit_name, unit_status, staff_count
			from identity.dept_admin_list_units($1::uuid)`, actorID,
		)
		if err != nil {
			if isPendingMigration015Error(err) {
				return nil
			}
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var u domain.DepartmentUnitSummary
			if err := rows.Scan(
				&u.ID, &u.SectorID, &u.SectorCode, &u.SectorName,
				&u.UnitType, &u.Code, &u.Name, &u.Status, &u.StaffCount,
			); err != nil {
				return err
			}
			units = append(units, u)
		}
		return rows.Err()
	})
	if errors.Is(err, domain.ErrSubAdminSchemaMissing) {
		return []domain.DepartmentUnitSummary{}, nil
	}
	return units, err
}

func (r *Repository) ListDepartmentStaff(
	ctx context.Context,
	actorID string,
	filter ports.DepartmentStaffFilter,
) ([]domain.DepartmentStaffMember, int, error) {
	var items []domain.DepartmentStaffMember
	total := 0
	err := r.withDepartmentPrincipal(ctx, actorID, true, "dept_admin_list_staff", func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			select assignment_id::text, staff_user_id::text, display_name, email, contact_no,
			       role_code, coalesce(sector_id::text, ''), sector_name,
			       coalesce(unit_id::text, ''), unit_name, unit_type, scope_level,
			       permissions, account_status, assignment_status, assigned_at, total_count
			from identity.dept_admin_list_staff($1::uuid, $2::text, $3::uuid, $4::text, $5::text, $6::integer, $7::integer)`,
			actorID,
			filter.Search,
			nullableUUID(filter.UnitID),
			filter.RoleCode,
			filter.Status,
			filter.Limit,
			filter.Offset,
		)
		if err != nil {
			return err
		}
		defer rows.Close()
		items = make([]domain.DepartmentStaffMember, 0)
		for rows.Next() {
			var m domain.DepartmentStaffMember
			var rowTotal int64
			if err := rows.Scan(
				&m.AssignmentID, &m.UserID, &m.Name, &m.Email, &m.Mobile,
				&m.RoleCode, &m.SectorID, &m.SectorName,
				&m.UnitID, &m.UnitName, &m.UnitType, &m.ScopeLevel,
				&m.Permissions, &m.AccountStatus, &m.AssignmentStatus, &m.AssignedAt, &rowTotal,
			); err != nil {
				return err
			}
			if m.Permissions == nil {
				m.Permissions = []string{}
			}
			total = int(rowTotal)
			items = append(items, m)
		}
		return rows.Err()
	})
	if errors.Is(err, domain.ErrSubAdminSchemaMissing) {
		return []domain.DepartmentStaffMember{}, 0, nil
	}
	return items, total, err
}

func (r *Repository) SetDepartmentStaffStatus(
	ctx context.Context,
	actorID, assignmentID, action, note string,
) error {
	return r.withDepartmentPrincipal(ctx, actorID, false, "dept_admin_set_staff_status", func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
			select identity.dept_admin_set_staff_status($1::uuid, $2::uuid, $3::text, $4::text)`,
			actorID, assignmentID, action, note,
		)
		return err
	})
}

func (r *Repository) ListDepartmentAccessRequests(
	ctx context.Context,
	actorID string,
	filter ports.DepartmentRequestFilter,
) ([]domain.AccessRequest, int, error) {
	var items []domain.AccessRequest
	total := 0
	err := r.withDepartmentPrincipal(ctx, actorID, true, "dept_admin_list_access_requests", func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			select request_id::text, requester_user_id::text, requester_name, requester_email,
			       requester_mobile, requested_sector_id::text, requested_sector_name,
			       coalesce(requested_unit_id::text, ''), requested_unit_name,
			       requested_role_code, justification, request_status, reviewed_by_name,
			       reviewed_at, coalesce(assigned_unit_id::text, ''), assigned_unit_name,
			       assigned_permissions, rejection_reason, created_at, total_count
			from identity.dept_admin_list_access_requests($1::uuid, $2::text, $3::text, $4::integer, $5::integer)`,
			actorID, filter.Status, filter.Search, filter.Limit, filter.Offset,
		)
		if err != nil {
			return err
		}
		defer rows.Close()
		items = make([]domain.AccessRequest, 0)
		for rows.Next() {
			var req domain.AccessRequest
			var reviewedAt *time.Time
			var rowTotal int64
			if err := rows.Scan(
				&req.ID, &req.UserID, &req.RequesterName, &req.RequesterEmail,
				&req.RequesterMobile, &req.RequestedSectorID, &req.RequestedSectorName,
				&req.RequestedUnitID, &req.RequestedUnitName,
				&req.RequestedRoleCode, &req.Justification, &req.Status, &req.ReviewedByName,
				&reviewedAt, &req.AssignedUnitID, &req.AssignedUnitName,
				&req.AssignedPermissions, &req.RejectionReason, &req.CreatedAt, &rowTotal,
			); err != nil {
				return err
			}
			req.ReviewedAt = reviewedAt
			if req.AssignedPermissions == nil {
				req.AssignedPermissions = []string{}
			}
			total = int(rowTotal)
			items = append(items, req)
		}
		return rows.Err()
	})
	if errors.Is(err, domain.ErrSubAdminSchemaMissing) {
		return []domain.AccessRequest{}, 0, nil
	}
	return items, total, err
}

func (r *Repository) ReviewDepartmentAccessRequest(
	ctx context.Context,
	actorID string,
	input ports.DepartmentReviewRequestInput,
) error {
	return r.withDepartmentPrincipal(ctx, actorID, false, "dept_admin_review_access_request", func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
			select identity.dept_admin_review_access_request($1::uuid, $2::uuid, $3::text, $4::uuid, $5::text[], $6::text)`,
			actorID,
			input.RequestID,
			input.Decision,
			nullableUUID(input.AssignedUnitID),
			input.Permissions,
			input.RejectionReason,
		)
		return err
	})
}

func mapDepartmentAdminDBError(operation string, err error) error {
	if err == nil {
		return nil
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "42883", "42P01":
			return domain.ErrSubAdminSchemaMissing
		case "42501":
			if strings.Contains(strings.ToLower(pgErr.Message), "permission denied for function") ||
				strings.Contains(strings.ToLower(pgErr.Message), "permission denied for schema") {
				return domain.ErrSubAdminSchemaMissing
			}
			return domain.ErrForbiddenOperation
		}
	}
	return mapSuperAdminOpError(operation, err)
}

var _ ports.DepartmentAdminRepository = (*Repository)(nil)
