package postgres

import (
	"errors"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/domain"
)

func TestMapDBErrorMapsMissingSchemaToErrSchemaNotReady(t *testing.T) {
	for _, code := range []string{"42P01", "42703", "42883"} {
		err := mapDBError(&pgconn.PgError{Code: code})
		if !errors.Is(err, domain.ErrSchemaNotReady) {
			t.Fatalf("SQLSTATE %s: expected ErrSchemaNotReady, got %v", code, err)
		}
	}
}
