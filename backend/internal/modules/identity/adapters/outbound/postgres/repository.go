package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

type Repository struct{ pool *database.Pool }

func New(pool *database.Pool) *Repository { return &Repository{pool: pool} }

func (r *Repository) IsPhoneRegistered(ctx context.Context, phone string) (bool, error) {
	var registered bool
	startedAt := time.Now()
	err := r.pool.QueryRow(ctx, `select not identity.registration_mobile_available($1)`, phone).Scan(&registered)
	if err != nil {
		return false, r.mapDBError(ctx, "phone_registered", startedAt, err)
	}
	return registered, nil
}

func (r *Repository) CreateFirebaseChallenge(ctx context.Context, firebaseUID, phone, purpose string, tokenHash []byte, developmentRolesAllowed bool) error {
	_, err := r.pool.Exec(ctx, `
		select identity.create_firebase_challenge_with_roles($1, $2, $3, $4, $5)`,
		firebaseUID, phone, purpose, tokenHash, developmentRolesAllowed)
	return mapDBError(err)
}

func (r *Repository) RegisterWithChallenge(
	ctx context.Context,
	challengeHash []byte,
	passwordHash, displayName string,
	roles []domain.Role,
	sessionHash []byte,
) (ports.RegistrationSession, error) {
	var result ports.RegistrationSession
	err := r.pool.QueryRow(ctx, `
		select user_id::text, expires_at
		from identity.register_firebase_identity($1, $2, $3, $4, $5)`,
		challengeHash, passwordHash, displayName, roleCodes(roles), sessionHash,
	).Scan(&result.UserID, &result.ExpiresAt)
	if err != nil {
		return ports.RegistrationSession{}, mapDBError(err)
	}
	return result, nil
}

func (r *Repository) FindPasswordCredential(ctx context.Context, phone string) (ports.PasswordCredential, error) {
	var credential ports.PasswordCredential
	startedAt := time.Now()
	conn, err := r.pool.Acquire(ctx)
	if err != nil {
		database.LogDBFailure(ctx, r.pool, "identity", "lookup_password_credential", "pool_acquisition", startedAt, err)
		return ports.PasswordCredential{}, mapDBError(err)
	}
	defer conn.Release()
	err = conn.QueryRow(ctx, `
		select user_id::text, password_hash, auth_version
		from identity.lookup_password_credential($1)`, phone,
	).Scan(&credential.UserID, &credential.PasswordHash, &credential.AuthVersion)
	if err != nil {
		return ports.PasswordCredential{}, r.mapDBError(ctx, "lookup_password_credential", startedAt, err)
	}
	return credential, nil
}

func (r *Repository) CreateSession(ctx context.Context, userID string, authVersion int64, tokenHash []byte) (time.Time, error) {
	var expiresAt time.Time
	startedAt := time.Now()
	conn, err := r.pool.Acquire(ctx)
	if err != nil {
		database.LogDBFailure(ctx, r.pool, "identity", "create_session", "pool_acquisition", startedAt, err)
		return time.Time{}, mapDBError(err)
	}
	defer conn.Release()
	err = conn.QueryRow(ctx, `select identity.create_session($1, $2, $3)`, userID, authVersion, tokenHash).Scan(&expiresAt)
	if err != nil {
		return time.Time{}, r.mapDBError(ctx, "create_session", startedAt, err)
	}
	return expiresAt, nil
}

func (r *Repository) LookupSession(ctx context.Context, tokenHash []byte) (string, time.Time, error) {
	var userID string
	var expiresAt time.Time
	startedAt := time.Now()
	conn, err := r.pool.Acquire(ctx)
	if err != nil {
		database.LogDBFailure(ctx, r.pool, "identity", "lookup_session", "pool_acquisition", startedAt, err)
		return "", time.Time{}, mapDBError(err)
	}
	defer conn.Release()
	err = conn.QueryRow(ctx, `
		select user_id::text, expires_at
		from identity.lookup_session($1)`, tokenHash,
	).Scan(&userID, &expiresAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", time.Time{}, ports.ErrInvalidSession
		}
		return "", time.Time{}, r.mapDBError(ctx, "lookup_session", startedAt, err)
	}
	return userID, expiresAt, nil
}

