package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/domain"
)

type BuyerRepository struct {
	pool *database.Pool
}

func NewBuyerRepository(pool *database.Pool) *BuyerRepository {
	return &BuyerRepository{pool: pool}
}

func (r *BuyerRepository) ListFacilities(ctx context.Context, buyerID string) (result []domain.Facility, err error) {
	err = r.withPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT warehouse.id::text, warehouse.warehouse_name, coalesce(warehouse.region, ''),
			  coalesce(warehouse.address, ''),
			  coalesce(sum(inventory.buyer_available_storage_capacity(
			    warehouse.id, bay.id, current_date, current_date
			  )), 0)::float8,
			  min(bay.rate_per_kg_day)::float8,
			  coalesce(string_agg(distinct bay.storage_conditions, ', '), '')
			FROM inventory.warehouses warehouse
			LEFT JOIN inventory.bay_profiles bay ON bay.warehouse_id = warehouse.id
			  AND bay.availability IS TRUE
			WHERE warehouse.availability IS TRUE
			  AND lower(warehouse.verification_status) = 'verified'
			GROUP BY warehouse.id
			ORDER BY warehouse.region, warehouse.warehouse_name`)
		if err != nil {
			return mapBuyerInventoryError(err)
		}
		defer rows.Close()
		result = make([]domain.Facility, 0)
		for rows.Next() {
			var facility domain.Facility
			if err := rows.Scan(
				&facility.ID, &facility.Name, &facility.Region, &facility.Address,
				&facility.AvailableCapacityKg, &facility.RatePerKgDay, &facility.Conditions,
			); err != nil {
				return mapBuyerInventoryError(err)
			}
			result = append(result, facility)
		}
		return mapBuyerInventoryError(rows.Err())
	})
	return result, err
}

func (r *BuyerRepository) ListBookings(ctx context.Context, buyerID string) (result []domain.Booking, err error) {
	err = r.withPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT booking.id::text, warehouse.id::text, warehouse.warehouse_name,
			  booking.bay_id::text, coalesce(booking.requested_qty, 0)::float8,
			  coalesce(booking.allocated_qty, 0)::float8,
			  booking.from_date, booking.to_date, lower(coalesce(booking.status, 'requested'))
			FROM inventory.storage_bookings booking
			JOIN inventory.warehouses warehouse ON warehouse.id = booking.warehouse_id
			ORDER BY booking.from_date DESC NULLS LAST, booking.id DESC`)
		if err != nil {
			return mapBuyerInventoryError(err)
		}
		defer rows.Close()
		result = make([]domain.Booking, 0)
		for rows.Next() {
			var booking domain.Booking
			if err := rows.Scan(
				&booking.ID, &booking.WarehouseID, &booking.WarehouseName,
				&booking.BayID, &booking.QuantityKg, &booking.AllocatedQuantity,
				&booking.FromDate, &booking.ToDate, &booking.Status,
			); err != nil {
				return mapBuyerInventoryError(err)
			}
			result = append(result, booking)
		}
		return mapBuyerInventoryError(rows.Err())
	})
	return result, err
}

