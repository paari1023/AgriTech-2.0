package postgres

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
)

type locationSchemaCapabilities struct {
	listingLocationRead     bool
	listingLocationWrite    bool
	orderLocationRead       bool
	orderLocationWrite      bool
	orderStatusHistoryRead  bool
	orderStatusHistoryWrite bool
	checkedAt               time.Time
}

const schemaCapabilitiesTTL = 30 * time.Second

var (
	schemaCapabilitiesMu    sync.Mutex
	schemaCapabilitiesCache = make(map[*database.Pool]locationSchemaCapabilities)
)

const detectLocationCapabilitiesQuery = `
	SELECT
	  (
	    SELECT count(*) = 4
	    FROM pg_catalog.pg_attribute a
	    JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
	    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
	    WHERE n.nspname = 'market'
	      AND c.relname = 'market_listings'
	      AND a.attname IN ('nearest_town', 'pickup_address', 'pickup_lat', 'pickup_lng')
	      AND a.attnum > 0
	      AND NOT a.attisdropped
	      AND pg_catalog.has_column_privilege(current_user, c.oid, a.attnum, 'SELECT')
	  ),
	  (
	    SELECT count(*) = 4
	    FROM pg_catalog.pg_attribute a
	    JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
	    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
	    WHERE n.nspname = 'market'
	      AND c.relname = 'market_listings'
	      AND a.attname IN ('nearest_town', 'pickup_address', 'pickup_lat', 'pickup_lng')
	      AND a.attnum > 0
	      AND NOT a.attisdropped
	      AND pg_catalog.has_column_privilege(current_user, c.oid, a.attnum, 'SELECT')
	      AND pg_catalog.has_column_privilege(current_user, c.oid, a.attnum, 'INSERT')
	      AND pg_catalog.has_column_privilege(current_user, c.oid, a.attnum, 'UPDATE')
	  ),
	  (
	    SELECT count(*) = 3
	    FROM pg_catalog.pg_attribute a
	    JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
	    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
	    WHERE n.nspname = 'market'
	      AND c.relname = 'harvest_orders'
	      AND a.attname IN ('delivery_nearest_town', 'delivery_lat', 'delivery_lng')
	      AND a.attnum > 0
	      AND NOT a.attisdropped
	      AND pg_catalog.has_column_privilege(current_user, c.oid, a.attnum, 'SELECT')
	  ),
	  (
	    SELECT count(*) = 3
	    FROM pg_catalog.pg_attribute a
	    JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
	    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
	    WHERE n.nspname = 'market'
	      AND c.relname = 'harvest_orders'
	      AND a.attname IN ('delivery_nearest_town', 'delivery_lat', 'delivery_lng')
	      AND a.attnum > 0
	      AND NOT a.attisdropped
	      AND pg_catalog.has_column_privilege(current_user, c.oid, a.attnum, 'SELECT')
	      AND pg_catalog.has_column_privilege(current_user, c.oid, a.attnum, 'INSERT')
	  ),
	  (
	    SELECT count(*) = 6
	    FROM pg_catalog.pg_attribute a
	    JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
	    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
	    WHERE n.nspname = 'market'
	      AND c.relname = 'harvest_order_status_history'
	      AND a.attname IN ('id', 'order_id', 'status', 'note', 'actor_id', 'recorded_at')
	      AND a.attnum > 0
	      AND NOT a.attisdropped
	      AND pg_catalog.has_column_privilege(current_user, c.oid, a.attnum, 'SELECT')
	  ),
	  (
	    SELECT count(*) = 4
	    FROM pg_catalog.pg_attribute a
	    JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
	    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
	    WHERE n.nspname = 'market'
	      AND c.relname = 'harvest_order_status_history'
	      AND a.attname IN ('order_id', 'status', 'note', 'actor_id')
	      AND a.attnum > 0
	      AND NOT a.attisdropped
	      AND pg_catalog.has_column_privilege(current_user, c.oid, a.attnum, 'INSERT')
	  )`

func resolveLocationCapabilities(
	ctx context.Context,
	pool *database.Pool,
	tx pgx.Tx,
) (locationSchemaCapabilities, error) {
	if pool != nil {
		schemaCapabilitiesMu.Lock()
		cached, ok := schemaCapabilitiesCache[pool]
		schemaCapabilitiesMu.Unlock()
		if ok && time.Since(cached.checkedAt) < schemaCapabilitiesTTL {
			return cached, nil
		}
	}

	var caps locationSchemaCapabilities
	err := tx.QueryRow(ctx, detectLocationCapabilitiesQuery).Scan(
		&caps.listingLocationRead,
		&caps.listingLocationWrite,
		&caps.orderLocationRead,
		&caps.orderLocationWrite,
		&caps.orderStatusHistoryRead,
		&caps.orderStatusHistoryWrite,
	)
	if err != nil {
		return locationSchemaCapabilities{}, err
	}
	caps.checkedAt = time.Now()

	if pool != nil {
		schemaCapabilitiesMu.Lock()
		schemaCapabilitiesCache[pool] = caps
		schemaCapabilitiesMu.Unlock()
	}
	return caps, nil
}

func invalidateLocationCapabilitiesIfSchemaError(pool *database.Pool, err error) {
	if pool == nil || err == nil {
		return
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && (pgErr.Code == "42703" || pgErr.Code == "42501") {
		schemaCapabilitiesMu.Lock()
		delete(schemaCapabilitiesCache, pool)
		schemaCapabilitiesMu.Unlock()
	}
}
