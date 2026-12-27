package postgres

import (
	"context"
	"errors"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
)

type VehicleOwnerRepository struct {
	pool *database.Pool
}

func NewVehicleOwnerRepository(pool *database.Pool) *VehicleOwnerRepository {
	return &VehicleOwnerRepository{pool: pool}
}

func (r *VehicleOwnerRepository) withTx(ctx context.Context, ownerID string, fn func(pgx.Tx) error) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := database.WithPrincipal(ctx, tx, ownerID); err != nil {
		return err
	}
	if err := fn(tx); err != nil {
		return mapOwnerPGError(err)
	}
	return mapOwnerPGError(tx.Commit(ctx))
}

func mapOwnerPGError(err error) error {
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
			return domain.ErrOwnerSchemaNotReady
		case "42501":
			if strings.Contains(strings.ToLower(pgErr.Message), "permission denied") {
				return domain.ErrOwnerSchemaNotReady
			}
			return domain.ErrForbidden
		case "P0002":
			return domain.ErrNotFound
		case "23505":
			return domain.ErrDuplicateVehicleNo
		case "AG201":
			return domain.ErrRentalConflict
		case "AG202":
			return domain.ErrVehicleNotVerified
		case "22P02", "22023", "23514":
			return domain.ErrInvalidInput
		}
	}
	return err
}

func (r *VehicleOwnerRepository) GetOverview(ctx context.Context, ownerID string) (domain.VehicleOwnerOverview, error) {
	out := domain.VehicleOwnerOverview{
		Currency:      "LKR",
		RecentRentals: []domain.VehicleRental{},
	}

	err := r.withTx(ctx, ownerID, func(tx pgx.Tx) error {
		profile, err := r.loadProfileTx(ctx, tx, ownerID)
		if err != nil {
			return err
		}
		vehicles, err := r.loadVehiclesTx(ctx, tx, ownerID)
		if err != nil {
			return err
		}
		rentals, err := r.loadRentalsTx(ctx, tx, ownerID)
		if err != nil {
			return err
		}

		out.TotalVehicles = len(vehicles)
		for _, v := range vehicles {
			switch v.RentalState {
			case "rented_out":
				out.RentedOutVehicles++
			case "available":
				out.AvailableVehicles++
			case "docs_pending":
				out.PendingVehicles++
			}
		}
		profile.TotalVehiclesCount = out.TotalVehicles
		profile.VerifiedVehiclesCount = 0
		for _, v := range vehicles {
			if v.VerificationStatus == "verified" {
				profile.VerifiedVehiclesCount++
			}
		}
		if profile.TotalVehiclesCount > 0 && profile.VerifiedVehiclesCount == profile.TotalVehiclesCount {
			profile.VerificationStatus = "verified"
		} else if profile.VerifiedVehiclesCount > 0 {
			profile.VerificationStatus = "verified"
		} else {
			profile.VerificationStatus = "pending"
		}
		out.Owner = profile

		for i := range rentals {
			rt := rentals[i]
			if rt.Status == "active" && out.ActiveRental == nil {
				copyRT := rt
				out.ActiveRental = &copyRT
			}
			if rt.Status == "pending" {
				out.PendingRequestsCount++
				if out.LatestPendingRequest == nil {
					copyRT := rt
					out.LatestPendingRequest = &copyRT
				}
			}
			switch rt.PaymentStatus {
			case "released", "paid_out":
				out.RecordedRentalIncome += rt.TotalAmount
			case "held":
				out.HeldAmount += rt.TotalAmount
			}
		}

		if len(rentals) > 8 {
			out.RecentRentals = rentals[:8]
		} else {
			out.RecentRentals = rentals
		}

		return tx.QueryRow(ctx, `
			SELECT COUNT(*)
			FROM identity.notifications
			WHERE user_id = $1::uuid AND COALESCE(read_status, false) = false
		`, ownerID).Scan(&out.UnreadNotifications)
	})

	return out, err
}

