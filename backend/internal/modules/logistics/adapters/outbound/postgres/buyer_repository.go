package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
)

type BuyerRepository struct {
	pool *database.Pool
}

func NewBuyerRepository(pool *database.Pool) *BuyerRepository {
	return &BuyerRepository{pool: pool}
}

func (r *BuyerRepository) ListDeliveries(ctx context.Context, buyerID string) (result []domain.BuyerDelivery, err error) {
	startedAt := time.Now()
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		database.LogDBFailure(ctx, r.pool, "logistics", "buyer_list_deliveries_begin", "pool_or_query", startedAt, err)
		return nil, mapBuyerLogisticsError(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, tx, buyerID); err != nil {
		database.LogDBFailure(ctx, r.pool, "logistics", "buyer_list_deliveries_principal", "query_execution", startedAt, err)
		return nil, mapBuyerLogisticsError(err)
	}
	rows, err := tx.Query(ctx, `
		SELECT delivery.id::text, coalesce(delivery.harvest_order_id::text, ''),
		  lower(coalesce(delivery.delivery_status, 'requested')),
		  coalesce(delivery.requested_date, now()),
		  delivery.estimated_arrival_time
		FROM logistics.deliveries delivery
		JOIN market.harvest_orders order_record
		  ON order_record.id = delivery.harvest_order_id
		WHERE order_record.buyer_id = $1::uuid
		ORDER BY delivery.requested_date DESC NULLS LAST, delivery.id DESC
		LIMIT 100`, buyerID)
	if err != nil {
		database.LogDBFailure(ctx, r.pool, "logistics", "buyer_list_deliveries", "pool_or_query", startedAt, err)
		return nil, mapBuyerLogisticsError(err)
	}
	result = make([]domain.BuyerDelivery, 0)
	deliveryIDs := make([]string, 0)
	indexByID := make(map[string]int)
	for rows.Next() {
		var item domain.BuyerDelivery
		item.Tracking = make([]domain.BuyerTracking, 0)
		if err := rows.Scan(
			&item.ID, &item.OrderID, &item.Status, &item.RequestedAt, &item.EstimatedArrival,
		); err != nil {
			rows.Close()
			database.LogDBFailure(ctx, r.pool, "logistics", "buyer_list_deliveries_scan", "query_execution", startedAt, err)
			return nil, mapBuyerLogisticsError(err)
		}
		indexByID[item.ID] = len(result)
		deliveryIDs = append(deliveryIDs, item.ID)
		result = append(result, item)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		database.LogDBFailure(ctx, r.pool, "logistics", "buyer_list_deliveries_rows", "query_execution", startedAt, err)
		return nil, mapBuyerLogisticsError(err)
	}
	rows.Close()

	// Single batched query eliminates N+1 tracking lookups.
	if len(deliveryIDs) > 0 {
		trackingRows, err := tx.Query(ctx, `
			SELECT delivery_id::text, coalesce(status_note, ''), coalesce(log_time, now())
			FROM logistics.tracking_logs
			WHERE delivery_id = ANY($1::uuid[])
			ORDER BY delivery_id, log_time DESC`, deliveryIDs)
		if err != nil {
			database.LogDBFailure(ctx, r.pool, "logistics", "buyer_list_tracking_batch", "pool_or_query", startedAt, err)
			return nil, mapBuyerLogisticsError(err)
		}
		for trackingRows.Next() {
			var deliveryID string
			var event domain.BuyerTracking
			if err := trackingRows.Scan(&deliveryID, &event.StatusNote, &event.RecordedAt); err != nil {
				trackingRows.Close()
				return nil, mapBuyerLogisticsError(err)
			}
			if idx, ok := indexByID[deliveryID]; ok && len(result[idx].Tracking) < 20 {
				result[idx].Tracking = append(result[idx].Tracking, event)
			}
		}
		if err := trackingRows.Err(); err != nil {
			trackingRows.Close()
			return nil, mapBuyerLogisticsError(err)
		}
		trackingRows.Close()
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, mapBuyerLogisticsError(err)
	}
	return result, nil
}

func mapBuyerLogisticsError(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return errors.New("delivery not found")
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "42501" {
		return errors.New("delivery access is unavailable")
	}
	return errors.New("Buyer delivery query failed")
}

var _ ports.BuyerRepository = (*BuyerRepository)(nil)