func (r *Repository) RotateSession(ctx context.Context, oldHash, newHash []byte) (time.Time, error) {
	var expiresAt time.Time
	err := r.pool.QueryRow(ctx, `select identity.rotate_session($1, $2)`, oldHash, newHash).Scan(&expiresAt)
	if err != nil {
		return time.Time{}, mapDBError(err)
	}
	return expiresAt, nil
}

func (r *Repository) RevokeSession(ctx context.Context, tokenHash []byte) error {
	_, err := r.pool.Exec(ctx, `select identity.revoke_session($1)`, tokenHash)
	return mapDBError(err)
}

func (r *Repository) CompletePasswordRecovery(ctx context.Context, challengeHash []byte, passwordHash string) (bool, error) {
	var changed bool
	err := r.pool.QueryRow(ctx, `select identity.recover_password_with_firebase($1, $2)`, challengeHash, passwordHash).Scan(&changed)
	if err != nil {
		return false, mapDBError(err)
	}
	return changed, nil
}

func (r *Repository) GetProfile(ctx context.Context, userID string) (domain.Profile, error) {
	if userID == "" {
		return domain.Profile{}, errors.New("database principal ID is required")
	}
	startedAt := time.Now()
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		database.LogDBFailure(ctx, r.pool, "identity", "get_profile_begin", "pool_or_query", startedAt, err)
		return domain.Profile{}, fmt.Errorf("%w: could not begin identity read", ports.ErrDatabaseUnavailable)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()

	// Pipeline the transaction-local principal setup and the RLS-enforced
	// identity read (profile, roles, permissions) into a single network round-trip.
	batch := &pgx.Batch{}
	batch.Queue(`select set_config('request.jwt.claim.sub', $1, true)`, userID)
	batch.Queue(`
		SELECT
			p.display_name,
			coalesce(p.contact_no, ''),
			p.status,
			coalesce(ARRAY(
				SELECT ur.role_code
				FROM identity.user_roles ur
				WHERE ur.user_id = p.id
				ORDER BY ur.role_code
			), ARRAY[]::text[]),
			coalesce(ARRAY(
				SELECT DISTINCT rp.permission_code
				FROM identity.user_roles ur
				JOIN identity.role_permissions rp ON rp.role_code = ur.role_code
				WHERE ur.user_id = p.id
				ORDER BY rp.permission_code
			), ARRAY[]::text[])
		FROM identity.profiles p
		WHERE p.id = $1`, userID)

	results := tx.SendBatch(ctx, batch)
	if _, err := results.Exec(); err != nil {
		_ = results.Close()
		database.LogDBFailure(ctx, r.pool, "identity", "get_profile_principal", "query_execution", startedAt, err)
		return domain.Profile{}, fmt.Errorf("%w: could not establish database identity", ports.ErrDatabaseUnavailable)
	}
	profile := domain.Profile{ID: userID, Roles: []string{}, Permissions: []string{}}
	var roles []string
	var permissions []string
	if err := results.QueryRow().Scan(&profile.DisplayName, &profile.Phone, &profile.Status, &roles, &permissions); err != nil {
		_ = results.Close()
		return domain.Profile{}, r.mapDBError(ctx, "get_profile", startedAt, err)
	}
	if err := results.Close(); err != nil {
		return domain.Profile{}, r.mapDBError(ctx, "get_profile_close", startedAt, err)
	}
	if roles != nil {
		profile.Roles = roles
	}
	if permissions != nil {
		profile.Permissions = permissions
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.Profile{}, errors.New("could not finish identity read")
	}

	// Optional enrichment from migration 007 (email, scoped assignments, extra permissions).
	// Falls back silently if migration 007 has not been applied yet.
	var email string
	var extraPermissions []string
	var assignmentsJSON []byte
	if err := r.pool.QueryRow(ctx, `select email, extra_permissions, assignments from identity.get_user_admin_context($1)`, userID).
		Scan(&email, &extraPermissions, &assignmentsJSON); err == nil {
		profile.Email = email
		if len(extraPermissions) > 0 {
			seen := make(map[string]struct{}, len(profile.Permissions)+len(extraPermissions))
			for _, perm := range profile.Permissions {
				seen[perm] = struct{}{}
			}
			for _, perm := range extraPermissions {
				if _, ok := seen[perm]; !ok {
					seen[perm] = struct{}{}
					profile.Permissions = append(profile.Permissions, perm)
				}
			}
			sort.Strings(profile.Permissions)
		}
		if len(assignmentsJSON) > 0 {
			var assignments []domain.AdminAssignmentSummary
			if json.Unmarshal(assignmentsJSON, &assignments) == nil && len(assignments) > 0 {
				profile.Assignments = assignments
			}
		}
	}
	// Optional enrichment for shared profile fields (migration 020).
	// Falls back silently to columns granted by migrations 002/008 if 020 is not applied yet.
	r.enrichProfileDetails(ctx, userID, &profile)
	return profile, nil
}