func (r *VehicleOwnerRepository) ListVehicles(ctx context.Context, ownerID string) ([]domain.FleetVehicle, error) {
	var vehicles []domain.FleetVehicle
	err := r.withTx(ctx, ownerID, func(tx pgx.Tx) error {
		var err error
		vehicles, err = r.loadVehiclesTx(ctx, tx, ownerID)
		return err
	})
	return vehicles, err
}

func (r *VehicleOwnerRepository) loadVehiclesTx(ctx context.Context, tx pgx.Tx, ownerID string) ([]domain.FleetVehicle, error) {
	rows, err := tx.Query(ctx, `
		SELECT
			v.id::text,
			v.vehicle_no,
			COALESCE(NULLIF(v.vehicle_name, ''), COALESCE(NULLIF(v.vehicle_type, ''), 'Transport Vehicle')),
			COALESCE(NULLIF(v.vehicle_type, ''), 'Commercial Vehicle'),
			COALESCE(v.capacity, 0)::double precision,
			COALESCE(v.operating_region, ''),
			COALESCE(v.daily_rate, 0)::double precision,
			COALESCE(NULLIF(v.currency, ''), 'LKR'),
			COALESCE(v.availability, false),
			COALESCE(v.verification_status, 'pending'),
			(SELECT COUNT(*)::int FROM logistics.vehicle_documents vd WHERE vd.vehicle_id = v.id),
			EXISTS (SELECT 1 FROM logistics.vehicle_documents vd WHERE vd.vehicle_id = v.id AND vd.status = 'rejected'),
			EXISTS (SELECT 1 FROM logistics.vehicle_documents vd WHERE vd.vehicle_id = v.id AND vd.expiry_date IS NOT NULL AND vd.expiry_date < (now() AT TIME ZONE 'Asia/Colombo')::date),
			COALESCE((
				SELECT CASE
					WHEN vd.status = 'rejected' THEN COALESCE(NULLIF(vd.rejection_reason, ''), 'Document rejected: ' || REPLACE(vd.document_type, '_', ' '))
					ELSE 'Document expired: ' || REPLACE(vd.document_type, '_', ' ')
				END
				FROM logistics.vehicle_documents vd
				WHERE vd.vehicle_id = v.id
				  AND (vd.status = 'rejected' OR (vd.expiry_date IS NOT NULL AND vd.expiry_date < (now() AT TIME ZONE 'Asia/Colombo')::date))
				ORDER BY (vd.status = 'rejected') DESC, vd.expiry_date ASC NULLS LAST
				LIMIT 1
			), ''),
			ar.id::text,
			COALESCE(NULLIF(ar.rental_code, ''), CASE WHEN ar.id IS NOT NULL THEN 'RNT-' || UPPER(LEFT(ar.id::text, 4)) ELSE '' END),
			ar.renter_id::text,
			ar.end_at
		FROM logistics.vehicles v
		LEFT JOIN LATERAL (
			SELECT vr.id, vr.rental_code, vr.renter_id, vr.end_at
			FROM logistics.vehicle_rentals vr
			WHERE vr.vehicle_id = v.id AND vr.status = 'active'
			ORDER BY vr.start_at DESC
			LIMIT 1
		) ar ON true
		WHERE v.owner_id = $1::uuid
		ORDER BY v.created_at DESC, v.vehicle_no ASC
	`, ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	vehicles := []domain.FleetVehicle{}
	renterIDs := map[string]string{}
	for rows.Next() {
		var v domain.FleetVehicle
		var activeID, activeCode, renterID *string
		if err := rows.Scan(
			&v.ID, &v.VehicleNo, &v.VehicleName, &v.VehicleType, &v.CapacityKg,
			&v.OperatingRegion, &v.DailyRate, &v.Currency, &v.Availability,
			&v.VerificationStatus, &v.DocumentsCount, &v.HasRejectedDoc, &v.HasExpiredDoc, &v.DocIssueReason, &activeID, &activeCode, &renterID, &v.CurrentReturnDueAt,
		); err != nil {
			return nil, err
		}
		if activeID != nil {
			v.ActiveRentalID = *activeID
			if activeCode != nil {
				v.ActiveRentalCode = *activeCode
			}
			v.RentalState = "rented_out"
			if renterID != nil {
				renterIDs[v.ID] = *renterID
			}
		} else if v.VerificationStatus != "verified" {
			v.RentalState = "docs_pending"
		} else if v.Availability {
			v.RentalState = "available"
		} else {
			v.RentalState = "unavailable"
		}
		vehicles = append(vehicles, v)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	// Enrich active renter names through the narrow SECURITY DEFINER summary helper
	for i := range vehicles {
		renterID, ok := renterIDs[vehicles[i].ID]
		if !ok || renterID == "" {
			continue
		}
		var name string
		var verified bool
		var rating *float64
		if err := tx.QueryRow(ctx, `SELECT display_name, driver_verified, avg_rating FROM logistics.get_owner_renter_summary($1::uuid)`, renterID).Scan(&name, &verified, &rating); err == nil {
			vehicles[i].CurrentRenterName = name
		}
	}

	return vehicles, nil
}

func (r *VehicleOwnerRepository) CreateVehicle(ctx context.Context, ownerID string, input domain.VehicleUpsertInput) (domain.FleetVehicle, error) {
	var created domain.FleetVehicle
	err := r.withTx(ctx, ownerID, func(tx pgx.Tx) error {
		var newID string
		err := tx.QueryRow(ctx, `
			INSERT INTO logistics.vehicles (
				owner_id, vehicle_no, vehicle_name, vehicle_type, capacity,
				operating_region, daily_rate, currency, availability
			)
			VALUES ($1::uuid, $2, $3, $4, $5::numeric, NULLIF($6, ''), $7::numeric, 'LKR', false)
			RETURNING id::text
		`, ownerID, input.VehicleNo, input.VehicleName, input.VehicleType, input.CapacityKg, input.OperatingRegion, input.DailyRate).Scan(&newID)
		if err != nil {
			return err
		}
		vehicles, err := r.loadVehiclesTx(ctx, tx, ownerID)
		if err != nil {
			return err
		}
		for _, v := range vehicles {
			if v.ID == newID {
				created = v
				return nil
			}
		}
		return domain.ErrNotFound
	})
	return created, err
}

func (r *VehicleOwnerRepository) UpdateVehicle(ctx context.Context, ownerID, vehicleID string, input domain.VehicleUpsertInput) (domain.FleetVehicle, error) {
	var updated domain.FleetVehicle
	err := r.withTx(ctx, ownerID, func(tx pgx.Tx) error {
		var existingPlate string
		if err := tx.QueryRow(ctx, `
			SELECT vehicle_no
			FROM logistics.vehicles
			WHERE id = $1::uuid AND owner_id = $2::uuid
		`, vehicleID, ownerID).Scan(&existingPlate); err != nil {
			return err
		}
		validated, err := domain.ValidateVehicleUpdate(input, existingPlate)
		if err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `
			UPDATE logistics.vehicles
			SET vehicle_no = $3,
			    vehicle_name = $4,
			    vehicle_type = $5,
			    capacity = $6::numeric,
			    operating_region = NULLIF($7, ''),
			    daily_rate = $8::numeric,
			    availability = CASE WHEN verification_status = 'verified' THEN $9 ELSE false END,
			    updated_at = now()
			WHERE id = $1::uuid AND owner_id = $2::uuid
		`, vehicleID, ownerID, validated.VehicleNo, validated.VehicleName, validated.VehicleType, validated.CapacityKg, validated.OperatingRegion, validated.DailyRate, validated.Availability)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrNotFound
		}
		vehicles, err := r.loadVehiclesTx(ctx, tx, ownerID)
		if err != nil {
			return err
		}
		for _, v := range vehicles {
			if v.ID == vehicleID {
				updated = v
				return nil
			}
		}
		return domain.ErrNotFound
	})
	return updated, err
}

