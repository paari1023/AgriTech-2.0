package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/domain"
)

type WarehouseRepository struct {
	pool *database.Pool
}

func NewWarehouseRepository(pool *database.Pool) *WarehouseRepository {
	return &WarehouseRepository{pool: pool}
}

func (r *WarehouseRepository) withTx(ctx context.Context, operatorID string, fn func(pgx.Tx) error) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := database.WithPrincipal(ctx, tx, operatorID); err != nil {
		return err
	}
	if err := fn(tx); err != nil {
		return mapInventoryPGError(err)
	}
	return mapInventoryPGError(tx.Commit(ctx))
}

func mapInventoryPGError(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrNotFound
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "42P01", "42703", "42883":
			return fmt.Errorf("%w: pg %s: %s", domain.ErrInventoryNotReady, pgErr.Code, pgErr.Message)
		case "42501":
			if strings.Contains(strings.ToLower(pgErr.Message), "permission denied") {
				return fmt.Errorf("%w: pg %s: %s", domain.ErrInventoryNotReady, pgErr.Code, pgErr.Message)
			}
			return domain.ErrForbidden
		case "P0002":
			return domain.ErrNotFound
		case "AG301":
			return domain.ErrInsufficientStock
		case "AG302":
			return domain.ErrCapacityExceeded
		case "AG303":
			return domain.ErrHandoverNotReady
		case "AG304":
			return domain.ErrDeallocationNotPending
		case "AG305":
			return domain.ErrBookingNotPending
		case "22P02", "22023", "23514":
			return domain.ErrInvalidInput
		}
	}
	return err
}

func (r *WarehouseRepository) GetSettingsOverview(ctx context.Context, operatorID, warehouseID string) (domain.WarehouseSettingsOverview, error) {
	var out domain.WarehouseSettingsOverview
	out.Bays = []domain.WarehouseBay{}
	out.Warehouses = []domain.WarehouseRecord{}
	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		var err error
		out, err = r.loadSettingsOverviewTx(ctx, tx, operatorID, warehouseID)
		return err
	})
	return out, err
}

