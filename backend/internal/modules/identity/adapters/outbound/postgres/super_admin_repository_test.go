package postgres

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

func TestMapSuperAdminOpErrorClassifiesTimeoutsConflictsAndRedactsSecrets(t *testing.T) {
	t.Run("duplicate unique constraint maps to ErrResourceConflict", func(t *testing.T) {
		err := mapSuperAdminOpError("admin_create_invitation", &pgconn.PgError{
			Code:           "23505",
			ConstraintName: "admin_invitations_pending_uniq",
		})
		if !errors.Is(err, domain.ErrResourceConflict) {
			t.Fatalf("got %v; want ErrResourceConflict", err)
		}
	})

	t.Run("context deadline exceeded maps to ErrDatabaseTimeout with operation metadata", func(t *testing.T) {
		err := mapSuperAdminOpError("admin_create_invitation", context.DeadlineExceeded)
		if !errors.Is(err, ports.ErrDatabaseTimeout) {
			t.Fatalf("got %v; want ErrDatabaseTimeout", err)
		}
		var dbErr *ports.DatabaseOperationError
		if !errors.As(err, &dbErr) || dbErr.Operation != "admin_create_invitation" || dbErr.Category != "deadline_exceeded" {
			t.Fatalf("unexpected DatabaseOperationError: %#v", dbErr)
		}
	})

	t.Run("context canceled maps to ErrRequestCanceled", func(t *testing.T) {
		err := mapSuperAdminOpError("admin_create_invitation", context.Canceled)
		if !errors.Is(err, ports.ErrRequestCanceled) {
			t.Fatalf("got %v; want ErrRequestCanceled", err)
		}
	})

	t.Run("postgres statement_timeout and lock_not_available map to ErrDatabaseTimeout", func(t *testing.T) {
		for _, tc := range []struct {
			code     string
			category string
		}{
			{"57014", "statement_timeout"},
			{"55P03", "lock_timeout"},
		} {
			err := mapSuperAdminOpError("admin_create_invitation", &pgconn.PgError{Code: tc.code})
			if !errors.Is(err, ports.ErrDatabaseTimeout) {
				t.Fatalf("code %s: got %v; want ErrDatabaseTimeout", tc.code, err)
			}
			var dbErr *ports.DatabaseOperationError
			if !errors.As(err, &dbErr) || dbErr.SQLState != tc.code || dbErr.Category != tc.category {
				t.Fatalf("code %s: unexpected dbErr %#v", tc.code, dbErr)
			}
		}
	})

	t.Run("connection drop and pool exhaustion map to ErrDatabaseUnavailable", func(t *testing.T) {
		for _, code := range []string{"08006", "53300", "57P01"} {
			err := mapSuperAdminOpError("admin_create_invitation", &pgconn.PgError{Code: code})
			if !errors.Is(err, ports.ErrDatabaseUnavailable) {
				t.Fatalf("code %s: got %v; want ErrDatabaseUnavailable", code, err)
			}
		}
	})

	t.Run("driver error text containing secrets is never exposed in mapped error", func(t *testing.T) {
		const secretToken = "synthetic-raw-token-must-never-appear"
		err := mapSuperAdminOpError("admin_create_invitation", errors.New("unexpected driver failure for "+secretToken))
		if strings.Contains(err.Error(), secretToken) {
			t.Fatalf("mapped error leaked secret text: %q", err.Error())
		}
	})

	t.Run("ambiguous column pg_error captures safe diagnostics and redacts sensitive literals", func(t *testing.T) {
		err := mapSuperAdminOpError("accept_admin_invitation_new_user", &pgconn.PgError{
			Code:       "42702",
			Message:    `column reference "user_id" is ambiguous`,
			Where:      `PL/pgSQL function identity.accept_admin_invitation_new_user(bytea,text,bytea,text,text,bytea) line 76 at SQL statement`,
			Routine:    "plpgsql_post_column_ref",
			SchemaName: "identity",
			TableName:  "user_roles",
			ColumnName: "user_id",
		})
		var dbErr *ports.DatabaseOperationError
		if !errors.As(err, &dbErr) {
			t.Fatalf("expected DatabaseOperationError, got %T (%v)", err, err)
		}
		if dbErr.Operation != "accept_admin_invitation_new_user" ||
			dbErr.Category != "pg_error" ||
			dbErr.SQLState != "42702" ||
			dbErr.Column != "user_id" ||
			dbErr.Routine != "plpgsql_post_column_ref" ||
			!strings.Contains(dbErr.PGMessage, `column reference "user_id" is ambiguous`) ||
			!strings.Contains(dbErr.PGWhere, "identity.accept_admin_invitation_new_user") {
			t.Fatalf("unexpected diagnostic metadata: %#v", dbErr)
		}

		// Sanitizer must strip emails, phones, JWTs, Argon2 hashes, and hex blobs.
		sanitized := sanitizePGDiagnostic(
			`error for officer@agritech.lk +94771234567 $argon2id$v=19$m=65536,t=3,p=1$salt$hash eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig \x0123456789abcdef0123456789abcdef`,
		)
		for _, forbidden := range []string{"officer@agritech.lk", "+94771234567", "$argon2id$", "eyJhbGciOiJSUzI1NiJ9", `\x0123456789abcdef`} {
			if strings.Contains(sanitized, forbidden) {
				t.Fatalf("sanitizePGDiagnostic leaked sensitive value %q in %q", forbidden, sanitized)
			}
		}
	})
}