func (r *VehicleOwnerRepository) SetVehicleAvailability(ctx context.Context, ownerID, vehicleID string, available bool) (domain.FleetVehicle, error) {
	var updated domain.FleetVehicle
	err := r.withTx(ctx, ownerID, func(tx pgx.Tx) error {
		var verificationStatus string
		if err := tx.QueryRow(ctx, `
			SELECT COALESCE(verification_status, 'pending')
			FROM logistics.vehicles
			WHERE id = $1::uuid AND owner_id = $2::uuid
		`, vehicleID, ownerID).Scan(&verificationStatus); err != nil {
			return err
		}
		if available && verificationStatus != "verified" {
			return domain.ErrVehicleNotVerified
		}
		var hasActive bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS(
				SELECT 1 FROM logistics.vehicle_rentals
				WHERE vehicle_id = $1::uuid AND owner_id = $2::uuid AND status = 'active'
			)
		`, vehicleID, ownerID).Scan(&hasActive); err != nil {
			return err
		}
		if available && hasActive {
			return domain.ErrRentalConflict
		}

		_, err := tx.Exec(ctx, `
			UPDATE logistics.vehicles
			SET availability = $3, updated_at = now()
			WHERE id = $1::uuid AND owner_id = $2::uuid
		`, vehicleID, ownerID, available)
		if err != nil {
			return err
		}
		vehicles, err := r.loadVehiclesTx(ctx, tx, ownerID)
		if err != nil {
			return err
		}
		for _, v := range vehicles {
			if v.ID == vehicleID {
				updated = v
				return nil
			}
		}
		return domain.ErrNotFound
	})
	return updated, err
}

func (r *VehicleOwnerRepository) ListRentals(ctx context.Context, ownerID string) (domain.RentalsOverview, error) {
	out := domain.RentalsOverview{
		All:       []domain.VehicleRental{},
		Pending:   []domain.VehicleRental{},
		Active:    []domain.VehicleRental{},
		Completed: []domain.VehicleRental{},
	}
	err := r.withTx(ctx, ownerID, func(tx pgx.Tx) error {
		rentals, err := r.loadRentalsTx(ctx, tx, ownerID)
		if err != nil {
			return err
		}
		for _, rt := range rentals {
			switch rt.Status {
			case "pending":
				out.Pending = append(out.Pending, rt)
				out.All = append(out.All, rt)
			case "active":
				out.Active = append(out.Active, rt)
				out.All = append(out.All, rt)
			case "completed":
				out.Completed = append(out.Completed, rt)
			}
		}
		out.Counts = domain.RentalCounts{
			All:       len(out.All),
			Pending:   len(out.Pending),
			Active:    len(out.Active),
			Completed: len(out.Completed),
		}
		return nil
	})
	return out, err
}

func (r *VehicleOwnerRepository) loadRentalsTx(ctx context.Context, tx pgx.Tx, ownerID string) ([]domain.VehicleRental, error) {
	rows, err := tx.Query(ctx, `
		SELECT
			vr.id::text,
			COALESCE(NULLIF(vr.rental_code, ''), 'RNT-' || UPPER(LEFT(vr.id::text, 4))),
			vr.vehicle_id::text,
			COALESCE(NULLIF(v.vehicle_name, ''), COALESCE(NULLIF(v.vehicle_type, ''), 'Vehicle')),
			v.vehicle_no,
			vr.renter_id::text,
			vr.start_at,
			vr.end_at,
			COALESCE(vr.purpose, ''),
			COALESCE(vr.daily_rate, 0)::double precision,
			COALESCE(vr.total_amount, 0)::double precision,
			COALESCE(NULLIF(vr.currency, ''), 'LKR'),
			vr.status,
			vr.payment_status,
			vr.handover_at,
			vr.returned_at,
			vr.return_odometer_km::double precision,
			COALESCE(vr.return_condition_note, ''),
			COALESCE(vr.decline_reason, ''),
			COALESCE(vr.receipt_reference, ''),
			vr.paid_out_at,
			vr.created_at
		FROM logistics.vehicle_rentals vr
		JOIN logistics.vehicles v ON v.id = vr.vehicle_id
		WHERE vr.owner_id = $1::uuid
		ORDER BY
			CASE vr.status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END,
			vr.created_at DESC
	`, ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	rentals := []domain.VehicleRental{}
	for rows.Next() {
		var rt domain.VehicleRental
		if err := rows.Scan(
			&rt.ID, &rt.RentalCode, &rt.VehicleID, &rt.VehicleName, &rt.VehicleNo,
			&rt.RenterID, &rt.StartAt, &rt.EndAt, &rt.Purpose, &rt.DailyRate,
			&rt.TotalAmount, &rt.Currency, &rt.Status, &rt.PaymentStatus,
			&rt.HandoverAt, &rt.ReturnedAt, &rt.ReturnOdometerKm,
			&rt.ReturnConditionNote, &rt.DeclineReason, &rt.ReceiptReference,
			&rt.PaidOutAt, &rt.CreatedAt,
		); err != nil {
			return nil, err
		}
		rentals = append(rentals, rt)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	type renterInfo struct {
		name     string
		verified bool
		rating   *float64
	}
	cache := map[string]renterInfo{}
	for i := range rentals {
		rid := rentals[i].RenterID
		info, cached := cache[rid]
		if !cached {
			var name string
			var verified bool
			var rating *float64
			if err := tx.QueryRow(ctx, `SELECT display_name, driver_verified, avg_rating FROM logistics.get_owner_renter_summary($1::uuid)`, rid).Scan(&name, &verified, &rating); err == nil {
				info = renterInfo{name: name, verified: verified, rating: rating}
			} else {
				info = renterInfo{name: "Registered Renter"}
			}
			cache[rid] = info
		}
		rentals[i].RenterName = info.name
		rentals[i].RenterVerified = info.verified
		rentals[i].RenterRating = info.rating
	}

	return rentals, nil
}

func (r *VehicleOwnerRepository) ApproveRental(ctx context.Context, ownerID, rentalID string) error {
	return r.withTx(ctx, ownerID, func(tx pgx.Tx) error {
		var approvedID string
		return tx.QueryRow(ctx, `SELECT logistics.approve_vehicle_rental($1::uuid)::text`, rentalID).Scan(&approvedID)
	})
}

func (r *VehicleOwnerRepository) DeclineRental(ctx context.Context, ownerID, rentalID, reason string) error {
	return r.withTx(ctx, ownerID, func(tx pgx.Tx) error {
		var declinedID string
		return tx.QueryRow(ctx, `SELECT logistics.decline_vehicle_rental($1::uuid, NULLIF($2::text, ''))::text`, rentalID, reason).Scan(&declinedID)
	})
}

func (r *VehicleOwnerRepository) CompleteRentalReturn(ctx context.Context, ownerID, rentalID string, input domain.CompleteReturnInput) error {
	return r.withTx(ctx, ownerID, func(tx pgx.Tx) error {
		var status string
		return tx.QueryRow(ctx,
			`SELECT logistics.complete_vehicle_rental_return($1::uuid, $2::numeric, NULLIF($3::text, ''))`,
			rentalID, input.OdometerKm, input.ConditionNote,
		).Scan(&status)
	})
}

func (r *VehicleOwnerRepository) ListTransactions(ctx context.Context, ownerID, query, statusFilter, dateRange string) (domain.OwnerTransactionsOverview, error) {
	out := domain.OwnerTransactionsOverview{
		Currency:      "LKR",
		Entries:       []domain.VehicleRental{},
		PendingOffers: []domain.VehicleRental{},
	}

	err := r.withTx(ctx, ownerID, func(tx pgx.Tx) error {
		rentals, err := r.loadRentalsTx(ctx, tx, ownerID)
		if err != nil {
			return err
		}

		lowerQuery := strings.ToLower(query)
		var cutoff *time.Time
		now := time.Now().UTC()
		if dateRange == "30d" {
			t := now.AddDate(0, 0, -30)
			cutoff = &t
		} else if dateRange == "90d" {
			t := now.AddDate(0, 0, -90)
			cutoff = &t
		}

		for _, rt := range rentals {
			if rt.Status == "pending" {
				out.PendingOffers = append(out.PendingOffers, rt)
				continue
			}
			if rt.PaymentStatus != "held" && rt.PaymentStatus != "released" && rt.PaymentStatus != "paid_out" {
				continue
			}

			switch rt.PaymentStatus {
			case "held":
				out.HeldAmount += rt.TotalAmount
			case "released":
				out.ReleasedAmount += rt.TotalAmount
				out.RecordedIncome += rt.TotalAmount
			case "paid_out":
				out.PaidOutAmount += rt.TotalAmount
				out.RecordedIncome += rt.TotalAmount
			}

			if statusFilter != "" && statusFilter != "all" && rt.PaymentStatus != statusFilter {
				continue
			}
			if cutoff != nil {
				refDate := rt.StartAt
				if rt.PaidOutAt != nil {
					refDate = *rt.PaidOutAt
				} else if rt.HandoverAt != nil {
					refDate = *rt.HandoverAt
				}
				if refDate.Before(*cutoff) {
					continue
				}
			}
			if lowerQuery != "" {
				haystack := strings.ToLower(rt.RentalCode + " " + rt.VehicleNo + " " + rt.VehicleName + " " + rt.RenterName)
				if !strings.Contains(haystack, lowerQuery) {
					continue
				}
			}
			out.Entries = append(out.Entries, rt)
		}
		return nil
	})
	return out, err
}

func (r *VehicleOwnerRepository) GetProfile(ctx context.Context, ownerID string) (domain.OwnerProfile, error) {
	var profile domain.OwnerProfile
	err := r.withTx(ctx, ownerID, func(tx pgx.Tx) error {
		var err error
		profile, err = r.loadProfileTx(ctx, tx, ownerID)
		if err != nil {
			return err
		}
		vehicles, err := r.loadVehiclesTx(ctx, tx, ownerID)
		if err != nil {
			return err
		}
		profile.TotalVehiclesCount = len(vehicles)
		for _, v := range vehicles {
			if v.VerificationStatus == "verified" {
				profile.VerifiedVehiclesCount++
			}
		}
		if profile.VerifiedVehiclesCount > 0 {
			profile.VerificationStatus = "verified"
		} else {
			profile.VerificationStatus = "pending"
		}
		return nil
	})
	return profile, err
}

func (r *VehicleOwnerRepository) loadProfileTx(ctx context.Context, tx pgx.Tx, ownerID string) (domain.OwnerProfile, error) {
	p := domain.OwnerProfile{
		VerificationStatus: "pending",
		Documents:          []domain.Document{},
	}

	err := tx.QueryRow(ctx, `
		SELECT
			pr.id::text,
			pr.display_name,
			COALESCE(pr.contact_no, ''),
			COALESCE(pr.email, ''),
			COALESCE(pr.district, ''),
			COALESCE(pr.city, ''),
			EXISTS(SELECT 1 FROM identity.user_roles ur WHERE ur.user_id = pr.id AND ur.role_code = 'driver'),
			COALESCE(dp.is_available, false)
		FROM identity.profiles pr
		LEFT JOIN identity.driver_profiles dp ON dp.user_id = pr.id
		WHERE pr.id = $1::uuid
	`, ownerID).Scan(
		&p.UserID, &p.Name, &p.Mobile, &p.Email, &p.District, &p.City,
		&p.HasDriverRole, &p.AlsoActAsDriver,
	)
	if err != nil {
		return p, err
	}
	if !p.HasDriverRole {
		p.AlsoActAsDriver = false
	}

	docRows, err := tx.Query(ctx, `
		SELECT id::text, document_type, storage_path, COALESCE(status, 'pending'), reviewed_at, COALESCE(review_note, '')
		FROM identity.verification_documents
		WHERE user_id = $1::uuid
		ORDER BY reviewed_at DESC NULLS LAST, id
	`, ownerID)
	if err != nil {
		return p, err
	}
	defer docRows.Close()

	for docRows.Next() {
		var doc domain.Document
		var storagePath string
		if err := docRows.Scan(&doc.ID, &doc.DocumentType, &storagePath, &doc.Status, &doc.ReviewedAt, &doc.ReviewNote); err != nil {
			return p, err
		}
		doc.FileName = path.Base(storagePath)
		if doc.FileName == "." || doc.FileName == "/" {
			doc.FileName = doc.DocumentType
		}
		p.Documents = append(p.Documents, doc)
	}
	return p, docRows.Err()
}

func (r *VehicleOwnerRepository) UpdateProfile(ctx context.Context, ownerID string, input domain.OwnerProfileUpdateInput) (domain.OwnerProfile, error) {
	var profile domain.OwnerProfile
	err := r.withTx(ctx, ownerID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
			UPDATE identity.profiles
			SET display_name = $2,
			    email = NULLIF($3, '')
			WHERE id = $1::uuid
		`, ownerID, input.Name, input.Email)
		if err != nil {
			return err
		}
		profile, err = r.loadProfileTx(ctx, tx, ownerID)
		return err
	})
	return profile, err
}