func (r *WarehouseRepository) loadSettingsOverviewTx(ctx context.Context, tx pgx.Tx, operatorID, warehouseID string) (domain.WarehouseSettingsOverview, error) {
	out := domain.WarehouseSettingsOverview{
		Bays:       []domain.WarehouseBay{},
		Warehouses: []domain.WarehouseRecord{},
	}

	profile, err := r.loadProfileTx(ctx, tx, operatorID)
	if err != nil {
		return out, err
	}

	warehouses, err := r.loadWarehousesTx(ctx, tx, operatorID)
	if err != nil {
		return out, err
	}
	out.Warehouses = warehouses

	wh, found := selectWarehouse(warehouses, warehouseID)
	if found {
		out.Warehouse = &wh
		profile.VerificationStatus = wh.VerificationStatus
		bays, bayErr := r.loadBaysTx(ctx, tx, wh.ID)
		if bayErr != nil {
			return out, bayErr
		}
		out.Bays = bays
		capSnap, capErr := r.loadCapacityTx(ctx, tx, &wh)
		if capErr != nil {
			return out, capErr
		}
		out.Capacity = capSnap
	} else {
		out.Capacity = domain.CapacitySnapshot{
			TempStatus:     "normal",
			SnapshotAt:     time.Now().UTC(),
			Bays:           []domain.WarehouseBay{},
			AllocatedUnits: []domain.AllocatedStorageUnit{},
		}
	}
	out.Operator = profile

	if err := tx.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM identity.notifications
		WHERE user_id = $1::uuid AND COALESCE(read_status, false) = false
	`, operatorID).Scan(&out.UnreadNotifications); err != nil {
		return out, err
	}
	return out, nil
}

func (r *WarehouseRepository) SaveSettings(ctx context.Context, operatorID string, input domain.SaveWarehouseSettingsInput) (domain.WarehouseSettingsOverview, error) {
	var out domain.WarehouseSettingsOverview
	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		var whID string
		if input.WarehouseID != "" {
			if _, err := tx.Exec(ctx, `SAVEPOINT update_warehouse_rpc`); err != nil {
				return err
			}
			err := tx.QueryRow(ctx, `
				SELECT inventory.update_warehouse(
					$1::uuid, $2::text, $3::text, $4::text, $5::text,
					$6::numeric, $7::numeric, $8::text
				)::text
			`,
				input.WarehouseID, input.WarehouseName, input.OperatorOrganization, input.Address,
				input.RegistrationNumber, input.ColdCapacityTonnes, input.DryCapacityTonnes,
				input.ColdTempRange,
			).Scan(&whID)
			if err != nil {
				var pgErr *pgconn.PgError
				if errors.As(err, &pgErr) && pgErr.Code == "42883" {
					_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT update_warehouse_rpc`)
				} else {
					return err
				}
			} else {
				_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT update_warehouse_rpc`)
			}
		}

		if whID == "" {
			if err := tx.QueryRow(ctx, `
				SELECT inventory.save_warehouse_settings(
					$1::text, $2::text, $3::text, $4::text,
					$5::numeric, $6::numeric, $7::text
				)::text
			`,
				input.WarehouseName, input.OperatorOrganization, input.Address,
				input.RegistrationNumber, input.ColdCapacityTonnes, input.DryCapacityTonnes,
				input.ColdTempRange,
			).Scan(&whID); err != nil {
				return err
			}
		}

		var err error
		out, err = r.loadSettingsOverviewTx(ctx, tx, operatorID, whID)
		return err
	})
	return out, err
}

func (r *WarehouseRepository) CreateWarehouse(ctx context.Context, operatorID string, input domain.SaveWarehouseSettingsInput) (domain.WarehouseSettingsOverview, error) {
	var out domain.WarehouseSettingsOverview
	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		var whID string
		if err := tx.QueryRow(ctx, `
			SELECT inventory.create_warehouse(
				$1::text, $2::text, $3::text, $4::text,
				$5::numeric, $6::numeric, $7::text
			)::text
		`,
			input.WarehouseName, input.OperatorOrganization, input.Address,
			input.RegistrationNumber, input.ColdCapacityTonnes, input.DryCapacityTonnes,
			input.ColdTempRange,
		).Scan(&whID); err != nil {
			return err
		}
		var err error
		out, err = r.loadSettingsOverviewTx(ctx, tx, operatorID, whID)
		return err
	})
	return out, err
}

func (r *WarehouseRepository) ConfirmHandover(ctx context.Context, operatorID, deliveryID string) error {
	return r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		var ok bool
		return tx.QueryRow(ctx, `SELECT inventory.confirm_warehouse_handover($1::uuid)`, deliveryID).Scan(&ok)
	})
}

func (r *WarehouseRepository) ApproveBooking(ctx context.Context, operatorID, bookingID string) error {
	return r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		var ok bool
		return tx.QueryRow(ctx, `SELECT inventory.approve_storage_booking($1::uuid)`, bookingID).Scan(&ok)
	})
}

func (r *WarehouseRepository) DeclineBooking(ctx context.Context, operatorID, bookingID string) error {
	return r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		var ok bool
		return tx.QueryRow(ctx, `SELECT inventory.decline_storage_booking($1::uuid)`, bookingID).Scan(&ok)
	})
}

func (r *WarehouseRepository) ApproveDeallocation(ctx context.Context, operatorID, bookingID string) error {
	return r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		var ok bool
		return tx.QueryRow(ctx, `SELECT inventory.approve_storage_deallocation($1::uuid)`, bookingID).Scan(&ok)
	})
}

func (r *WarehouseRepository) GetReceivingOverview(ctx context.Context, operatorID, warehouseID string) (domain.ReceivingOverview, error) {
	out := domain.ReceivingOverview{
		Bays:               []domain.WarehouseBay{},
		DraftReceipts:      []domain.StockMovement{},
		IncomingDeliveries: []domain.IncomingDelivery{},
		IncomingBookings:   []domain.IncomingStorageBooking{},
	}
	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		wh, err := r.loadWarehouseTx(ctx, tx, operatorID, warehouseID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			return err
		}
		out.Warehouse = &wh
		bays, err := r.loadBaysTx(ctx, tx, wh.ID)
		if err != nil {
			return err
		}
		out.Bays = bays

		drafts, err := r.loadMovementsTx(ctx, tx, wh.ID, "draft", "", "")
		if err != nil {
			return err
		}
		out.DraftReceipts = drafts

		incoming, err := r.loadIncomingDeliveriesTx(ctx, tx, wh.ID)
		if err != nil {
			return err
		}
		out.IncomingDeliveries = incoming

		incomingBookings, err := r.loadIncomingBookingsTx(ctx, tx, wh.ID)
		if err != nil {
			return err
		}
		out.IncomingBookings = incomingBookings

		bookings, err := r.loadUnconfirmedBookingsTx(ctx, tx, wh.ID, wh.WarehouseCode)
		if err != nil {
			return err
		}
		if len(bookings) > 0 {
			first := bookings[0]
			out.PlannedBooking = &first
		}
		return nil
	})
	return out, err
}

func (r *WarehouseRepository) loadIncomingDeliveriesTx(ctx context.Context, tx pgx.Tx, warehouseID string) ([]domain.IncomingDelivery, error) {
	// Use a savepoint so pre-migration-015 databases degrade gracefully to an empty slice.
	if _, err := tx.Exec(ctx, `SAVEPOINT load_incoming_deliveries`); err != nil {
		return nil, err
	}
	rows, err := tx.Query(ctx, `
		SELECT
			d.id::text,
			'DEL-' || UPPER(LEFT(d.id::text, 5)),
			COALESCE(p.display_name, 'Assigned driver'),
			COALESCE(d.notes, ''),
			COALESCE(d.cargo_qty, 0)::double precision,
			LOWER(COALESCE(d.delivery_status, 'assigned')),
			d.warehouse_handover_confirmed_at IS NOT NULL,
			d.assigned_date,
			d.handover_time
		FROM logistics.deliveries d
		LEFT JOIN identity.profiles p ON p.id = d.driver_id
		WHERE d.destination_warehouse_id = $1::uuid
		  AND LOWER(COALESCE(d.delivery_status, '')) IN ('assigned', 'in_transit', 'arrived', 'completed')
		ORDER BY d.requested_date DESC NULLS LAST, d.id DESC
		LIMIT 50
	`, warehouseID)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && (pgErr.Code == "42703" || pgErr.Code == "42501" || pgErr.Code == "42P01") {
			_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT load_incoming_deliveries`)
			return []domain.IncomingDelivery{}, nil
		}
		return nil, err
	}
	defer rows.Close()

	items := []domain.IncomingDelivery{}
	for rows.Next() {
		var item domain.IncomingDelivery
		if err := rows.Scan(
			&item.ID, &item.DeliveryCode, &item.DriverName, &item.Commodity,
			&item.QuantityKg, &item.DeliveryStatus, &item.HandoverConfirmed,
			&item.AssignedAt, &item.CompletedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	_, _ = tx.Exec(ctx, `RELEASE SAVEPOINT load_incoming_deliveries`)
	return items, nil
}

func (r *WarehouseRepository) RecordMovement(ctx context.Context, operatorID string, input domain.RecordMovementInput) (domain.StockMovement, error) {
	var created domain.StockMovement
	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		var moveID string
		if err := tx.QueryRow(ctx, `
			SELECT inventory.record_warehouse_stock_movement(
				$1::text, $2::text, $3::numeric, $4::text, $5::text,
				$6::text, $7::text, NULLIF($8::text, ''), NULLIF($9::text, ''), NULLIF($10::text, '')
			)::text
		`,
			input.MovementType, input.PostingStatus, input.QuantityKg,
			input.LotRef, input.Commodity, input.StorageKind, input.BayLabel,
			input.OwnerOrderRef, input.ConditionNote, input.ReceivedByLabel,
		).Scan(&moveID); err != nil {
			return err
		}

		return tx.QueryRow(ctx, `
			SELECT
				id::text,
				COALESCE(NULLIF(movement_code, ''), 'MOV-' || UPPER(LEFT(id::text, 5))),
				COALESCE(lot_ref, ''),
				COALESCE(commodity, ''),
				movement_type,
				COALESCE(posting_status, 'posted'),
				quantity::double precision,
				balance_after_kg::double precision,
				COALESCE(bay_label, ''),
				COALESCE(storage_kind, 'dry'),
				COALESCE(owner_order_ref, ''),
				COALESCE(condition_note, ''),
				COALESCE(received_by_label, ''),
				recorded_at
			FROM inventory.stock_movements
			WHERE id = $1::uuid
		`, moveID).Scan(
			&created.ID, &created.MovementCode, &created.LotRef, &created.Commodity,
			&created.MovementType, &created.PostingStatus, &created.QuantityKg,
			&created.BalanceAfterKg, &created.BayLabel, &created.StorageKind,
			&created.OwnerOrderRef, &created.ConditionNote, &created.ReceivedByLabel,
			&created.RecordedAt,
		)
	})
	return created, err
}

