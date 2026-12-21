package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

func (r *Repository) FindSuperAdminCredential(ctx context.Context, identifier string) (ports.PasswordCredential, error) {
	var credential ports.PasswordCredential
	err := r.pool.QueryRow(ctx, `
		select user_id::text, password_hash, auth_version
		from identity.lookup_super_admin_credential($1)`, identifier,
	).Scan(&credential.UserID, &credential.PasswordHash, &credential.AuthVersion)
	if err != nil {
		return ports.PasswordCredential{}, mapSuperAdminDBError(err)
	}
	return credential, nil
}

func (r *Repository) RecordSecurityEvent(ctx context.Context, actorID, actionType, entityRef string, details map[string]any) error {
	payload, err := json.Marshal(details)
	if err != nil {
		payload = []byte("{}")
	}
	_, err = r.pool.Exec(ctx, `select identity.record_admin_security_event($1, $2, $3, $4::jsonb)`,
		nullableUUID(actorID), actionType, entityRef, string(payload))
	return mapSuperAdminDBError(err)
}

func (r *Repository) GetOverviewStats(ctx context.Context, actorID string) (domain.AdminOverviewStats, error) {
	var stats domain.AdminOverviewStats
	err := r.pool.QueryRow(ctx, `
		select total_administrators, active_administrators, suspended_administrators,
		       pending_invitations, pending_access_requests, active_sectors, total_units
		from identity.admin_overview_stats($1)`, actorID,
	).Scan(
		&stats.TotalAdministrators,
		&stats.ActiveAdministrators,
		&stats.SuspendedAdministrators,
		&stats.PendingInvitations,
		&stats.PendingAccessRequests,
		&stats.ActiveSectors,
		&stats.TotalUnits,
	)
	if err != nil {
		return domain.AdminOverviewStats{}, mapSuperAdminDBError(err)
	}
	return stats, nil
}

func (r *Repository) ListSectors(ctx context.Context, actorID string) ([]domain.AdminSector, error) {
	rows, err := r.pool.Query(ctx, `
		select id::text, code, name, description, status, role_codes, unit_count, admin_count, created_at, updated_at
		from identity.admin_list_sectors($1)`, actorID)
	if err != nil {
		return nil, mapSuperAdminDBError(err)
	}
	defer rows.Close()
	result := make([]domain.AdminSector, 0)
	for rows.Next() {
		var s domain.AdminSector
		if err := rows.Scan(&s.ID, &s.Code, &s.Name, &s.Description, &s.Status, &s.RoleCodes, &s.UnitCount, &s.AdminCount, &s.CreatedAt, &s.UpdatedAt); err != nil {
			return nil, mapSuperAdminDBError(err)
		}
		if s.RoleCodes == nil {
			s.RoleCodes = []string{}
		}
		result = append(result, s)
	}
	return result, mapSuperAdminDBError(rows.Err())
}

func (r *Repository) CreateSector(ctx context.Context, actorID string, input ports.CreateSectorInput) (string, error) {
	var id string
	err := r.pool.QueryRow(ctx, `
		select identity.admin_create_sector($1, $2, $3, $4, $5)::text`,
		actorID, input.Code, input.Name, input.Description, input.RoleCodes,
	).Scan(&id)
	if err != nil {
		return "", mapSuperAdminDBError(err)
	}
	return id, nil
}

func (r *Repository) UpdateSector(ctx context.Context, actorID string, input ports.UpdateSectorInput) error {
	_, err := r.pool.Exec(ctx, `
		select identity.admin_update_sector($1, $2, $3, $4, $5, $6)`,
		actorID, input.SectorID, input.Name, input.Description, input.Status, input.RoleCodes,
	)
	return mapSuperAdminDBError(err)
}

func (r *Repository) ListUnits(ctx context.Context, actorID, sectorID string) ([]domain.AdminUnit, error) {
	rows, err := r.pool.Query(ctx, `
		select id::text, sector_id::text, sector_code, sector_name, unit_type, code, name, description, status, admin_count, created_at, updated_at
		from identity.admin_list_units($1, $2)`, actorID, nullableUUID(sectorID))
	if err != nil {
		return nil, mapSuperAdminDBError(err)
	}
	defer rows.Close()
	result := make([]domain.AdminUnit, 0)
	for rows.Next() {
		var u domain.AdminUnit
		if err := rows.Scan(&u.ID, &u.SectorID, &u.SectorCode, &u.SectorName, &u.UnitType, &u.Code, &u.Name, &u.Description, &u.Status, &u.AdminCount, &u.CreatedAt, &u.UpdatedAt); err != nil {
			return nil, mapSuperAdminDBError(err)
		}
		result = append(result, u)
	}
	return result, mapSuperAdminDBError(rows.Err())
}