func (r *VehicleOwnerRepository) SetActAsDriver(ctx context.Context, ownerID string, enabled bool) (bool, error) {
	var result bool
	err := r.withTx(ctx, ownerID, func(tx pgx.Tx) error {
		if !enabled {
			var activeCode string
			err := tx.QueryRow(ctx, `
				SELECT COALESCE(NULLIF(shipment_code, ''), '#SHP-' || UPPER(LEFT(id::text, 4)))
				FROM logistics.deliveries
				WHERE driver_id = $1::uuid
				  AND delivery_status IN ('assigned', 'in_transit', 'arrived')
				ORDER BY COALESCE(assigned_date, requested_date) DESC
				LIMIT 1
			`, ownerID).Scan(&activeCode)
			if err == nil {
				return &domain.ActiveDeliveryError{DeliveryCode: activeCode}
			}
			if !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
		}
		return tx.QueryRow(ctx, `SELECT logistics.set_vehicle_owner_driver_mode($1::boolean)`, enabled).Scan(&result)
	})
	return result, err
}

func (r *VehicleOwnerRepository) ListNotifications(ctx context.Context, ownerID string) ([]domain.Notification, error) {
	items := []domain.Notification{}
	err := r.withTx(ctx, ownerID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT id::text, COALESCE(notif_type, 'general'), COALESCE(subject_ref, ''), message, sent_datetime, COALESCE(read_status, false)
			FROM identity.notifications
			WHERE user_id = $1::uuid
			ORDER BY sent_datetime DESC NULLS LAST, id DESC
			LIMIT 25
		`, ownerID)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var n domain.Notification
			if err := rows.Scan(&n.ID, &n.Type, &n.SubjectRef, &n.Message, &n.SentAt, &n.ReadStatus); err != nil {
				return err
			}
			items = append(items, n)
		}
		return rows.Err()
	})
	return items, err
}

func (r *VehicleOwnerRepository) MarkNotificationRead(ctx context.Context, ownerID, notificationID string) error {
	return r.withTx(ctx, ownerID, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			UPDATE identity.notifications
			SET read_status = true
			WHERE id = $1::uuid AND user_id = $2::uuid
		`, notificationID, ownerID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrNotFound
		}
		return nil
	})
}
