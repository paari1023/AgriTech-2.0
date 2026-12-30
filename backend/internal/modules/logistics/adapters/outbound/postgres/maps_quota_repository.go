package postgres

import (
	"context"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/database"
)

// MapsQuotaRepository persists daily Google Maps API call counts in Postgres
// (table: logistics.maps_daily_quota, added in migration 021).
// Contains NO personal data.
type MapsQuotaRepository struct {
	pool *database.Pool
}

func NewMapsQuotaRepository(pool *database.Pool) *MapsQuotaRepository {
	return &MapsQuotaRepository{pool: pool}
}

func (r *MapsQuotaRepository) IncrementAndCheck(ctx context.Context, day time.Time, service string, limit int) (bool, error) {
	if r == nil || r.pool == nil {
		return true, nil
	}
	var allowed bool
	err := r.pool.QueryRow(ctx, `
		WITH upserted AS (
			INSERT INTO logistics.maps_daily_quota (quota_day, service, call_count, capped, updated_at)
			VALUES ($1::date, $2, 1, false, now())
			ON CONFLICT (quota_day, service) DO UPDATE
			SET call_count = CASE
				WHEN logistics.maps_daily_quota.capped OR logistics.maps_daily_quota.call_count >= $3
					THEN logistics.maps_daily_quota.call_count
				ELSE logistics.maps_daily_quota.call_count + 1
			END,
			updated_at = now()
			RETURNING call_count, capped
		)
		SELECT NOT capped AND call_count <= $3 FROM upserted
	`, day.Format("2006-01-02"), service, limit).Scan(&allowed)
	return allowed, err
}

func (r *MapsQuotaRepository) MarkCapped(ctx context.Context, day time.Time, service string) error {
	if r == nil || r.pool == nil {
		return nil
	}
	_, err := r.pool.Exec(ctx, `
		INSERT INTO logistics.maps_daily_quota (quota_day, service, call_count, capped, updated_at)
		VALUES ($1::date, $2, 0, true, now())
		ON CONFLICT (quota_day, service) DO UPDATE
		SET capped = true, updated_at = now()
	`, day.Format("2006-01-02"), service)
	return err
}