func (r *Repository) CreateUnit(ctx context.Context, actorID string, input ports.CreateUnitInput) (string, error) {
	var id string
	err := r.pool.QueryRow(ctx, `
		select identity.admin_create_unit($1, $2, $3, $4, $5, $6)::text`,
		actorID, input.SectorID, input.UnitType, input.Code, input.Name, input.Description,
	).Scan(&id)
	if err != nil {
		return "", mapSuperAdminDBError(err)
	}
	return id, nil
}

func (r *Repository) UpdateUnit(ctx context.Context, actorID string, input ports.UpdateUnitInput) error {
	_, err := r.pool.Exec(ctx, `
		select identity.admin_update_unit($1, $2, $3, $4, $5, $6)`,
		actorID, input.UnitID, input.UnitType, input.Name, input.Description, input.Status,
	)
	return mapSuperAdminDBError(err)
}

func (r *Repository) ListRolesAndPermissions(ctx context.Context, actorID string) (domain.RolesAndPermissionsCatalog, error) {
	var rolesJSON, permsJSON []byte
	err := r.pool.QueryRow(ctx, `
		select roles, permissions from identity.admin_list_roles_and_permissions($1)`, actorID,
	).Scan(&rolesJSON, &permsJSON)
	if err != nil {
		return domain.RolesAndPermissionsCatalog{}, mapSuperAdminDBError(err)
	}
	catalog := domain.RolesAndPermissionsCatalog{
		Roles:       []domain.RoleDefinition{},
		Permissions: []domain.PermissionDefinition{},
	}
	if err := json.Unmarshal(rolesJSON, &catalog.Roles); err != nil {
		return domain.RolesAndPermissionsCatalog{}, errors.New("could not decode roles catalog")
	}
	if err := json.Unmarshal(permsJSON, &catalog.Permissions); err != nil {
		return domain.RolesAndPermissionsCatalog{}, errors.New("could not decode permissions catalog")
	}
	return catalog, nil
}

func (r *Repository) SetRolePermissions(ctx context.Context, actorID, roleCode string, permissions []string) error {
	_, err := r.pool.Exec(ctx, `select identity.admin_set_role_permissions($1, $2, $3)`, actorID, roleCode, permissions)
	return mapSuperAdminDBError(err)
}

func (r *Repository) CreateInvitation(ctx context.Context, actorID string, input ports.CreateInvitationInput) (string, error) {
	var id string
	err := r.pool.QueryRow(ctx, `
		select identity.admin_create_invitation($1, $2, $3, $4, $5, $6, $7, $8, $9)::text`,
		actorID, input.Email, input.TokenHash, input.RoleCode, input.SectorID,
		nullableUUID(input.UnitID), input.ScopeLevel, input.Permissions, input.ExpiresAt,
	).Scan(&id)
	if err != nil {
		return "", mapSuperAdminOpError("admin_create_invitation", err)
	}
	return id, nil
}

func (r *Repository) ListInvitations(ctx context.Context, actorID, status string) ([]domain.AdminInvitation, error) {
	rows, err := r.pool.Query(ctx, `
		select id::text, email, role_code, sector_id::text, sector_name,
		       coalesce(unit_id::text, ''), unit_name, unit_type, scope_level,
		       permissions, status, invited_by_name, created_at, last_sent_at,
		       expires_at, accepted_at, revoked_at
		from identity.admin_list_invitations($1, $2)`, actorID, nullableText(status))
	if err != nil {
		return nil, mapSuperAdminDBError(err)
	}
	defer rows.Close()
	result := make([]domain.AdminInvitation, 0)
	for rows.Next() {
		var inv domain.AdminInvitation
		if err := rows.Scan(
			&inv.ID, &inv.Email, &inv.RoleCode, &inv.SectorID, &inv.SectorName,
			&inv.UnitID, &inv.UnitName, &inv.UnitType, &inv.ScopeLevel,
			&inv.Permissions, &inv.Status, &inv.InvitedByName, &inv.CreatedAt, &inv.LastSentAt,
			&inv.ExpiresAt, &inv.AcceptedAt, &inv.RevokedAt,
		); err != nil {
			return nil, mapSuperAdminDBError(err)
		}
		if inv.Permissions == nil {
			inv.Permissions = []string{}
		}
		result = append(result, inv)
	}
	return result, mapSuperAdminDBError(rows.Err())
}