func (r *WarehouseRepository) GetCapacity(ctx context.Context, operatorID, warehouseID string) (domain.CapacitySnapshot, error) {
	out := domain.CapacitySnapshot{
		TempStatus:     "normal",
		SnapshotAt:     time.Now().UTC(),
		Bays:           []domain.WarehouseBay{},
		AllocatedUnits: []domain.AllocatedStorageUnit{},
	}
	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		wh, err := r.loadWarehouseTx(ctx, tx, operatorID, warehouseID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			return err
		}
		out, err = r.loadCapacityTx(ctx, tx, &wh)
		return err
	})
	return out, err
}

func (r *WarehouseRepository) ListPostedMovements(ctx context.Context, operatorID, warehouseID, query, movementType string) ([]domain.StockMovement, error) {
	items := []domain.StockMovement{}
	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		wh, err := r.loadWarehouseTx(ctx, tx, operatorID, warehouseID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			return err
		}
		items, err = r.loadMovementsTx(ctx, tx, wh.ID, "posted", query, movementType)
		return err
	})
	return items, err
}

func (r *WarehouseRepository) ListTransactions(ctx context.Context, operatorID, warehouseID, query, dateRange, feeType, status string) (domain.TransactionHistoryOverview, error) {
	out := domain.TransactionHistoryOverview{
		Currency:       "LKR",
		Entries:        []domain.StorageFeeTransaction{},
		FutureBookings: []domain.StorageBookingSummary{},
	}

	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		wh, whErr := r.loadWarehouseTx(ctx, tx, operatorID, warehouseID)
		if whErr != nil && !errors.Is(whErr, pgx.ErrNoRows) {
			return whErr
		}
		if whErr == nil {
			bookings, err := r.loadUnconfirmedBookingsTx(ctx, tx, wh.ID, wh.WarehouseCode)
			if err != nil {
				return err
			}
			out.FutureBookings = bookings
		}

		rows, err := tx.Query(ctx, `
			SELECT
				t.id::text,
				COALESCE(NULLIF(sb.booking_code, ''), 'BKG-' || UPPER(LEFT(t.booking_id::text, 5))),
				COALESCE(NULLIF(t.gateway_reference, ''), NULLIF(t.qr_reference, ''), 'TXN-' || UPPER(LEFT(t.id::text, 6))),
				COALESCE(t.timestamp, now()),
				t.amount::double precision,
				COALESCE(NULLIF(t.currency, ''), 'LKR'),
				COALESCE(t.status, 'pending'),
				COALESCE(t.payment_method, '')
			FROM payment.transactions t
			LEFT JOIN inventory.storage_bookings sb ON sb.id = t.booking_id
			WHERE t.payee_id = $1::uuid
			  AND t.booking_id IS NOT NULL
			ORDER BY t.timestamp DESC
		`, operatorID)
		if err != nil {
			return err
		}
		defer rows.Close()

		lowerQuery := strings.ToLower(query)
		normalizedFeeType := strings.ToLower(strings.TrimSpace(feeType))
		var cutoff *time.Time
		now := time.Now().UTC()
		if dateRange == "30d" {
			t := now.AddDate(0, 0, -30)
			cutoff = &t
		} else if dateRange == "90d" {
			t := now.AddDate(0, 0, -90)
			cutoff = &t
		}

		for rows.Next() {
			var item domain.StorageFeeTransaction
			if err := rows.Scan(
				&item.ID, &item.BookingCode, &item.Reference, &item.Date,
				&item.Amount, &item.Currency, &item.PaymentStatus, &item.PaymentMethod,
			); err != nil {
				return err
			}
			item.Direction = "incoming"
			item.FeeType = "storage_booking_fees"

			if normalizedFeeType != "" && normalizedFeeType != "all" && strings.ToLower(item.FeeType) != normalizedFeeType {
				continue
			}

			normStatus := strings.ToLower(item.PaymentStatus)
			if status == "pending" && normStatus != "pending" {
				continue
			}
			if status == "verified" && normStatus != "verified" && normStatus != "completed" && normStatus != "settled" && normStatus != "paid" {
				continue
			}
			if cutoff != nil && item.Date.Before(*cutoff) {
				continue
			}
			if lowerQuery != "" {
				haystack := strings.ToLower(item.BookingCode + " " + item.Reference + " " + item.PaymentMethod)
				if !strings.Contains(haystack, lowerQuery) {
					continue
				}
			}
			out.Entries = append(out.Entries, item)
		}
		return rows.Err()
	})
	return out, err
}

