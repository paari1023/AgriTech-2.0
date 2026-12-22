package postgres

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
)

type SellerRepository struct {
	pool *database.Pool
}

func NewSellerRepository(pool *database.Pool) *SellerRepository {
	return &SellerRepository{pool: pool}
}

func (r *SellerRepository) ListDeliveries(ctx context.Context, sellerID string) (result []domain.SellerDelivery, err error) {
	startedAt := time.Now()
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		database.LogDBFailure(ctx, r.pool, "logistics", "seller_list_deliveries_begin", "pool_or_query", startedAt, err)
		return nil, mapSellerLogisticsError(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, tx, sellerID); err != nil {
		database.LogDBFailure(ctx, r.pool, "logistics", "seller_list_deliveries_principal", "query_execution", startedAt, err)
		return nil, mapSellerLogisticsError(err)
	}
	rows, err := tx.Query(ctx, `
		SELECT delivery.id::text, coalesce(delivery.harvest_order_id::text, ''),
		  lower(coalesce(delivery.delivery_status, 'requested')),
		  coalesce(delivery.vehicle_type, ''),
		  coalesce(delivery.pickup_address, ''),
		  coalesce(delivery.drop_address, ''),
		  coalesce(delivery.notes, ''),
		  coalesce(delivery.cargo_qty, 0)::float8,
		  coalesce(delivery.requested_date, now()),
		  delivery.pickup_time,
		  delivery.arrival_time,
		  delivery.estimated_arrival_time
		FROM logistics.deliveries delivery
		JOIN market.harvest_orders ord ON ord.id = delivery.harvest_order_id
		JOIN market.market_listings listing ON listing.id = ord.listing_id
		WHERE listing.seller_id = $1::uuid
		ORDER BY delivery.requested_date DESC NULLS LAST, delivery.id DESC
		LIMIT 100`, sellerID)
	if err != nil {
		database.LogDBFailure(ctx, r.pool, "logistics", "seller_list_deliveries", "pool_or_query", startedAt, err)
		return nil, mapSellerLogisticsError(err)
	}
	result = make([]domain.SellerDelivery, 0)
	deliveryIDs := make([]string, 0)
	indexByID := make(map[string]int)
	for rows.Next() {
		var item domain.SellerDelivery
		item.Tracking = make([]domain.BuyerTracking, 0)
		if err := rows.Scan(
			&item.ID, &item.OrderID, &item.Status, &item.VehicleType,
			&item.PickupAddress, &item.DropAddress, &item.Notes, &item.CargoQty,
			&item.RequestedAt, &item.PickupTime, &item.ArrivalTime, &item.EstimatedArrival,
		); err != nil {
			rows.Close()
			return nil, mapSellerLogisticsError(err)
		}
		indexByID[item.ID] = len(result)
		deliveryIDs = append(deliveryIDs, item.ID)
		result = append(result, item)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, mapSellerLogisticsError(err)
	}
	rows.Close()

	if len(deliveryIDs) > 0 {
		trackingRows, err := tx.Query(ctx, `
			SELECT delivery_id::text, coalesce(status_note, ''), coalesce(log_time, now())
			FROM logistics.tracking_logs
			WHERE delivery_id = ANY($1::uuid[])
			ORDER BY delivery_id, log_time DESC`, deliveryIDs)
		if err != nil {
			database.LogDBFailure(ctx, r.pool, "logistics", "seller_list_tracking_batch", "pool_or_query", startedAt, err)
			return nil, mapSellerLogisticsError(err)
		}
		for trackingRows.Next() {
			var deliveryID string
			var event domain.BuyerTracking
			if err := trackingRows.Scan(&deliveryID, &event.StatusNote, &event.RecordedAt); err != nil {
				trackingRows.Close()
				return nil, mapSellerLogisticsError(err)
			}
			if idx, ok := indexByID[deliveryID]; ok && len(result[idx].Tracking) < 20 {
				result[idx].Tracking = append(result[idx].Tracking, event)
			}
		}
		if err := trackingRows.Err(); err != nil {
			trackingRows.Close()
			return nil, mapSellerLogisticsError(err)
		}
		trackingRows.Close()
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, mapSellerLogisticsError(err)
	}
	return result, nil
}

