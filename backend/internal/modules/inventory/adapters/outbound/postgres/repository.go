package postgres

import (
	"context"
	"errors"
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
			return domain.ErrInventoryNotReady
		case "42501":
			if strings.Contains(strings.ToLower(pgErr.Message), "permission denied") {
				return domain.ErrInventoryNotReady
			}
			return domain.ErrForbidden
		case "P0002":
			return domain.ErrNotFound
		case "AG301":
			return domain.ErrInsufficientStock
		case "AG302":
			return domain.ErrCapacityExceeded
		case "22P02", "22023", "23514":
			return domain.ErrInvalidInput
		}
	}
	return err
}

func (r *WarehouseRepository) GetSettingsOverview(ctx context.Context, operatorID string) (domain.WarehouseSettingsOverview, error) {
	var out domain.WarehouseSettingsOverview
	out.Bays = []domain.WarehouseBay{}
	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		var err error
		out, err = r.loadSettingsOverviewTx(ctx, tx, operatorID)
		return err
	})
	return out, err
}

func (r *WarehouseRepository) loadSettingsOverviewTx(ctx context.Context, tx pgx.Tx, operatorID string) (domain.WarehouseSettingsOverview, error) {
	out := domain.WarehouseSettingsOverview{
		Bays: []domain.WarehouseBay{},
	}

	profile, err := r.loadProfileTx(ctx, tx, operatorID)
	if err != nil {
		return out, err
	}

	wh, err := r.loadWarehouseTx(ctx, tx, operatorID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return out, err
	}
	if err == nil {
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
			TempStatus: "normal",
			SnapshotAt: time.Now().UTC(),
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
		var err error
		out, err = r.loadSettingsOverviewTx(ctx, tx, operatorID)
		return err
	})
	return out, err
}

func (r *WarehouseRepository) GetReceivingOverview(ctx context.Context, operatorID string) (domain.ReceivingOverview, error) {
	out := domain.ReceivingOverview{
		Bays:          []domain.WarehouseBay{},
		DraftReceipts: []domain.StockMovement{},
	}
	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		wh, err := r.loadWarehouseTx(ctx, tx, operatorID)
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

func (r *WarehouseRepository) GetCapacity(ctx context.Context, operatorID string) (domain.CapacitySnapshot, error) {
	out := domain.CapacitySnapshot{
		TempStatus: "normal",
		SnapshotAt: time.Now().UTC(),
	}
	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		wh, err := r.loadWarehouseTx(ctx, tx, operatorID)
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

func (r *WarehouseRepository) ListPostedMovements(ctx context.Context, operatorID, query, movementType string) ([]domain.StockMovement, error) {
	items := []domain.StockMovement{}
	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		wh, err := r.loadWarehouseTx(ctx, tx, operatorID)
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

func (r *WarehouseRepository) ListTransactions(ctx context.Context, operatorID, query, dateRange, feeType, status string) (domain.TransactionHistoryOverview, error) {
	out := domain.TransactionHistoryOverview{
		Currency:       "LKR",
		Entries:        []domain.StorageFeeTransaction{},
		FutureBookings: []domain.StorageBookingSummary{},
	}

	err := r.withTx(ctx, operatorID, func(tx pgx.Tx) error {
		wh, whErr := r.loadWarehouseTx(ctx, tx, operatorID)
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
		wh, whErr := r.loadWarehouseTx(ctx, tx, operatorID)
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

func (r *WarehouseRepository) loadWarehouseTx(ctx context.Context, tx pgx.Tx, operatorID string) (domain.WarehouseRecord, error) {
	var wh domain.WarehouseRecord
	err := tx.QueryRow(ctx, `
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
		LIMIT 1
	`, operatorID).Scan(
		&wh.ID, &wh.WarehouseCode, &wh.WarehouseName, &wh.OperatorOrganization,
		&wh.Address, &wh.RegistrationNumber, &wh.ColdCapacityTonnes, &wh.DryCapacityTonnes,
		&wh.ColdTempRange, &wh.TotalCapacityTonnes, &wh.VerificationStatus, &wh.VerifiedAt,
		&wh.VerifiedAuthority, &wh.CurrentTempCelsius, &wh.TempStatus, &wh.TempRecordedAt,
		&wh.Availability,
	)
	return wh, err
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

	if coldPostedKg < 0 {
		coldPostedKg = 0
	}
	if dryPostedKg < 0 {
		dryPostedKg = 0
	}

	coldUsedT := math.Round((coldPostedKg/1000)*10) / 10
	dryUsedT := math.Round((dryPostedKg/1000)*10) / 10
	coldTotalT := wh.ColdCapacityTonnes
	dryTotalT := wh.DryCapacityTonnes
	totalCapT := coldTotalT + dryTotalT
	if totalCapT == 0 {
		totalCapT = wh.TotalCapacityTonnes
	}

	coldAvailT := math.Max(0, math.Round((coldTotalT-coldUsedT)*10)/10)
	dryAvailT := math.Max(0, math.Round((dryTotalT-dryUsedT)*10)/10)
	totalUsedT := math.Round((coldUsedT+dryUsedT)*10) / 10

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
	}, nil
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