func (r *Repository) ResendInvitation(ctx context.Context, actorID, invitationID string, newTokenHash []byte, newExpiresAt time.Time) (ports.ResendInvitationResult, error) {
	var res ports.ResendInvitationResult
	err := r.pool.QueryRow(ctx, `
		select email, role_code, sector_name, unit_name
		from identity.admin_resend_invitation($1, $2, $3, $4)`,
		actorID, invitationID, newTokenHash, newExpiresAt,
	).Scan(&res.Email, &res.RoleCode, &res.SectorName, &res.UnitName)
	if err != nil {
		return ports.ResendInvitationResult{}, mapSuperAdminOpError("admin_resend_invitation", err)
	}
	return res, nil
}

func (r *Repository) RevokeInvitation(ctx context.Context, actorID, invitationID string) error {
	_, err := r.pool.Exec(ctx, `select identity.admin_revoke_invitation($1, $2)`, actorID, invitationID)
	return mapSuperAdminOpError("admin_revoke_invitation", err)
}

func (r *Repository) LookupInvitation(ctx context.Context, tokenHash []byte) (domain.InvitationPreview, error) {
	var preview domain.InvitationPreview
	err := r.pool.QueryRow(ctx, `
		select id::text, email, role_code, sector_name, unit_name, unit_type,
		       scope_level, permissions, status, expires_at, existing_account
		from identity.lookup_admin_invitation($1)`, tokenHash,
	).Scan(
		&preview.ID, &preview.Email, &preview.RoleCode, &preview.SectorName,
		&preview.UnitName, &preview.UnitType, &preview.ScopeLevel, &preview.Permissions,
		&preview.Status, &preview.ExpiresAt, &preview.ExistingAccount,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.InvitationPreview{}, domain.ErrInvalidInvitation
		}
		return domain.InvitationPreview{}, mapSuperAdminDBError(err)
	}
	if preview.Permissions == nil {
		preview.Permissions = []string{}
	}
	return preview, nil
}

func (r *Repository) AcceptInvitationNewUser(
	ctx context.Context,
	tokenHash []byte,
	expectedEmail string,
	challengeHash []byte,
	passwordHash, displayName string,
	sessionHash []byte,
) (ports.RegistrationSession, error) {
	var session ports.RegistrationSession
	err := r.pool.QueryRow(ctx, `
		select user_id::text, expires_at
		from identity.accept_admin_invitation_new_user($1, $2, $3, $4, $5, $6)`,
		tokenHash, expectedEmail, challengeHash, passwordHash, displayName, sessionHash,
	).Scan(&session.UserID, &session.ExpiresAt)
	if err != nil {
		return ports.RegistrationSession{}, mapSuperAdminOpError("accept_admin_invitation_new_user", err)
	}
	return session, nil
}

func (r *Repository) AcceptInvitationExistingUser(ctx context.Context, tokenHash []byte, expectedEmail, userID string) error {
	_, err := r.pool.Exec(ctx, `
		select identity.accept_admin_invitation_existing_user($1, $2, $3)`,
		tokenHash, expectedEmail, userID,
	)
	return mapSuperAdminOpError("accept_admin_invitation_existing_user", err)
}