func (r *SellerRepository) RequestDelivery(
	ctx context.Context,
	sellerID,
	orderID string,
	input domain.RequestSellerDelivery,
) (result domain.SellerDelivery, err error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, tx, sellerID); err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, "logistics-order:"+orderID); err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}

	var cargoQty float64
	var orderStatus string
	var defaultPickup string
	var defaultDrop string
	err = tx.QueryRow(ctx, `
		SELECT ord.quantity::float8,
		  CASE
		    WHEN lower(ord.status) = 'awaiting_payment'
		      AND ord.hold_expires_at <= statement_timestamp() THEN 'expired'
		    ELSE lower(coalesce(ord.status, 'pending'))
		  END,
		  coalesce(nullif(btrim(listing.location), ''), ''),
		  coalesce(ord.buyer_delivery_address, '')
		FROM market.harvest_orders ord
		JOIN market.market_listings listing ON listing.id = ord.listing_id
		WHERE ord.id = $1::uuid AND listing.seller_id = $2::uuid`,
		orderID, sellerID,
	).Scan(&cargoQty, &orderStatus, &defaultPickup, &defaultDrop)
	if err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}
	if orderStatus == "cancelled" || orderStatus == "rejected" || orderStatus == "refunded" || orderStatus == "expired" || orderStatus == "delivered" {
		return domain.SellerDelivery{}, domain.ErrConflict
	}

	var existingID string
	checkErr := tx.QueryRow(ctx, `
		SELECT id::text FROM logistics.deliveries
		WHERE harvest_order_id = $1::uuid
		ORDER BY requested_date DESC LIMIT 1`, orderID).Scan(&existingID)
	if checkErr == nil {
		return domain.SellerDelivery{}, domain.ErrConflict
	}
	if !errors.Is(checkErr, pgx.ErrNoRows) {
		return domain.SellerDelivery{}, mapSellerLogisticsError(checkErr)
	}

	pickupAddress := input.PickupAddress
	if pickupAddress == "" {
		pickupAddress = defaultPickup
	}
	dropAddress := input.DropAddress
	if dropAddress == "" {
		dropAddress = defaultDrop
	}
	var estimatedArrival *time.Time
	if input.PickupTime != nil {
		eta := input.PickupTime.Add(6 * time.Hour)
		estimatedArrival = &eta
	}

	err = tx.QueryRow(ctx, `
		INSERT INTO logistics.deliveries (
		  requester_id, harvest_order_id, cargo_qty, delivery_status,
		  pickup_time, estimated_arrival_time, pickup_address, drop_address,
		  vehicle_type, notes
		)
		VALUES ($1::uuid, $2::uuid, $3, 'requested', $4, $5, nullif($6, ''), nullif($7, ''), $8, nullif($9, ''))
		RETURNING id::text, harvest_order_id::text, lower(delivery_status),
		  coalesce(vehicle_type, ''), coalesce(pickup_address, ''),
		  coalesce(drop_address, ''), coalesce(notes, ''),
		  cargo_qty::float8, requested_date, pickup_time, arrival_time, estimated_arrival_time`,
		sellerID, orderID, cargoQty, input.PickupTime, estimatedArrival,
		pickupAddress, dropAddress, input.VehicleType, input.Notes,
	).Scan(
		&result.ID, &result.OrderID, &result.Status, &result.VehicleType,
		&result.PickupAddress, &result.DropAddress, &result.Notes,
		&result.CargoQty, &result.RequestedAt, &result.PickupTime,
		&result.ArrivalTime, &result.EstimatedArrival,
	)
	if err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}

	note := "Transport requested (" + input.VehicleType + ")"
	if _, err := tx.Exec(ctx, `
		INSERT INTO logistics.tracking_logs (delivery_id, status_note)
		VALUES ($1::uuid, $2)`, result.ID, note); err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}
	tracking, err := loadDeliveryTracking(ctx, tx, result.ID)
	if err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}
	result.Tracking = tracking

	if err := tx.Commit(ctx); err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}
	return result, nil
}