func (r *Repository) enrichProfileDetails(ctx context.Context, userID string, profile *domain.Profile) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, tx, userID); err != nil {
		return
	}
	var street, city, district, accountType, nicNo string
	var regDate, dob *time.Time
	err = tx.QueryRow(ctx, `
		SELECT
			coalesce(p.street, ''),
			coalesce(p.city, ''),
			coalesce(p.district, ''),
			coalesce(p.account_type, ''),
			p.reg_date,
			coalesce(pe.nic_no, ''),
			pe.dob
		FROM identity.profiles p
		LEFT JOIN identity.persons pe ON pe.user_id = p.id
		WHERE p.id = $1::uuid`, userID).
		Scan(&street, &city, &district, &accountType, &regDate, &nicNo, &dob)
	if err == nil {
		profile.AddressLine = street
		profile.City = city
		profile.District = district
		profile.AccountType = accountType
		profile.RegisteredAt = regDate
		profile.NICNo = nicNo
		if dob != nil {
			profile.DateOfBirth = dob.Format("2006-01-02")
		}
		_ = tx.Commit(ctx)
		return
	}
	// Roll back failed statement and retry subset granted by migrations 002/008.
	_ = tx.Rollback(ctx)
	fallbackTx, err := r.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return
	}
	defer func() { _ = fallbackTx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, fallbackTx, userID); err != nil {
		return
	}
	if err := fallbackTx.QueryRow(ctx, `
		SELECT
			coalesce(city, ''),
			coalesce(district, ''),
			coalesce(account_type, '')
		FROM identity.profiles
		WHERE id = $1::uuid`, userID).
		Scan(&city, &district, &accountType); err == nil {
		profile.City = city
		profile.District = district
		profile.AccountType = accountType
		_ = fallbackTx.Commit(ctx)
	}
}