func (r *Repository) ListAdministrators(ctx context.Context, actorID string, filter ports.DirectoryFilter) ([]domain.AdminDirectoryEntry, error) {
	rows, err := r.pool.Query(ctx, `
		select user_id::text, coalesce(assignment_id::text, ''), display_name, email, mobile, role_code,
		       coalesce(sector_id::text, ''), sector_name, coalesce(unit_id::text, ''), unit_name, unit_type,
		       scope_level, permissions, account_status, assignment_status, onboarding_status,
		       last_activity_at, assigned_at
		from identity.admin_list_administrators($1, $2, $3, $4, $5, $6)`,
		actorID, nullableText(filter.Search), nullableUUID(filter.SectorID),
		nullableUUID(filter.UnitID), nullableText(filter.RoleCode), nullableText(filter.Status),
	)
	if err != nil {
		return nil, mapSuperAdminDBError(err)
	}
	defer rows.Close()
	result := make([]domain.AdminDirectoryEntry, 0)
	for rows.Next() {
		var entry domain.AdminDirectoryEntry
		if err := rows.Scan(
			&entry.UserID, &entry.AssignmentID, &entry.DisplayName, &entry.Email, &entry.Mobile, &entry.RoleCode,
			&entry.SectorID, &entry.SectorName, &entry.UnitID, &entry.UnitName, &entry.UnitType,
			&entry.ScopeLevel, &entry.Permissions, &entry.AccountStatus, &entry.AssignmentStatus, &entry.OnboardingStatus,
			&entry.LastActivityAt, &entry.AssignedAt,
		); err != nil {
			return nil, mapSuperAdminDBError(err)
		}
		if entry.Permissions == nil {
			entry.Permissions = []string{}
		}
		result = append(result, entry)
	}
	return result, mapSuperAdminDBError(rows.Err())
}

func (r *Repository) UpdateAssignment(ctx context.Context, actorID string, input ports.UpdateAssignmentInput) error {
	_, err := r.pool.Exec(ctx, `
		select identity.admin_update_assignment($1, $2, $3, $4, $5, $6, $7)`,
		actorID, input.AssignmentID, input.RoleCode, input.SectorID, nullableUUID(input.UnitID), input.ScopeLevel, input.Permissions,
	)
	return mapSuperAdminDBError(err)
}

func (r *Repository) SetAdministratorAccessStatus(ctx context.Context, actorID, targetUserID, assignmentID, action string) error {
	_, err := r.pool.Exec(ctx, `
		select identity.admin_set_access_status($1, $2, $3, $4)`,
		actorID, targetUserID, nullableUUID(assignmentID), action,
	)
	return mapSuperAdminDBError(err)
}

func (r *Repository) SubmitAccessRequest(ctx context.Context, userID string, input ports.SubmitAccessRequestInput) (string, error) {
	var id string
	err := r.pool.QueryRow(ctx, `
		select identity.submit_staff_access_request($1, $2, $3, $4, $5, $6)::text`,
		userID, input.WorkEmail, input.SectorID, nullableUUID(input.UnitID), input.RoleCode, input.Justification,
	).Scan(&id)
	if err != nil {
		return "", mapSuperAdminDBError(err)
	}
	return id, nil
}

func (r *Repository) ListActiveSectorsForRequest(ctx context.Context) ([]domain.ActiveSectorOption, error) {
	rows, err := r.pool.Query(ctx, `select id::text, code, name, role_codes, units from identity.list_active_sectors_for_request()`)
	if err != nil {
		return nil, mapSuperAdminDBError(err)
	}
	defer rows.Close()
	result := make([]domain.ActiveSectorOption, 0)
	for rows.Next() {
		var option domain.ActiveSectorOption
		var unitsJSON []byte
		if err := rows.Scan(&option.ID, &option.Code, &option.Name, &option.RoleCodes, &unitsJSON); err != nil {
			return nil, mapSuperAdminDBError(err)
		}
		if option.RoleCodes == nil {
			option.RoleCodes = []string{}
		}
		option.Units = []domain.ActiveUnitOption{}
		_ = json.Unmarshal(unitsJSON, &option.Units)
		result = append(result, option)
	}
	return result, mapSuperAdminDBError(rows.Err())
}