func (r *WarehouseRepository) GetProfile(ctx context.Context, operatorID string) (domain.OperatorProfile, error) {
	var profile domain.OperatorProfile
	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		var err error
		profile, err = r.loadProfileTx(ctx, tx, operatorID)
		if err != nil {
			return err
		}
		wh, whErr := r.loadWarehouseTx(ctx, tx, operatorID, "")
		if whErr == nil {
			profile.VerificationStatus = wh.VerificationStatus
		}
		return nil
	})
	return profile, err
}

func (r *WarehouseRepository) UpdateProfile(ctx context.Context, operatorID string, input domain.OperatorProfileUpdateInput) (domain.OperatorProfile, error) {
	var profile domain.OperatorProfile
	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
			UPDATE identity.profiles
			SET display_name = $2,
			    email = NULLIF($3, '')
			WHERE id = $1::uuid
		`, operatorID, input.Name, input.Email)
		if err != nil {
			return err
		}
		profile, err = r.loadProfileTx(ctx, tx, operatorID)
		return err
	})
	return profile, err
}

func (r *WarehouseRepository) UploadDocument(ctx context.Context, operatorID string, input domain.UploadDocumentInput) (domain.OperatorDocument, error) {
	var doc domain.OperatorDocument
	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		var docID string
		if err := tx.QueryRow(ctx, `
			SELECT inventory.upload_warehouse_document($1::text, $2::text)::text
		`, input.DocumentType, input.FileName).Scan(&docID); err != nil {
			return err
		}
		doc = domain.OperatorDocument{
			ID:           docID,
			DocumentType: input.DocumentType,
			FileName:     input.FileName,
			Status:       "pending",
		}
		return nil
	})
	return doc, err
}

func (r *WarehouseRepository) ListNotifications(ctx context.Context, operatorID string) ([]domain.OperatorNotification, error) {
	items := []domain.OperatorNotification{}
	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT id::text, COALESCE(notif_type, 'general'), COALESCE(subject_ref, ''), message, sent_datetime, COALESCE(read_status, false)
			FROM identity.notifications
			WHERE user_id = $1::uuid
			ORDER BY sent_datetime DESC NULLS LAST, id DESC
			LIMIT 25
		`, operatorID)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var n domain.OperatorNotification
			if err := rows.Scan(&n.ID, &n.Type, &n.SubjectRef, &n.Message, &n.SentAt, &n.ReadStatus); err != nil {
				return err
			}
			items = append(items, n)
		}
		return rows.Err()
	})
	return items, err
}