func (r *Repository) UpdateProfile(ctx context.Context, userID string, input domain.ProfileUpdateInput) (domain.Profile, error) {
	if userID == "" {
		return domain.Profile{}, errors.New("database principal ID is required")
	}
	startedAt := time.Now()
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		database.LogDBFailure(ctx, r.pool, "identity", "update_profile_begin", "pool_or_query", startedAt, err)
		return domain.Profile{}, fmt.Errorf("%w: could not begin profile update", ports.ErrDatabaseUnavailable)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()

	if err := database.WithPrincipal(ctx, tx, userID); err != nil {
		database.LogDBFailure(ctx, r.pool, "identity", "update_profile_principal", "query_execution", startedAt, err)
		return domain.Profile{}, fmt.Errorf("%w: could not establish database identity", ports.ErrDatabaseUnavailable)
	}
	tag, err := tx.Exec(ctx, `
		UPDATE identity.profiles
		SET display_name = $2,
		    email = NULLIF($3, ''),
		    street = NULLIF($4, ''),
		    city = NULLIF($5, ''),
		    district = NULLIF($6, '')
		WHERE id = $1::uuid
	`, userID, input.DisplayName, input.Email, input.AddressLine, input.City, input.District)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && (pgErr.Code == "42501" || pgErr.Code == "42703" || pgErr.Code == "42P01") {
			database.LogDBFailure(ctx, r.pool, "identity", "update_profile_fallback", "query_execution", startedAt, err)
			_ = tx.Rollback(ctx)
			return r.updateBasicProfile(ctx, userID, input.DisplayName, input.Email, startedAt)
		}
		return domain.Profile{}, r.mapDBError(ctx, "update_profile", startedAt, err)
	}
	if tag.RowsAffected() == 0 {
		return domain.Profile{}, domain.ErrAccountUnavailable
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO identity.persons (user_id, nic_no, dob)
		VALUES ($1::uuid, NULLIF($2, ''), NULLIF($3, '')::date)
		ON CONFLICT (user_id) DO UPDATE SET nic_no = EXCLUDED.nic_no, dob = EXCLUDED.dob
	`, userID, input.NICNo, input.DateOfBirth); err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && (pgErr.Code == "42501" || pgErr.Code == "42703" || pgErr.Code == "42P01") {
			database.LogDBFailure(ctx, r.pool, "identity", "update_profile_nic_fallback", "query_execution", startedAt, err)
			_ = tx.Rollback(ctx)
			return r.updateBasicProfile(ctx, userID, input.DisplayName, input.Email, startedAt)
		}
		if errors.As(err, &pgErr) && pgErr.Code == "23505" &&
			(strings.Contains(pgErr.ConstraintName, "nic_no") || strings.Contains(pgErr.Detail, "nic_no")) {
			return domain.Profile{}, domain.ErrNICConflict
		}
		return domain.Profile{}, r.mapDBError(ctx, "update_profile_nic", startedAt, err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.Profile{}, errors.New("could not finish profile update")
	}
	return r.GetProfile(ctx, userID)
}

func (r *Repository) updateBasicProfile(ctx context.Context, userID, displayName, email string, startedAt time.Time) (domain.Profile, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		database.LogDBFailure(ctx, r.pool, "identity", "update_profile_basic_begin", "pool_or_query", startedAt, err)
		return domain.Profile{}, fmt.Errorf("%w: could not begin profile update", ports.ErrDatabaseUnavailable)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()

	if err := database.WithPrincipal(ctx, tx, userID); err != nil {
		database.LogDBFailure(ctx, r.pool, "identity", "update_profile_basic_principal", "query_execution", startedAt, err)
		return domain.Profile{}, fmt.Errorf("%w: could not establish database identity", ports.ErrDatabaseUnavailable)
	}
	tag, err := tx.Exec(ctx, `
		UPDATE identity.profiles
		SET display_name = $2,
		    email = NULLIF($3, '')
		WHERE id = $1::uuid
	`, userID, displayName, email)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "42501" {
			database.LogDBFailure(ctx, r.pool, "identity", "update_profile_basic_denied", "query_execution", startedAt, err)
			return domain.Profile{}, domain.ErrProfileSchemaNotReady
		}
		return domain.Profile{}, r.mapDBError(ctx, "update_profile_basic", startedAt, err)
	}
	if tag.RowsAffected() == 0 {
		var status string
		if scanErr := tx.QueryRow(ctx, `SELECT status FROM identity.profiles WHERE id = $1::uuid`, userID).Scan(&status); scanErr == nil && status == "active" {
			return domain.Profile{}, domain.ErrProfileSchemaNotReady
		}
		return domain.Profile{}, domain.ErrAccountUnavailable
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.Profile{}, errors.New("could not finish profile update")
	}
	return r.GetProfile(ctx, userID)
}

func roleCodes(roles []domain.Role) []string {
	codes := make([]string, len(roles))
	for i, role := range roles {
		codes[i] = string(role)
	}
	return codes
}

func (r *Repository) mapDBError(ctx context.Context, operation string, startedAt time.Time, err error) error {
	if err == nil {
		return nil
	}
	database.LogDBFailure(ctx, r.pool, "identity", operation, "pool_or_query", startedAt, err)
	return mapDBError(err)
}

func mapDBError(err error) error {
	if err == nil {
		return nil
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "AG001":
			return domain.ErrInvalidRole
		case "23505":
			return fmt.Errorf("%w: unique identity field", ports.ErrRegistrationConflict)
		case "40001":
			return ports.ErrAuthVersionChanged
		case "28000", "P0002":
			return ports.ErrInvalidChallenge
		case "02000":
			return domain.ErrAccountUnavailable
		}
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrAccountUnavailable
	}
	return fmt.Errorf("%w: identity database operation failed", ports.ErrDatabaseUnavailable)
}

var _ ports.IdentityRepository = (*Repository)(nil)
var _ ports.ProfileRepository = (*Repository)(nil)