func (r *Repository) ListAccessRequests(ctx context.Context, actorID, status string) ([]domain.AccessRequest, error) {
	rows, err := r.pool.Query(ctx, `
		select id::text, user_id::text, requester_name, requester_email, requester_mobile,
		       requested_sector_id::text, requested_sector_name, coalesce(requested_unit_id::text, ''),
		       requested_unit_name, requested_role_code, justification, status,
		       reviewed_by_name, reviewed_at, coalesce(assigned_unit_id::text, ''),
		       assigned_unit_name, assigned_permissions, rejection_reason, created_at
		from identity.admin_list_access_requests($1, $2)`, actorID, nullableText(status))
	if err != nil {
		return nil, mapSuperAdminDBError(err)
	}
	defer rows.Close()
	result := make([]domain.AccessRequest, 0)
	for rows.Next() {
		var req domain.AccessRequest
		if err := rows.Scan(
			&req.ID, &req.UserID, &req.RequesterName, &req.RequesterEmail, &req.RequesterMobile,
			&req.RequestedSectorID, &req.RequestedSectorName, &req.RequestedUnitID,
			&req.RequestedUnitName, &req.RequestedRoleCode, &req.Justification, &req.Status,
			&req.ReviewedByName, &req.ReviewedAt, &req.AssignedUnitID,
			&req.AssignedUnitName, &req.AssignedPermissions, &req.RejectionReason, &req.CreatedAt,
		); err != nil {
			return nil, mapSuperAdminDBError(err)
		}
		if req.AssignedPermissions == nil {
			req.AssignedPermissions = []string{}
		}
		result = append(result, req)
	}
	return result, mapSuperAdminDBError(rows.Err())
}

func (r *Repository) ReviewAccessRequest(ctx context.Context, actorID string, input ports.ReviewAccessRequestInput) error {
	_, err := r.pool.Exec(ctx, `
		select identity.admin_review_access_request($1, $2, $3, $4, $5, $6, $7)`,
		actorID, input.RequestID, input.Decision, nullableUUID(input.AssignedUnitID),
		input.ScopeLevel, input.Permissions, input.RejectionReason,
	)
	return mapSuperAdminDBError(err)
}

func (r *Repository) ListAuditLogs(ctx context.Context, actorID, actionType string, limit int) ([]domain.AuditLogEntry, error) {
	rows, err := r.pool.Query(ctx, `
		select id::text, coalesce(actor_id::text, ''), actor_name, actor_email,
		       action_type, entity_reference, action_time, old_value, new_value
		from identity.admin_list_audit_logs($1, $2, $3)`, actorID, nullableText(actionType), limit)
	if err != nil {
		return nil, mapSuperAdminDBError(err)
	}
	defer rows.Close()
	result := make([]domain.AuditLogEntry, 0)
	for rows.Next() {
		var entry domain.AuditLogEntry
		var oldBytes, newBytes []byte
		if err := rows.Scan(
			&entry.ID, &entry.ActorID, &entry.ActorName, &entry.ActorEmail,
			&entry.ActionType, &entry.EntityReference, &entry.ActionTime, &oldBytes, &newBytes,
		); err != nil {
			return nil, mapSuperAdminDBError(err)
		}
		if len(oldBytes) > 0 {
			_ = json.Unmarshal(oldBytes, &entry.OldValue)
		}
		if len(newBytes) > 0 {
			_ = json.Unmarshal(newBytes, &entry.NewValue)
		}
		result = append(result, entry)
	}
	return result, mapSuperAdminDBError(rows.Err())
}

func nullableUUID(raw string) any {
	clean := strings.TrimSpace(raw)
	if clean == "" {
		return nil
	}
	return clean
}

func nullableText(raw string) any {
	clean := strings.TrimSpace(raw)
	if clean == "" {
		return nil
	}
	return clean
}

func mapSuperAdminDBError(err error) error {
	return mapSuperAdminOpError("super_admin_query", err)
}