func (r *WarehouseRepository) MarkNotificationRead(ctx context.Context, operatorID, notificationID string) error {
	return r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			UPDATE identity.notifications
			SET read_status = true
			WHERE id = $1::uuid AND user_id = $2::uuid
		`, notificationID, operatorID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrNotFound
		}
		return nil
	})
}

func selectWarehouse(warehouses []domain.WarehouseRecord, warehouseID string) (domain.WarehouseRecord, bool) {
	if len(warehouses) == 0 {
		return domain.WarehouseRecord{}, false
	}
	if warehouseID != "" {
		for _, w := range warehouses {
			if w.ID == warehouseID {
				return w, true
			}
		}
	}
	return warehouses[0], true
}

func (r *WarehouseRepository) loadWarehousesTx(ctx context.Context, tx pgx.Tx, operatorID string) ([]domain.WarehouseRecord, error) {
	rows, err := tx.Query(ctx, `
		SELECT
			id::text,
			COALESCE(NULLIF(warehouse_code, ''), 'WH-' || UPPER(LEFT(id::text, 4))),
			warehouse_name,
			COALESCE(operator_organization, ''),
			COALESCE(address, ''),
			COALESCE(registration_number, ''),
			COALESCE(cold_capacity_tonnes, 0)::double precision,
			COALESCE(dry_capacity_tonnes, 0)::double precision,
			COALESCE(NULLIF(cold_temp_range, ''), '2–8 °C'),
			COALESCE(total_capacity, cold_capacity_tonnes + dry_capacity_tonnes, 0)::double precision,
			COALESCE(verification_status, 'pending'),
			verified_at,
			COALESCE(verified_authority, ''),
			current_temp_celsius::double precision,
			COALESCE(temp_status, 'normal'),
			temp_recorded_at,
			COALESCE(availability, false)
		FROM inventory.warehouses
		WHERE operator_id = $1::uuid
		ORDER BY created_at ASC, id ASC
	`, operatorID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	list := []domain.WarehouseRecord{}
	for rows.Next() {
		var wh domain.WarehouseRecord
		if err := rows.Scan(
			&wh.ID, &wh.WarehouseCode, &wh.WarehouseName, &wh.OperatorOrganization,
			&wh.Address, &wh.RegistrationNumber, &wh.ColdCapacityTonnes, &wh.DryCapacityTonnes,
			&wh.ColdTempRange, &wh.TotalCapacityTonnes, &wh.VerificationStatus, &wh.VerifiedAt,
			&wh.VerifiedAuthority, &wh.CurrentTempCelsius, &wh.TempStatus, &wh.TempRecordedAt,
			&wh.Availability,
		); err != nil {
			return nil, err
		}
		list = append(list, wh)
	}
	return list, rows.Err()
}

func (r *WarehouseRepository) loadWarehouseTx(ctx context.Context, tx pgx.Tx, operatorID, warehouseID string) (domain.WarehouseRecord, error) {
	list, err := r.loadWarehousesTx(ctx, tx, operatorID)
	if err != nil {
		return domain.WarehouseRecord{}, err
	}
	wh, ok := selectWarehouse(list, warehouseID)
	if !ok {
		return domain.WarehouseRecord{}, pgx.ErrNoRows
	}
	return wh, nil
}

func (r *WarehouseRepository) loadBaysTx(ctx context.Context, tx pgx.Tx, warehouseID string) ([]domain.WarehouseBay, error) {
	rows, err := tx.Query(ctx, `
		SELECT
			id::text,
			COALESCE(NULLIF(bay_code, ''), UPPER(LEFT(id::text, 4))),
			COALESCE(type, ''),
			COALESCE(storage_kind, 'dry'),
			COALESCE(capacity, 0)::double precision,
			COALESCE(current_stock_kg, 0)::double precision,
			COALESCE(availability, true)
		FROM inventory.bay_profiles
		WHERE warehouse_id = $1::uuid
		ORDER BY storage_kind ASC, bay_code ASC
	`, warehouseID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	bays := []domain.WarehouseBay{}
	for rows.Next() {
		var b domain.WarehouseBay
		if err := rows.Scan(&b.ID, &b.BayCode, &b.Type, &b.StorageKind, &b.CapacityKg, &b.CurrentStockKg, &b.Availability); err != nil {
			return nil, err
		}
		bays = append(bays, b)
	}
	return bays, rows.Err()
}

func (r *WarehouseRepository) loadCapacityTx(ctx context.Context, tx pgx.Tx, wh *domain.WarehouseRecord) (domain.CapacitySnapshot, error) {
	var coldPostedKg, dryPostedKg float64
	if err := tx.QueryRow(ctx, `
		SELECT
			COALESCE(SUM(CASE WHEN storage_kind = 'cold' THEN CASE WHEN movement_type = 'in' THEN quantity ELSE -quantity END ELSE 0 END), 0)::double precision,
			COALESCE(SUM(CASE WHEN storage_kind = 'dry' THEN CASE WHEN movement_type = 'in' THEN quantity ELSE -quantity END ELSE 0 END), 0)::double precision
		FROM inventory.stock_movements
		WHERE warehouse_id = $1::uuid
		  AND posting_status = 'posted'
	`, wh.ID).Scan(&coldPostedKg, &dryPostedKg); err != nil {
		return domain.CapacitySnapshot{}, err
	}

	var coldAllocatedKg, dryAllocatedKg float64
	if err := tx.QueryRow(ctx, `
		SELECT
			COALESCE(SUM(CASE WHEN LOWER(COALESCE(bp.storage_kind, 'dry')) = 'cold' THEN COALESCE(NULLIF(sb.allocated_qty, 0), sb.requested_qty, 0) ELSE 0 END), 0)::double precision,
			COALESCE(SUM(CASE WHEN LOWER(COALESCE(bp.storage_kind, 'dry')) <> 'cold' THEN COALESCE(NULLIF(sb.allocated_qty, 0), sb.requested_qty, 0) ELSE 0 END), 0)::double precision
		FROM inventory.storage_bookings sb
		LEFT JOIN inventory.bay_profiles bp ON bp.id = sb.bay_id
		WHERE sb.warehouse_id = $1::uuid
		  AND LOWER(COALESCE(sb.status, '')) IN ('allocated', 'confirmed', 'active', 'deallocation_requested')
	`, wh.ID).Scan(&coldAllocatedKg, &dryAllocatedKg); err != nil {
		return domain.CapacitySnapshot{}, err
	}

	if coldPostedKg < 0 {
		coldPostedKg = 0
	}
	if dryPostedKg < 0 {
		dryPostedKg = 0
	}

	coldUsedT := math.Round(((coldPostedKg+coldAllocatedKg)/1000)*100) / 100
	dryUsedT := math.Round(((dryPostedKg+dryAllocatedKg)/1000)*100) / 100
	coldTotalT := wh.ColdCapacityTonnes
	dryTotalT := wh.DryCapacityTonnes
	totalCapT := coldTotalT + dryTotalT
	if totalCapT == 0 {
		totalCapT = wh.TotalCapacityTonnes
	}

	coldAvailT := math.Max(0, math.Round((coldTotalT-coldUsedT)*100)/100)
	dryAvailT := math.Max(0, math.Round((dryTotalT-dryUsedT)*100)/100)
	totalUsedT := math.Round((coldUsedT+dryUsedT)*100) / 100

	pct := func(used, total float64) int {
		if total <= 0 {
			return 0
		}
		v := int(math.Round((used / total) * 100))
		if v > 100 {
			return 100
		}
		return v
	}

	snapTime := time.Now().UTC()
	if wh.TempRecordedAt != nil {
		snapTime = *wh.TempRecordedAt
	}

	bays, err := r.loadBaysTx(ctx, tx, wh.ID)
	if err != nil {
		return domain.CapacitySnapshot{}, err
	}
	allocatedUnits, err := r.loadAllocatedUnitsTx(ctx, tx, wh.ID)
	if err != nil {
		return domain.CapacitySnapshot{}, err
	}

	return domain.CapacitySnapshot{
		WarehouseCode:        wh.WarehouseCode,
		ColdTotalTonnes:      coldTotalT,
		ColdUsedTonnes:       coldUsedT,
		ColdAvailableTonnes:  coldAvailT,
		ColdOccupancyPercent: pct(coldUsedT, coldTotalT),
		DryTotalTonnes:       dryTotalT,
		DryUsedTonnes:        dryUsedT,
		DryAvailableTonnes:   dryAvailT,
		DryOccupancyPercent:  pct(dryUsedT, dryTotalT),
		TotalCapacityTonnes:  totalCapT,
		TotalUsedTonnes:      totalUsedT,
		TotalOccupancyPct:    pct(totalUsedT, totalCapT),
		CurrentTempCelsius:   wh.CurrentTempCelsius,
		TempStatus:           wh.TempStatus,
		SnapshotAt:           snapTime,
		Bays:                 bays,
		AllocatedUnits:       allocatedUnits,
	}, nil
}

func (r *WarehouseRepository) loadAllocatedUnitsTx(ctx context.Context, tx pgx.Tx, warehouseID string) ([]domain.AllocatedStorageUnit, error) {
	rows, err := tx.Query(ctx, `
		SELECT
			sb.id::text,
			COALESCE(NULLIF(sb.booking_code, ''), 'BKG-' || UPPER(LEFT(sb.id::text, 5))),
			COALESCE(sb.bay_id::text, ''),
			COALESCE(NULLIF(bp.bay_code, ''), NULLIF(bp.type, ''), 'General Area'),
			COALESCE(bp.storage_kind, 'dry'),
			COALESCE(sb.requested_qty, 0)::double precision,
			COALESCE(sb.allocated_qty, 0)::double precision,
			sb.from_date,
			sb.to_date,
			LOWER(COALESCE(sb.status, 'allocated')),
			COALESCE(sb.notes, '')
		FROM inventory.storage_bookings sb
		LEFT JOIN inventory.bay_profiles bp ON bp.id = sb.bay_id
		WHERE sb.warehouse_id = $1::uuid
		  AND LOWER(COALESCE(sb.status, '')) NOT IN ('cancelled', 'deallocated', 'rejected')
		  AND (COALESCE(sb.allocated_qty, 0) > 0 OR LOWER(COALESCE(sb.status, '')) IN ('allocated', 'confirmed', 'active', 'deallocation_requested'))
		ORDER BY sb.created_at DESC, sb.id DESC
		LIMIT 50
	`, warehouseID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	units := []domain.AllocatedStorageUnit{}
	for rows.Next() {
		var u domain.AllocatedStorageUnit
		if err := rows.Scan(
			&u.ID, &u.BookingCode, &u.BayID, &u.BayCode, &u.StorageKind,
			&u.RequestedQtyKg, &u.AllocatedQtyKg, &u.FromDate, &u.ToDate,
			&u.Status, &u.Notes,
		); err != nil {
			return nil, err
		}
		u.DeallocationRequested = u.Status == "deallocation_requested"
		units = append(units, u)
	}
	return units, rows.Err()
}

func escapeLikePattern(raw string) string {
	replacer := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return replacer.Replace(strings.TrimSpace(raw))
}

func (r *WarehouseRepository) loadMovementsTx(ctx context.Context, tx pgx.Tx, warehouseID, postingStatus, query, movementType string) ([]domain.StockMovement, error) {
	normalizedType := strings.ToLower(strings.TrimSpace(movementType))
	if normalizedType == "all" {
		normalizedType = ""
	}
	likePattern := ""
	if escaped := escapeLikePattern(query); escaped != "" {
		likePattern = "%" + escaped + "%"
	}

	rows, err := tx.Query(ctx, `
		SELECT
			id::text,
			COALESCE(NULLIF(movement_code, ''), 'MOV-' || UPPER(LEFT(id::text, 5))),
			COALESCE(lot_ref, ''),
			COALESCE(commodity, ''),
			movement_type,
			COALESCE(posting_status, 'posted'),
			quantity::double precision,
			balance_after_kg::double precision,
			COALESCE(bay_label, ''),
			COALESCE(storage_kind, 'dry'),
			COALESCE(owner_order_ref, ''),
			COALESCE(condition_note, ''),
			COALESCE(received_by_label, ''),
			recorded_at
		FROM inventory.stock_movements
		WHERE warehouse_id = $1::uuid
		  AND posting_status = $2
		  AND ($3 = '' OR movement_type = $3)
		  AND (
		      $4 = ''
		      OR COALESCE(NULLIF(movement_code, ''), 'MOV-' || UPPER(LEFT(id::text, 5))) ILIKE $4 ESCAPE '\'
		      OR COALESCE(lot_ref, '') ILIKE $4 ESCAPE '\'
		      OR COALESCE(commodity, '') ILIKE $4 ESCAPE '\'
		      OR COALESCE(bay_label, '') ILIKE $4 ESCAPE '\'
		      OR COALESCE(owner_order_ref, '') ILIKE $4 ESCAPE '\'
		  )
		ORDER BY recorded_at DESC
		LIMIT 100
	`, warehouseID, postingStatus, normalizedType, likePattern)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := []domain.StockMovement{}
	for rows.Next() {
		var m domain.StockMovement
		if err := rows.Scan(
			&m.ID, &m.MovementCode, &m.LotRef, &m.Commodity, &m.MovementType,
			&m.PostingStatus, &m.QuantityKg, &m.BalanceAfterKg, &m.BayLabel,
			&m.StorageKind, &m.OwnerOrderRef, &m.ConditionNote, &m.ReceivedByLabel,
			&m.RecordedAt,
		); err != nil {
			return nil, err
		}
		items = append(items, m)
	}
	return items, rows.Err()
}

func (r *WarehouseRepository) loadIncomingBookingsTx(ctx context.Context, tx pgx.Tx, warehouseID string) ([]domain.IncomingStorageBooking, error) {
	rows, err := tx.Query(ctx, `
		SELECT
			sb.id::text,
			COALESCE(NULLIF(sb.booking_code, ''), 'BKG-' || UPPER(LEFT(sb.id::text, 5))),
			COALESCE(NULLIF(p.display_name, ''), 'Buyer'),
			COALESCE(NULLIF(bp.bay_code, ''), NULLIF(bp.type, ''), 'General Area'),
			COALESCE(bp.storage_kind, 'dry'),
			COALESCE(sb.requested_qty, 0)::double precision,
			COALESCE(sb.allocated_qty, 0)::double precision,
			sb.from_date,
			sb.to_date,
			CASE WHEN sb.from_date IS NOT NULL AND sb.to_date IS NOT NULL THEN GREATEST(1, (sb.to_date - sb.from_date)) ELSE 1 END,
			LOWER(COALESCE(sb.status, 'requested')),
			COALESCE(sb.notes, '')
		FROM inventory.storage_bookings sb
		LEFT JOIN inventory.bay_profiles bp ON bp.id = sb.bay_id
		LEFT JOIN identity.profiles p ON p.id = sb.requester_id
		WHERE sb.warehouse_id = $1::uuid
		ORDER BY
			CASE WHEN LOWER(COALESCE(sb.status, 'requested')) IN ('requested', 'pending', 'planned') THEN 0 ELSE 1 END,
			sb.created_at DESC,
			sb.id DESC
		LIMIT 50
	`, warehouseID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := []domain.IncomingStorageBooking{}
	for rows.Next() {
		var b domain.IncomingStorageBooking
		if err := rows.Scan(
			&b.ID, &b.BookingCode, &b.BuyerName, &b.BayCode, &b.StorageKind,
			&b.RequestedQtyKg, &b.AllocatedQtyKg, &b.FromDate, &b.ToDate,
			&b.DurationDays, &b.Status, &b.Notes,
		); err != nil {
			return nil, err
		}
		items = append(items, b)
	}
	return items, rows.Err()
}

func (r *WarehouseRepository) loadUnconfirmedBookingsTx(ctx context.Context, tx pgx.Tx, warehouseID, whCode string) ([]domain.StorageBookingSummary, error) {
	rows, err := tx.Query(ctx, `
		SELECT
			id::text,
			COALESCE(NULLIF(booking_code, ''), 'BKG-' || UPPER(LEFT(id::text, 5))),
			COALESCE(requested_qty, 0)::double precision,
			CASE WHEN from_date IS NOT NULL AND to_date IS NOT NULL THEN GREATEST(1, (to_date - from_date)) ELSE 1 END,
			COALESCE(planned_fee, 0)::double precision,
			COALESCE(NULLIF(currency, ''), 'LKR'),
			COALESCE(status, 'requested'),
			COALESCE(provider_payment_state, 'awaiting_booking'),
			COALESCE(escrow_status, 'terms_not_confirmed'),
			COALESCE(notes, '')
		FROM inventory.storage_bookings
		WHERE warehouse_id = $1::uuid
		  AND status IN ('requested', 'pending', 'planned')
		ORDER BY created_at DESC
		LIMIT 10
	`, warehouseID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := []domain.StorageBookingSummary{}
	for rows.Next() {
		var b domain.StorageBookingSummary
		b.WarehouseCode = whCode
		if err := rows.Scan(
			&b.ID, &b.BookingCode, &b.RequestedQtyKg, &b.DurationDays,
			&b.PlannedFee, &b.Currency, &b.Status, &b.ProviderPaymentState,
			&b.EscrowStatus, &b.Notes,
		); err != nil {
			return nil, err
		}
		items = append(items, b)
	}
	return items, rows.Err()
}

func (r *WarehouseRepository) loadProfileTx(ctx context.Context, tx pgx.Tx, operatorID string) (domain.OperatorProfile, error) {
	p := domain.OperatorProfile{
		VerificationStatus: "pending",
		Documents:          []domain.OperatorDocument{},
	}
	if err := tx.QueryRow(ctx, `
		SELECT
			id::text,
			display_name,
			COALESCE(contact_no, ''),
			COALESCE(email, ''),
			COALESCE(district, ''),
			COALESCE(city, '')
		FROM identity.profiles
		WHERE id = $1::uuid
	`, operatorID).Scan(&p.UserID, &p.Name, &p.Mobile, &p.Email, &p.District, &p.City); err != nil {
		return p, err
	}

	rows, err := tx.Query(ctx, `
		SELECT id::text, document_type, storage_path, COALESCE(status, 'pending'), reviewed_at, COALESCE(review_note, '')
		FROM identity.verification_documents
		WHERE user_id = $1::uuid
		ORDER BY reviewed_at DESC NULLS LAST, id
	`, operatorID)
	if err != nil {
		return p, err
	}
	defer rows.Close()

	for rows.Next() {
		var doc domain.OperatorDocument
		var storagePath string
		if err := rows.Scan(&doc.ID, &doc.DocumentType, &storagePath, &doc.Status, &doc.ReviewedAt, &doc.ReviewNote); err != nil {
			return p, err
		}
		doc.FileName = path.Base(storagePath)
		if doc.FileName == "." || doc.FileName == "/" {
			doc.FileName = doc.DocumentType
		}
		p.Documents = append(p.Documents, doc)
	}
	return p, rows.Err()
}