func (r *BuyerRepository) ListMovements(ctx context.Context, buyerID string) (result []domain.Movement, err error) {
	err = r.withPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT movement.id::text, movement.booking_id::text, movement.movement_type,
			  movement.quantity::float8, movement.recorded_at
			FROM inventory.stock_movements movement
			JOIN inventory.storage_bookings booking ON booking.id = movement.booking_id
			ORDER BY movement.recorded_at DESC, movement.id DESC
			LIMIT 200`)
		if err != nil {
			return mapBuyerInventoryError(err)
		}
		defer rows.Close()
		result = make([]domain.Movement, 0)
		for rows.Next() {
			var movement domain.Movement
			if err := rows.Scan(
				&movement.ID, &movement.BookingID, &movement.Type,
				&movement.QuantityKg, &movement.RecordedAt,
			); err != nil {
				return mapBuyerInventoryError(err)
			}
			result = append(result, movement)
		}
		return mapBuyerInventoryError(rows.Err())
	})
	return result, err
}

func (r *BuyerRepository) CreateBooking(
	ctx context.Context,
	buyerID string,
	input domain.CreateBooking,
) (result domain.Booking, err error) {
	err = r.withPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,
			"buyer-storage-facility:"+input.WarehouseID); err != nil {
			return mapBuyerInventoryError(err)
		}
		var bayID string
		err := tx.QueryRow(ctx, `
			SELECT bay.id::text
			FROM inventory.warehouses warehouse
			JOIN inventory.bay_profiles bay ON bay.warehouse_id = warehouse.id
			WHERE warehouse.id = $1::uuid
			  AND warehouse.availability IS TRUE
			  AND lower(warehouse.verification_status) = 'verified'
			  AND bay.availability IS TRUE
			  AND inventory.buyer_available_storage_capacity(
			    warehouse.id, bay.id, $2::date, $3::date
			  ) >= $4
			ORDER BY bay.id
			LIMIT 1`, input.WarehouseID, input.FromDate, input.ToDate, input.QuantityKg).Scan(&bayID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.ErrBuyerConflict
			}
			return mapBuyerInventoryError(err)
		}
		var bookingID string
		err = tx.QueryRow(ctx, `
			INSERT INTO inventory.storage_bookings (
			  requester_id, warehouse_id, bay_id, requested_qty, allocated_qty,
			  from_date, to_date, status
			) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 0, $5::date, $6::date, 'requested')
			RETURNING id::text`,
			buyerID, input.WarehouseID, bayID, input.QuantityKg, input.FromDate, input.ToDate,
		).Scan(&bookingID)
		if err != nil {
			return mapBuyerInventoryError(err)
		}
		return tx.QueryRow(ctx, `
			SELECT booking.id::text, warehouse.id::text, warehouse.warehouse_name,
			  booking.bay_id::text, booking.requested_qty::float8,
			  coalesce(booking.allocated_qty, 0)::float8,
			  booking.from_date, booking.to_date, booking.status
			FROM inventory.storage_bookings booking
			JOIN inventory.warehouses warehouse ON warehouse.id = booking.warehouse_id
			WHERE booking.id = $1::uuid`, bookingID).Scan(
			&result.ID, &result.WarehouseID, &result.WarehouseName, &result.BayID,
			&result.QuantityKg, &result.AllocatedQuantity, &result.FromDate,
			&result.ToDate, &result.Status,
		)
	})
	return result, err
}

func (r *BuyerRepository) CancelBooking(ctx context.Context, buyerID, bookingID string, now time.Time) error {
	return r.withPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			UPDATE inventory.storage_bookings
			SET status = 'cancelled', deallocated_date = $3
			WHERE id = $1::uuid AND requester_id = $2::uuid
			  AND lower(status) = 'requested'`,
			bookingID, buyerID, now)
		if err != nil {
			return mapBuyerInventoryError(err)
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrBuyerConflict
		}
		return nil
	})
}

func (r *BuyerRepository) withPrincipal(
	ctx context.Context,
	userID string,
	operation func(pgx.Tx) error,
) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return mapBuyerInventoryError(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, tx, userID); err != nil {
		return mapBuyerInventoryError(err)
	}
	if err := operation(tx); err != nil {
		return err
	}
	return mapBuyerInventoryError(tx.Commit(ctx))
}

func mapBuyerInventoryError(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrBuyerNotFound
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "22P02", "22003", "22007", "22023":
			return domain.ErrInvalidBuyerInput
		case "23505", "40001", "40P01":
			return domain.ErrBuyerConflict
		case "42501":
			return domain.ErrBuyerUnavailable
		}
	}
	return domain.ErrBuyerUnavailable
}

var _ ports.BuyerRepository = (*BuyerRepository)(nil)
