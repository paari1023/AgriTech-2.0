package database

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/shared/middleware"
)

func (p *Pool) LogDiagnostics(ctx context.Context, operation string) {
	stats := p.Stat()
	slog.Info("database pool diagnostics",
		"request_id", middleware.RequestIDFrom(ctx),
		"operation", operation,
		"total_connections", stats.TotalConns(),
		"acquired_connections", stats.AcquiredConns(),
		"idle_connections", stats.IdleConns(),
		"maximum_connections", stats.MaxConns(),
		"acquire_duration_ms", stats.AcquireDuration().Milliseconds(),
		"empty_acquire_count", stats.EmptyAcquireCount())
}

func LogDBFailure(ctx context.Context, pool *Pool, module, operation, phase string, startedAt time.Time, err error) {
	sqlState := ""
	category := "other"
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		sqlState = pgErr.Code
		category = pgErrorCategory(pgErr.Code)
		phase = "query_execution"
	} else if phase == "pool_or_query" {
		if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
			if pool != nil {
				stats := pool.Stat()
				if stats.AcquiredConns() >= stats.MaxConns() {
					phase = "pool_acquisition"
				} else {
					phase = "query_execution"
				}
			} else {
				phase = "query_execution"
			}
		} else {
			phase = "query_execution"
		}
	}

	attrs := []any{
		"request_id", middleware.RequestIDFrom(ctx),
		"module", module,
		"operation", operation,
		"sqlstate", sqlState,
		"error_category", category,
		"phase", phase,
		"duration_ms", time.Since(startedAt).Milliseconds(),
		"error_type", fmt.Sprintf("%T", err),
		"error", err.Error(),
	}
	slog.Error("database operation failed", attrs...)
	if pool != nil {
		pool.LogDiagnostics(ctx, operation)
	}
}

func pgErrorCategory(code string) string {
	if len(code) < 2 {
		return "postgresql"
	}
	switch code[:2] {
	case "08":
		return "connection_exception"
	case "23":
		return "integrity_constraint"
	case "28":
		return "invalid_authorization"
	case "40":
		return "transaction"
	case "42", "38":
		return "syntax_or_function"
	case "53":
		return "insufficient_resources"
	case "57":
		return "operator_intervention"
	case "58":
		return "system_error"
	default:
		if code == "42501" {
			return "insufficient_privilege"
		}
		return "postgresql"
	}
}