func (r *SellerRepository) UpdateDeliveryStatus(
	ctx context.Context,
	sellerID,
	deliveryID,
	nextStatus,
	note string,
) (result domain.SellerDelivery, err error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, tx, sellerID); err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, "logistics-delivery:"+deliveryID); err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}

	var currentStatus string
	var orderID string
	err = tx.QueryRow(ctx, `
		SELECT lower(coalesce(delivery.delivery_status, 'requested')), delivery.harvest_order_id::text
		FROM logistics.deliveries delivery
		JOIN market.harvest_orders ord ON ord.id = delivery.harvest_order_id
		JOIN market.market_listings listing ON listing.id = ord.listing_id
		WHERE delivery.id = $1::uuid AND listing.seller_id = $2::uuid`,
		deliveryID, sellerID,
	).Scan(&currentStatus, &orderID)
	if err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}
	if !domain.CanAdvanceDeliveryStatus(currentStatus, nextStatus) {
		return domain.SellerDelivery{}, domain.ErrConflict
	}

	err = tx.QueryRow(ctx, `
		UPDATE logistics.deliveries
		SET delivery_status = $2,
		    pickup_time = CASE WHEN $2 = 'in_transit' AND pickup_time IS NULL THEN now() ELSE pickup_time END,
		    arrival_time = CASE WHEN $2 = 'delivered' THEN now() ELSE arrival_time END
		WHERE id = $1::uuid
		RETURNING id::text, harvest_order_id::text, lower(delivery_status),
		  coalesce(vehicle_type, ''), coalesce(pickup_address, ''),
		  coalesce(drop_address, ''), coalesce(notes, ''),
		  coalesce(cargo_qty, 0)::float8, requested_date, pickup_time, arrival_time, estimated_arrival_time`,
		deliveryID, nextStatus,
	).Scan(
		&result.ID, &result.OrderID, &result.Status, &result.VehicleType,
		&result.PickupAddress, &result.DropAddress, &result.Notes,
		&result.CargoQty, &result.RequestedAt, &result.PickupTime,
		&result.ArrivalTime, &result.EstimatedArrival,
	)
	if err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}

	if nextStatus == "in_transit" || nextStatus == "delivered" {
		if _, err := tx.Exec(ctx, `
			UPDATE market.harvest_orders
			SET status = $2
			WHERE id = $1::uuid AND lower(status) NOT IN ('cancelled', 'rejected', 'refunded')`,
			orderID, nextStatus); err != nil {
			return domain.SellerDelivery{}, mapSellerLogisticsError(err)
		}
	}

	if strings.TrimSpace(note) == "" {
		switch nextStatus {
		case "assigned":
			note = "Transport vehicle assigned for pickup"
		case "in_transit":
			note = "Shipment picked up and in transit"
		case "delivered":
			note = "Shipment delivered to destination"
		}
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO logistics.tracking_logs (delivery_id, status_note)
		VALUES ($1::uuid, $2)`, deliveryID, note); err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}

	tracking, err := loadDeliveryTracking(ctx, tx, deliveryID)
	if err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}
	result.Tracking = tracking

	if err := tx.Commit(ctx); err != nil {
		return domain.SellerDelivery{}, mapSellerLogisticsError(err)
	}
	return result, nil
}

func loadDeliveryTracking(ctx context.Context, tx pgx.Tx, deliveryID string) ([]domain.BuyerTracking, error) {
	rows, err := tx.Query(ctx, `
		SELECT status_note, log_time
		FROM logistics.tracking_logs
		WHERE delivery_id = $1::uuid
		ORDER BY log_time DESC
		LIMIT 20`, deliveryID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	events := make([]domain.BuyerTracking, 0)
	for rows.Next() {
		var event domain.BuyerTracking
		if err := rows.Scan(&event.StatusNote, &event.RecordedAt); err != nil {
			return nil, err
		}
		events = append(events, event)
	}
	return events, rows.Err()
}

func mapSellerLogisticsError(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrNotFound
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "22P02", "22003", "22007", "22023":
			return domain.ErrInvalidInput
		case "23505", "40001", "40P01":
			return domain.ErrConflict
		}
	}
	return errors.New("Seller logistics operation failed")
}

var _ ports.SellerRepository = (*SellerRepository)(nil)