func mapSuperAdminOpError(operation string, err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return &ports.DatabaseOperationError{
			Operation: operation,
			Category:  "deadline_exceeded",
			Cause:     ports.ErrDatabaseTimeout,
		}
	}
	if errors.Is(err, context.Canceled) {
		return &ports.DatabaseOperationError{
			Operation: operation,
			Category:  "client_canceled",
			Cause:     ports.ErrRequestCanceled,
		}
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "42883", "42P01":
			return domain.ErrSuperAdminSchemaMissing
		case "42501":
			return domain.ErrForbiddenOperation
		case "P0002":
			return domain.ErrResourceNotFound
		case "23505":
			return domain.ErrResourceConflict
		case "AG002":
			return ports.ErrInvalidChallenge
		case "28000":
			return domain.ErrInvalidInvitation
		case "22023", "22P02":
			return domain.ErrInvalidAdminInput
		case "57014":
			return &ports.DatabaseOperationError{
				Operation:  operation,
				Category:   "statement_timeout",
				SQLState:   pgErr.Code,
				Constraint: pgErr.ConstraintName,
				Cause:      ports.ErrDatabaseTimeout,
			}
		case "55P03":
			return &ports.DatabaseOperationError{
				Operation:  operation,
				Category:   "lock_timeout",
				SQLState:   pgErr.Code,
				Constraint: pgErr.ConstraintName,
				Cause:      ports.ErrDatabaseTimeout,
			}
		case "53300", "57P01", "57P02", "57P03":
			return &ports.DatabaseOperationError{
				Operation:  operation,
				Category:   "pool_or_server_unavailable",
				SQLState:   pgErr.Code,
				Constraint: pgErr.ConstraintName,
				Cause:      ports.ErrDatabaseUnavailable,
			}
		default:
			if strings.HasPrefix(pgErr.Code, "08") {
				return &ports.DatabaseOperationError{
					Operation:  operation,
					Category:   "connection_exception",
					SQLState:   pgErr.Code,
					Constraint: pgErr.ConstraintName,
					Cause:      ports.ErrDatabaseUnavailable,
				}
			}
			return &ports.DatabaseOperationError{
				Operation:  operation,
				Category:   "pg_error",
				SQLState:   pgErr.Code,
				Constraint: pgErr.ConstraintName,
				Schema:     pgErr.SchemaName,
				Table:      pgErr.TableName,
				Column:     pgErr.ColumnName,
				Routine:    pgErr.Routine,
				PGMessage:  sanitizePGDiagnostic(pgErr.Message),
				PGWhere:    sanitizePGDiagnostic(pgErr.Where),
			}
		}
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrAccountUnavailable
	}
	var netErr net.Error
	if errors.As(err, &netErr) {
		if netErr.Timeout() {
			return &ports.DatabaseOperationError{
				Operation: operation,
				Category:  "network_timeout",
				Cause:     ports.ErrDatabaseTimeout,
			}
		}
		return &ports.DatabaseOperationError{
			Operation: operation,
			Category:  "network_error",
			Cause:     ports.ErrDatabaseUnavailable,
		}
	}
	return &ports.DatabaseOperationError{
		Operation: operation,
		Category:  "unexpected_db_error",
	}
}

var (
	pgArgonHashPattern = regexp.MustCompile(`\$argon2(?:id|i|d)\$[^\s"']+`)
	pgJWTPattern       = regexp.MustCompile(`eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+`)
	pgEmailPattern     = regexp.MustCompile(`[^\s@"'(),]+@[^\s@"'(),]+\.[^\s@"'(),]+`)
	pgPhonePattern     = regexp.MustCompile(`\+\d{7,15}`)
	pgHexBlobPattern   = regexp.MustCompile(`\\x[0-9a-fA-F]{16,}`)
	pgLongLiteral      = regexp.MustCompile(`'[^']{24,}'`)
)

// sanitizePGDiagnostic preserves structural PostgreSQL error diagnostics
// (such as ambiguous column names and PL/pgSQL routine/line locations) while
// stripping any embedded hashes, tokens, emails, phones, or long literals.
func sanitizePGDiagnostic(raw string) string {
	clean := strings.TrimSpace(raw)
	if clean == "" {
		return ""
	}
	clean = strings.Join(strings.Fields(clean), " ")
	clean = pgArgonHashPattern.ReplaceAllString(clean, "[redacted-hash]")
	clean = pgJWTPattern.ReplaceAllString(clean, "[redacted-jwt]")
	clean = pgEmailPattern.ReplaceAllString(clean, "[redacted-email]")
	clean = pgPhonePattern.ReplaceAllString(clean, "[redacted-phone]")
	clean = pgHexBlobPattern.ReplaceAllString(clean, "[redacted-hex]")
	clean = pgLongLiteral.ReplaceAllString(clean, "'[redacted]'")
	if len(clean) > 240 {
		clean = clean[:240] + "..."
	}
	return clean
}

var _ ports.SuperAdminRepository = (*Repository)(nil)
