package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/domain"
)

type Repository struct {
	pool *database.Pool
}

func New(pool *database.Pool) *Repository {
	return &Repository{pool: pool}
}

func (r *Repository) beginRead(ctx context.Context, actorID string) (pgx.Tx, error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, errors.New("could not start cropland read transaction")
	}
	if err := database.WithPrincipal(ctx, tx, actorID); err != nil {
		_ = tx.Rollback(ctx)
		return nil, errors.New("could not set cropland read principal")
	}
	return tx, nil
}

func (r *Repository) beginWrite(ctx context.Context, actorID string) (pgx.Tx, error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, errors.New("could not start cropland write transaction")
	}
	if err := database.WithPrincipal(ctx, tx, actorID); err != nil {
		_ = tx.Rollback(ctx)
		return nil, errors.New("could not set cropland write principal")
	}
	return tx, nil
}

func (r *Repository) ListReferenceData(ctx context.Context, actorID string) ([]domain.RegionProfile, []domain.CropProfile, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	regionRows, err := tx.Query(ctx, `
		SELECT
			id::text,
			region_name,
			COALESCE(season, ''),
			COALESCE(ph_level::float8, 6.5),
			COALESCE(nutrient_profile, '{}'::jsonb),
			COALESCE(avg_yield::float8, 0),
			COALESCE(local_demand_qty::float8, 0),
			agro_ecological_zone,
			climate_summary
		FROM crop_land.region_profiles
		ORDER BY region_name ASC, season ASC`)
	if err != nil {
		return nil, nil, mapDBError(err)
	}
	regions := make([]domain.RegionProfile, 0)
	for regionRows.Next() {
		var item domain.RegionProfile
		var rawNutrients []byte
		if err := regionRows.Scan(
			&item.ID,
			&item.RegionName,
			&item.Season,
			&item.PHLevel,
			&rawNutrients,
			&item.AvgYieldKgPerAcre,
			&item.LocalDemandQtyKg,
			&item.AgroEcologicalZone,
			&item.ClimateSummary,
		); err != nil {
			regionRows.Close()
			return nil, nil, errors.New("could not decode region profile")
		}
		item.NutrientProfile = make(map[string]string)
		_ = json.Unmarshal(rawNutrients, &item.NutrientProfile)
		regions = append(regions, item)
	}
	if err := regionRows.Err(); err != nil {
		regionRows.Close()
		return nil, nil, mapDBError(err)
	}
	regionRows.Close()

	profileRows, err := tx.Query(ctx, `
		SELECT
			id::text,
			region_id::text,
			crop_name,
			COALESCE(recommended_varieties, '{}'),
			standard_days_to_harvest,
			expected_yield_per_acre_kg::float8,
			COALESCE(optimal_soil_types, '{}'),
			water_requirement
		FROM crop_land.crop_profiles
		ORDER BY crop_name ASC`)
	if err != nil {
		return nil, nil, mapDBError(err)
	}
	profiles := make([]domain.CropProfile, 0)
	for profileRows.Next() {
		var p domain.CropProfile
		if err := profileRows.Scan(
			&p.ID,
			&p.RegionID,
			&p.CropName,
			&p.RecommendedVarieties,
			&p.StandardDaysToHarvest,
			&p.ExpectedYieldPerAcreKg,
			&p.OptimalSoilTypes,
			&p.WaterRequirement,
		); err != nil {
			profileRows.Close()
			return nil, nil, errors.New("could not decode crop profile")
		}
		profiles = append(profiles, p)
	}
	if err := profileRows.Err(); err != nil {
		profileRows.Close()
		return nil, nil, mapDBError(err)
	}
	profileRows.Close()

	if err := tx.Commit(ctx); err != nil {
		return nil, nil, errors.New("could not commit reference data read")
	}
	return regions, profiles, nil
}

const selectPlotColumns = `
	SELECT
		lp.id::text,
		lp.owner_id::text,
		COALESCE(lp.region_id::text, ''),
		COALESCE(rp.region_name, ''),
		lp.title,
		lp.parcel_reference,
		lp.deed_reference,
		lp.location_address,
		lp.address_line1,
		lp.address_line2,
		lp.address_city,
		lp.address_postal_code,
		lp.location_place_id,
		COALESCE(lp.extent::float8, 0),
		COALESCE(lp.extent_unit, 'acres'),
		COALESCE(lp.soil_type, ''),
		lp.irrigation_source,
		COALESCE(lp.description, ''),
		lp.land_registration_doc_name,
		lp.land_registration_doc_mime,
		lp.land_registration_doc_sha256,
		lp.land_ownership_doc_name,
		lp.land_ownership_doc_mime,
		lp.land_ownership_doc_sha256,
		lp.ownership_status,
		COALESCE(lp.ownership_reviewed_by::text, ''),
		lp.ownership_reviewed_at,
		lp.ownership_notes,
		lp.suitability_status,
		COALESCE(lp.suitability_reviewed_by::text, ''),
		lp.suitability_reviewed_at,
		lp.suitability_notes,
		COALESCE(lp.verification_status, 'pending'),
		lp.verified_date,
		COALESCE(lp.availability, false),
		lp.lease_rate_lkr::float8,
		lp.min_lease_months,
		lp.max_lease_months,
		lp.created_at,
		lp.updated_at
	FROM crop_land.land_plots lp
	LEFT JOIN crop_land.region_profiles rp ON rp.id = lp.region_id
`

func scanPlot(scanner interface{ Scan(...any) error }) (domain.LandPlot, error) {
	var p domain.LandPlot
	err := scanner.Scan(
		&p.ID,
		&p.OwnerID,
		&p.RegionID,
		&p.RegionName,
		&p.Title,
		&p.ParcelReference,
		&p.DeedReference,
		&p.LocationAddress,
		&p.AddressLine1,
		&p.AddressLine2,
		&p.AddressCity,
		&p.AddressPostalCode,
		&p.LocationPlaceID,
		&p.Extent,
		&p.ExtentUnit,
		&p.SoilType,
		&p.IrrigationSource,
		&p.Description,
		&p.LandRegistrationDocName,
		&p.LandRegistrationDocMime,
		&p.LandRegistrationDocSHA256,
		&p.LandOwnershipDocName,
		&p.LandOwnershipDocMime,
		&p.LandOwnershipDocSHA256,
		&p.OwnershipStatus,
		&p.OwnershipReviewedBy,
		&p.OwnershipReviewedAt,
		&p.OwnershipNotes,
		&p.SuitabilityStatus,
		&p.SuitabilityReviewedBy,
		&p.SuitabilityReviewedAt,
		&p.SuitabilityNotes,
		&p.VerificationStatus,
		&p.VerifiedDate,
		&p.Availability,
		&p.LeaseRateLKR,
		&p.MinLeaseMonths,
		&p.MaxLeaseMonths,
		&p.CreatedAt,
		&p.UpdatedAt,
	)
	return p, err
}

func (r *Repository) ListPlots(ctx context.Context, actorID string, filter ports.PlotFilter) ([]domain.LandPlot, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	query := selectPlotColumns
	if filter.AvailableOnly {
		query += ` WHERE lp.verification_status = 'verified' AND COALESCE(lp.availability, false) = true`
	}
	query += ` ORDER BY lp.updated_at DESC, lp.created_at DESC`

	rows, err := tx.Query(ctx, query)
	if err != nil {
		return nil, mapDBError(err)
	}
	plots := make([]domain.LandPlot, 0)
	for rows.Next() {
		p, err := scanPlot(rows)
		if err != nil {
			rows.Close()
			return nil, errors.New("could not decode land plot")
		}
		plots = append(plots, p)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, mapDBError(err)
	}
	rows.Close()
	if err := tx.Commit(ctx); err != nil {
		return nil, errors.New("could not commit plot list read")
	}
	return plots, nil
}

func (r *Repository) GetPlot(ctx context.Context, actorID, plotID string) (domain.LandPlot, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return domain.LandPlot{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	plot, err := scanPlot(tx.QueryRow(ctx, selectPlotColumns+` WHERE lp.id = $1::uuid`, plotID))
	if err != nil {
		return domain.LandPlot{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.LandPlot{}, errors.New("could not commit plot read")
	}
	return plot, nil
}

func (r *Repository) CreatePlot(ctx context.Context, actorID string, plot domain.LandPlot) (domain.LandPlot, error) {
	tx, err := r.beginWrite(ctx, actorID)
	if err != nil {
		return domain.LandPlot{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO crop_land.land_plots (
			owner_id, region_id, title, parcel_reference, deed_reference, location_address,
			address_line1, address_line2, address_city, address_postal_code, location_place_id,
			extent, extent_unit, soil_type, irrigation_source, description,
			land_registration_doc_name, land_registration_doc_mime, land_registration_doc_sha256,
			land_ownership_doc_name, land_ownership_doc_mime, land_ownership_doc_sha256,
			ownership_status, suitability_status, verification_status, availability,
			lease_rate_lkr, min_lease_months, max_lease_months
		) VALUES (
			$1::uuid, $2::uuid, $3, $4, $5, $6,
			$7, $8, $9, $10, $11,
			$12, $13, $14, $15, $16,
			$17, $18, $19,
			$20, $21, $22,
			$23, $24, $25, $26,
			$27, $28, $29
		) RETURNING id::text`,
		plot.OwnerID, plot.RegionID, plot.Title, plot.ParcelReference, plot.DeedReference, plot.LocationAddress,
		plot.AddressLine1, plot.AddressLine2, plot.AddressCity, plot.AddressPostalCode, plot.LocationPlaceID,
		plot.Extent, plot.ExtentUnit, plot.SoilType, plot.IrrigationSource, plot.Description,
		plot.LandRegistrationDocName, plot.LandRegistrationDocMime, plot.LandRegistrationDocSHA256,
		plot.LandOwnershipDocName, plot.LandOwnershipDocMime, plot.LandOwnershipDocSHA256,
		plot.OwnershipStatus, plot.SuitabilityStatus, plot.VerificationStatus, plot.Availability,
		plot.LeaseRateLKR, plot.MinLeaseMonths, plot.MaxLeaseMonths,
	).Scan(&id)
	if err != nil {
		return domain.LandPlot{}, mapDBError(err)
	}

	created, err := scanPlot(tx.QueryRow(ctx, selectPlotColumns+` WHERE lp.id = $1::uuid`, id))
	if err != nil {
		return domain.LandPlot{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.LandPlot{}, mapDBError(err)
	}
	return created, nil
}

func (r *Repository) UpdatePlot(ctx context.Context, actorID string, plot domain.LandPlot) (domain.LandPlot, error) {
	tx, err := r.beginWrite(ctx, actorID)
	if err != nil {
		return domain.LandPlot{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	tag, err := tx.Exec(ctx, `
		UPDATE crop_land.land_plots
		SET
			region_id = $2::uuid,
			title = $3,
			location_address = $4,
			address_line1 = $5,
			address_line2 = $6,
			address_city = $7,
			address_postal_code = $8,
			location_place_id = $9,
			extent = $10,
			extent_unit = $11,
			soil_type = $12,
			irrigation_source = $13,
			description = $14,
			land_registration_doc_name = $15,
			land_registration_doc_mime = $16,
			land_registration_doc_sha256 = $17,
			land_ownership_doc_name = $18,
			land_ownership_doc_mime = $19,
			land_ownership_doc_sha256 = $20,
			ownership_status = $21,
			ownership_reviewed_by = NULLIF($22, '')::uuid,
			ownership_reviewed_at = $23,
			ownership_notes = $24,
			suitability_status = $25,
			suitability_reviewed_by = NULLIF($26, '')::uuid,
			suitability_reviewed_at = $27,
			suitability_notes = $28,
			verification_status = $29,
			verified_date = $30,
			availability = $31,
			lease_rate_lkr = $32,
			min_lease_months = $33,
			max_lease_months = $34,
			updated_at = now()
		WHERE id = $1::uuid`,
		plot.ID,
		plot.RegionID,
		plot.Title,
		plot.LocationAddress,
		plot.AddressLine1,
		plot.AddressLine2,
		plot.AddressCity,
		plot.AddressPostalCode,
		plot.LocationPlaceID,
		plot.Extent,
		plot.ExtentUnit,
		plot.SoilType,
		plot.IrrigationSource,
		plot.Description,
		plot.LandRegistrationDocName,
		plot.LandRegistrationDocMime,
		plot.LandRegistrationDocSHA256,
		plot.LandOwnershipDocName,
		plot.LandOwnershipDocMime,
		plot.LandOwnershipDocSHA256,
		plot.OwnershipStatus,
		plot.OwnershipReviewedBy,
		plot.OwnershipReviewedAt,
		plot.OwnershipNotes,
		plot.SuitabilityStatus,
		plot.SuitabilityReviewedBy,
		plot.SuitabilityReviewedAt,
		plot.SuitabilityNotes,
		plot.VerificationStatus,
		plot.VerifiedDate,
		plot.Availability,
		plot.LeaseRateLKR,
		plot.MinLeaseMonths,
		plot.MaxLeaseMonths,
	)
	if err != nil {
		return domain.LandPlot{}, mapDBError(err)
	}
	if tag.RowsAffected() == 0 {
		return domain.LandPlot{}, domain.ErrForbidden
	}

	updated, err := scanPlot(tx.QueryRow(ctx, selectPlotColumns+` WHERE lp.id = $1::uuid`, plot.ID))
	if err != nil {
		return domain.LandPlot{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.LandPlot{}, mapDBError(err)
	}
	return updated, nil
}

const selectAgreementColumns = `
	SELECT
		la.id::text,
		la.land_id::text,
		COALESCE(lp.title, ''),
		COALESCE(lp.parcel_reference, ''),
		COALESCE(lp.owner_id::text, ''),
		COALESCE(lp.extent_unit, 'acres'),
		la.farmer_id::text,
		COALESCE(la.agreement_type, 'fixed_lease'),
		la.requested_extent::float8,
		la.lease_months,
		to_char(la.start_date, 'YYYY-MM-DD'),
		to_char(la.end_date, 'YYYY-MM-DD'),
		la.proposed_crop,
		COALESCE(la.description, ''),
		COALESCE(to_char(la.agreed_date, 'YYYY-MM-DD'), ''),
		COALESCE(la.status, 'pending'),
		COALESCE(la.profit_share_percentage::float8, 0),
		COALESCE(la.fixed_amount::float8, 0),
		la.owner_notes,
		la.decided_at,
		la.created_at,
		la.updated_at
	FROM crop_land.land_agreements la
	LEFT JOIN crop_land.land_plots lp ON lp.id = la.land_id
`

func scanAgreement(scanner interface{ Scan(...any) error }) (domain.LandAgreement, error) {
	var a domain.LandAgreement
	err := scanner.Scan(
		&a.ID,
		&a.LandID,
		&a.PlotTitle,
		&a.ParcelReference,
		&a.PlotOwnerID,
		&a.ExtentUnit,
		&a.FarmerID,
		&a.AgreementType,
		&a.RequestedExtent,
		&a.LeaseMonths,
		&a.StartDate,
		&a.EndDate,
		&a.ProposedCrop,
		&a.Description,
		&a.AgreedDate,
		&a.Status,
		&a.ProfitSharePercentage,
		&a.FixedAmountLKR,
		&a.OwnerNotes,
		&a.DecidedAt,
		&a.CreatedAt,
		&a.UpdatedAt,
	)
	return a, err
}

func (r *Repository) ListAgreements(ctx context.Context, actorID string) ([]domain.LandAgreement, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, selectAgreementColumns+` ORDER BY la.updated_at DESC, la.created_at DESC`)
	if err != nil {
		return nil, mapDBError(err)
	}
	agreements := make([]domain.LandAgreement, 0)
	for rows.Next() {
		a, err := scanAgreement(rows)
		if err != nil {
			rows.Close()
			return nil, errors.New("could not decode land agreement")
		}
		agreements = append(agreements, a)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, mapDBError(err)
	}
	rows.Close()
	if err := tx.Commit(ctx); err != nil {
		return nil, errors.New("could not commit agreement list read")
	}
	return agreements, nil
}

func (r *Repository) GetAgreement(ctx context.Context, actorID, agreementID string) (domain.LandAgreement, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return domain.LandAgreement{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	a, err := scanAgreement(tx.QueryRow(ctx, selectAgreementColumns+` WHERE la.id = $1::uuid`, agreementID))
	if err != nil {
		return domain.LandAgreement{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.LandAgreement{}, errors.New("could not commit agreement read")
	}
	return a, nil
}

func (r *Repository) HasPendingFarmerOverlap(ctx context.Context, actorID, landID, farmerID string, startDate, endDate time.Time) (bool, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var exists bool
	err = tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM crop_land.land_agreements
			WHERE land_id = $1::uuid
			  AND farmer_id = $2::uuid
			  AND status = 'pending'
			  AND start_date <= $4::date
			  AND end_date >= $3::date
		)`, landID, farmerID, domain.FormatISODate(startDate), domain.FormatISODate(endDate)).Scan(&exists)
	if err != nil {
		return false, mapDBError(err)
	}
	_ = tx.Commit(ctx)
	return exists, nil
}

func (r *Repository) SumActiveOverlappingExtent(ctx context.Context, actorID, landID string, startDate, endDate time.Time, excludeAgreementID string) (float64, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	total, err := sumActiveOverlapTx(ctx, tx, landID, domain.FormatISODate(startDate), domain.FormatISODate(endDate), excludeAgreementID)
	if err != nil {
		return 0, err
	}
	_ = tx.Commit(ctx)
	return total, nil
}

func sumActiveOverlapTx(ctx context.Context, tx pgx.Tx, landID, startISO, endISO, excludeID string) (float64, error) {
	var total float64
	err := tx.QueryRow(ctx, `
		SELECT COALESCE(SUM(requested_extent), 0)::float8
		FROM crop_land.land_agreements
		WHERE land_id = $1::uuid
		  AND status = 'active'
		  AND ($4 = '' OR id <> NULLIF($4, '')::uuid)
		  AND start_date <= $3::date
		  AND end_date >= $2::date`,
		landID, startISO, endISO, excludeID,
	).Scan(&total)
	return total, mapDBError(err)
}

func (r *Repository) CreateAgreement(ctx context.Context, actorID string, agreement domain.LandAgreement) (domain.LandAgreement, error) {
	tx, err := r.beginWrite(ctx, actorID)
	if err != nil {
		return domain.LandAgreement{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `SELECT crop_land.ensure_actor_farmer_profile()`); err != nil {
		return domain.LandAgreement{}, mapDBError(err)
	}

	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO crop_land.land_agreements (
			land_id, farmer_id, agreement_type, lease_period, requested_extent, lease_months,
			start_date, end_date, proposed_crop, description, status, profit_share_percentage, fixed_amount
		) VALUES (
			$1::uuid, $2::uuid, $3, make_interval(months => $6), $4, $6,
			$7::date, $8::date, $9, $10, $11, $12, $5
		) RETURNING id::text`,
		agreement.LandID,
		agreement.FarmerID,
		agreement.AgreementType,
		agreement.RequestedExtent,
		agreement.FixedAmountLKR,
		agreement.LeaseMonths,
		agreement.StartDate,
		agreement.EndDate,
		agreement.ProposedCrop,
		agreement.Description,
		agreement.Status,
		agreement.ProfitSharePercentage,
	).Scan(&id)
	if err != nil {
		return domain.LandAgreement{}, mapDBError(err)
	}

	created, err := scanAgreement(tx.QueryRow(ctx, selectAgreementColumns+` WHERE la.id = $1::uuid`, id))
	if err != nil {
		return domain.LandAgreement{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.LandAgreement{}, mapDBError(err)
	}
	return created, nil
}

func (r *Repository) DecideAgreementAtomic(ctx context.Context, actorID, agreementID string, decide ports.AgreementDecisionFunc) (domain.LandAgreement, error) {
	tx, err := r.beginWrite(ctx, actorID)
	if err != nil {
		return domain.LandAgreement{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	agreement, err := scanAgreement(tx.QueryRow(ctx, selectAgreementColumns+` WHERE la.id = $1::uuid FOR UPDATE OF la`, agreementID))
	if err != nil {
		return domain.LandAgreement{}, mapDBError(err)
	}
	plot, err := scanPlot(tx.QueryRow(ctx, selectPlotColumns+` WHERE lp.id = $1::uuid FOR UPDATE OF lp`, agreement.LandID))
	if err != nil {
		return domain.LandAgreement{}, mapDBError(err)
	}
	activeOverlap, err := sumActiveOverlapTx(ctx, tx, plot.ID, agreement.StartDate, agreement.EndDate, agreement.ID)
	if err != nil {
		return domain.LandAgreement{}, err
	}

	updated, err := decide(plot, agreement, activeOverlap)
	if err != nil {
		return domain.LandAgreement{}, err
	}

	tag, err := tx.Exec(ctx, `
		UPDATE crop_land.land_agreements
		SET
			agreed_date = NULLIF($2, '')::date,
			status = $3,
			owner_notes = $4,
			decided_at = $5,
			updated_at = now()
		WHERE id = $1::uuid`,
		updated.ID, updated.AgreedDate, updated.Status, updated.OwnerNotes, updated.DecidedAt,
	)
	if err != nil {
		return domain.LandAgreement{}, mapDBError(err)
	}
	if tag.RowsAffected() == 0 {
		return domain.LandAgreement{}, domain.ErrForbidden
	}

	saved, err := scanAgreement(tx.QueryRow(ctx, selectAgreementColumns+` WHERE la.id = $1::uuid`, updated.ID))
	if err != nil {
		return domain.LandAgreement{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.LandAgreement{}, mapDBError(err)
	}
	return saved, nil
}

func (r *Repository) UpdateAgreementStatus(ctx context.Context, actorID string, agreement domain.LandAgreement) (domain.LandAgreement, error) {
	tx, err := r.beginWrite(ctx, actorID)
	if err != nil {
		return domain.LandAgreement{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	tag, err := tx.Exec(ctx, `
		UPDATE crop_land.land_agreements
		SET
			agreed_date = NULLIF($2, '')::date,
			status = $3,
			owner_notes = $4,
			decided_at = $5,
			updated_at = now()
		WHERE id = $1::uuid`,
		agreement.ID, agreement.AgreedDate, agreement.Status, agreement.OwnerNotes, agreement.DecidedAt,
	)
	if err != nil {
		return domain.LandAgreement{}, mapDBError(err)
	}
	if tag.RowsAffected() == 0 {
		return domain.LandAgreement{}, domain.ErrForbidden
	}

	saved, err := scanAgreement(tx.QueryRow(ctx, selectAgreementColumns+` WHERE la.id = $1::uuid`, agreement.ID))
	if err != nil {
		return domain.LandAgreement{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.LandAgreement{}, mapDBError(err)
	}
	return saved, nil
}

const selectPlanColumns = `
	SELECT
		cp.id::text,
		cp.land_id::text,
		COALESCE(lp.title, ''),
		COALESCE(lp.parcel_reference, ''),
		COALESCE(lp.extent_unit, 'acres'),
		cp.farmer_id::text,
		COALESCE(cp.agreement_id::text, ''),
		cp.title,
		cp.season,
		COALESCE(cp.crop_profile_id::text, ''),
		cp.selected_crop_name,
		cp.selected_variety,
		COALESCE(cp.ai_suggested_crop, ''),
		COALESCE(cp.ai_recommendation_score::float8, 0),
		to_char(cp.planting_start_date, 'YYYY-MM-DD'),
		to_char(cp.planting_end_date, 'YYYY-MM-DD'),
		COALESCE(cp.cultivable_extent::float8, 0),
		COALESCE(cp.expected_yield::float8, 0),
		cp.irrigation_plan,
		cp.fertilizer_plan,
		cp.farmer_notes,
		COALESCE(cp.approval_status, 'draft'),
		COALESCE(to_char(cp.approved_date, 'YYYY-MM-DD'), ''),
		COALESCE(cp.reviewed_by::text, ''),
		cp.reviewed_at,
		cp.officer_notes,
		cp.revision_number,
		cp.created_at,
		cp.updated_at
	FROM crop_land.cultivation_plans cp
	LEFT JOIN crop_land.land_plots lp ON lp.id = cp.land_id
`

func scanPlan(scanner interface{ Scan(...any) error }) (domain.CultivationPlan, error) {
	var p domain.CultivationPlan
	err := scanner.Scan(
		&p.ID,
		&p.LandID,
		&p.PlotTitle,
		&p.ParcelReference,
		&p.ExtentUnit,
		&p.FarmerID,
		&p.AgreementID,
		&p.Title,
		&p.Season,
		&p.CropProfileID,
		&p.SelectedCropName,
		&p.SelectedVariety,
		&p.AISuggestedCrop,
		&p.AIRecommendationScore,
		&p.PlantingStartDate,
		&p.PlantingEndDate,
		&p.CultivableExtent,
		&p.ExpectedYieldKg,
		&p.IrrigationPlan,
		&p.FertilizerPlan,
		&p.FarmerNotes,
		&p.ApprovalStatus,
		&p.ApprovedDate,
		&p.ReviewedBy,
		&p.ReviewedAt,
		&p.OfficerNotes,
		&p.RevisionNumber,
		&p.CreatedAt,
		&p.UpdatedAt,
	)
	return p, err
}

func (r *Repository) ListPlans(ctx context.Context, actorID string) ([]domain.CultivationPlan, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, selectPlanColumns+` ORDER BY cp.updated_at DESC, cp.created_at DESC`)
	if err != nil {
		return nil, mapDBError(err)
	}
	plans := make([]domain.CultivationPlan, 0)
	for rows.Next() {
		p, err := scanPlan(rows)
		if err != nil {
			rows.Close()
			return nil, errors.New("could not decode cultivation plan")
		}
		plans = append(plans, p)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, mapDBError(err)
	}
	rows.Close()
	if err := tx.Commit(ctx); err != nil {
		return nil, errors.New("could not commit cultivation plan list read")
	}
	return plans, nil
}

func (r *Repository) GetPlan(ctx context.Context, actorID, planID string) (domain.CultivationPlan, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return domain.CultivationPlan{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	p, err := scanPlan(tx.QueryRow(ctx, selectPlanColumns+` WHERE cp.id = $1::uuid`, planID))
	if err != nil {
		return domain.CultivationPlan{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.CultivationPlan{}, errors.New("could not commit cultivation plan read")
	}
	return p, nil
}

func (r *Repository) CreatePlan(ctx context.Context, actorID string, plan domain.CultivationPlan) (domain.CultivationPlan, error) {
	tx, err := r.beginWrite(ctx, actorID)
	if err != nil {
		return domain.CultivationPlan{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `SELECT crop_land.ensure_actor_farmer_profile()`); err != nil {
		return domain.CultivationPlan{}, mapDBError(err)
	}

	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO crop_land.cultivation_plans (
			land_id, farmer_id, agreement_id, title, season, crop_profile_id,
			selected_crop_name, selected_variety, ai_suggested_crop, ai_recommendation_score,
			planting_window, planting_start_date, planting_end_date, cultivable_extent,
			expected_yield, irrigation_plan, fertilizer_plan, farmer_notes,
			approval_status, revision_number
		) VALUES (
			$1::uuid, $2::uuid, NULLIF($3, '')::uuid, $4, $5, NULLIF($6, '')::uuid,
			$7, $8, $9, $10,
			daterange($11::date, $12::date, '[]'), $11::date, $12::date, $13,
			$14, $15, $16, $17,
			$18, $19
		) RETURNING id::text`,
		plan.LandID,
		plan.FarmerID,
		plan.AgreementID,
		plan.Title,
		plan.Season,
		plan.CropProfileID,
		plan.SelectedCropName,
		plan.SelectedVariety,
		plan.AISuggestedCrop,
		plan.AIRecommendationScore,
		plan.PlantingStartDate,
		plan.PlantingEndDate,
		plan.CultivableExtent,
		plan.ExpectedYieldKg,
		plan.IrrigationPlan,
		plan.FertilizerPlan,
		plan.FarmerNotes,
		plan.ApprovalStatus,
		plan.RevisionNumber,
	).Scan(&id)
	if err != nil {
		return domain.CultivationPlan{}, mapDBError(err)
	}

	created, err := scanPlan(tx.QueryRow(ctx, selectPlanColumns+` WHERE cp.id = $1::uuid`, id))
	if err != nil {
		return domain.CultivationPlan{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.CultivationPlan{}, mapDBError(err)
	}
	return created, nil
}

func (r *Repository) UpdatePlan(ctx context.Context, actorID string, plan domain.CultivationPlan) (domain.CultivationPlan, error) {
	tx, err := r.beginWrite(ctx, actorID)
	if err != nil {
		return domain.CultivationPlan{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	tag, err := tx.Exec(ctx, `
		UPDATE crop_land.cultivation_plans
		SET
			title = $2,
			season = $3,
			crop_profile_id = NULLIF($4, '')::uuid,
			selected_crop_name = $5,
			selected_variety = $6,
			ai_suggested_crop = $7,
			ai_recommendation_score = $8,
			planting_window = daterange($9::date, $10::date, '[]'),
			planting_start_date = $9::date,
			planting_end_date = $10::date,
			cultivable_extent = $11,
			expected_yield = $12,
			irrigation_plan = $13,
			fertilizer_plan = $14,
			farmer_notes = $15,
			approval_status = $16,
			approved_date = NULLIF($17, '')::date,
			reviewed_by = NULLIF($18, '')::uuid,
			reviewed_at = $19,
			officer_notes = $20,
			revision_number = $21,
			updated_at = now()
		WHERE id = $1::uuid`,
		plan.ID,
		plan.Title,
		plan.Season,
		plan.CropProfileID,
		plan.SelectedCropName,
		plan.SelectedVariety,
		plan.AISuggestedCrop,
		plan.AIRecommendationScore,
		plan.PlantingStartDate,
		plan.PlantingEndDate,
		plan.CultivableExtent,
		plan.ExpectedYieldKg,
		plan.IrrigationPlan,
		plan.FertilizerPlan,
		plan.FarmerNotes,
		plan.ApprovalStatus,
		plan.ApprovedDate,
		plan.ReviewedBy,
		plan.ReviewedAt,
		plan.OfficerNotes,
		plan.RevisionNumber,
	)
	if err != nil {
		return domain.CultivationPlan{}, mapDBError(err)
	}
	if tag.RowsAffected() == 0 {
		return domain.CultivationPlan{}, domain.ErrForbidden
	}

	updated, err := scanPlan(tx.QueryRow(ctx, selectPlanColumns+` WHERE cp.id = $1::uuid`, plan.ID))
	if err != nil {
		return domain.CultivationPlan{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.CultivationPlan{}, mapDBError(err)
	}
	return updated, nil
}

const selectCropColumns = `
	SELECT
		c.id::text,
		c.plan_id::text,
		COALESCE(cp.title, ''),
		COALESCE(cp.land_id::text, ''),
		COALESCE(lp.title, ''),
		COALESCE(lp.extent_unit, 'acres'),
		COALESCE(cp.farmer_id::text, ''),
		COALESCE(c.crop_profile_id::text, ''),
		c.crop_name,
		COALESCE(c.variety, ''),
		c.planted_extent::float8,
		COALESCE(to_char(c.planted_date, 'YYYY-MM-DD'), ''),
		COALESCE(c.days_to_harvest, 90),
		COALESCE(to_char(c.expected_harvest_date, 'YYYY-MM-DD'), ''),
		c.predicted_yield_kg::float8,
		COALESCE(c.growth_stage, 'germination'),
		c.health_status,
		c.alert_level,
		c.alert_message,
		c.created_at,
		c.updated_at
	FROM crop_land.crops c
	LEFT JOIN crop_land.cultivation_plans cp ON cp.id = c.plan_id
	LEFT JOIN crop_land.land_plots lp ON lp.id = cp.land_id
`

func scanCrop(scanner interface{ Scan(...any) error }) (domain.Crop, error) {
	var c domain.Crop
	err := scanner.Scan(
		&c.ID,
		&c.PlanID,
		&c.PlanTitle,
		&c.LandID,
		&c.PlotTitle,
		&c.ExtentUnit,
		&c.FarmerID,
		&c.CropProfileID,
		&c.CropName,
		&c.Variety,
		&c.PlantedExtent,
		&c.PlantedDate,
		&c.DaysToHarvest,
		&c.ExpectedHarvestDate,
		&c.PredictedYieldKg,
		&c.GrowthStage,
		&c.HealthStatus,
		&c.AlertLevel,
		&c.AlertMessage,
		&c.CreatedAt,
		&c.UpdatedAt,
	)
	return c, err
}

func (r *Repository) ListCrops(ctx context.Context, actorID string) ([]domain.Crop, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, selectCropColumns+` ORDER BY c.updated_at DESC, c.created_at DESC`)
	if err != nil {
		return nil, mapDBError(err)
	}
	crops := make([]domain.Crop, 0)
	for rows.Next() {
		c, err := scanCrop(rows)
		if err != nil {
			rows.Close()
			return nil, errors.New("could not decode crop")
		}
		crops = append(crops, c)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, mapDBError(err)
	}
	rows.Close()
	if err := tx.Commit(ctx); err != nil {
		return nil, errors.New("could not commit crop list read")
	}
	return crops, nil
}

func (r *Repository) GetCrop(ctx context.Context, actorID, cropID string) (domain.Crop, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return domain.Crop{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	c, err := scanCrop(tx.QueryRow(ctx, selectCropColumns+` WHERE c.id = $1::uuid`, cropID))
	if err != nil {
		return domain.Crop{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.Crop{}, errors.New("could not commit crop read")
	}
	return c, nil
}

func (r *Repository) SumPlanPlantedExtent(ctx context.Context, actorID, planID string) (float64, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var total float64
	err = tx.QueryRow(ctx, `
		SELECT COALESCE(SUM(planted_extent), 0)::float8
		FROM crop_land.crops
		WHERE plan_id = $1::uuid`, planID).Scan(&total)
	if err != nil {
		return 0, mapDBError(err)
	}
	_ = tx.Commit(ctx)
	return total, nil
}

func (r *Repository) CreateCrop(ctx context.Context, actorID string, crop domain.Crop, milestoneTasks []domain.AgronomicTask) (domain.Crop, error) {
	tx, err := r.beginWrite(ctx, actorID)
	if err != nil {
		return domain.Crop{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO crop_land.crops (
			plan_id, crop_profile_id, crop_name, variety, planted_extent, planted_date,
			days_to_harvest, expected_harvest_date, predicted_yield_kg, growth_stage,
			health_status, alert_level, alert_message
		) VALUES (
			$1::uuid, NULLIF($2, '')::uuid, $3, $4, $5, $6::date,
			$7, $8::date, $9, $10,
			$11, $12, $13
		) RETURNING id::text`,
		crop.PlanID,
		crop.CropProfileID,
		crop.CropName,
		crop.Variety,
		crop.PlantedExtent,
		crop.PlantedDate,
		crop.DaysToHarvest,
		crop.ExpectedHarvestDate,
		crop.PredictedYieldKg,
		crop.GrowthStage,
		crop.HealthStatus,
		crop.AlertLevel,
		crop.AlertMessage,
	).Scan(&id)
	if err != nil {
		return domain.Crop{}, mapDBError(err)
	}

	for _, task := range milestoneTasks {
		_, err = tx.Exec(ctx, `
			INSERT INTO crop_land.agronomic_tasks (
				crop_id, created_by, task_type, title, description,
				due_date, status, auto_generated, completed_at
			) VALUES (
				$1::uuid, $2::uuid, $3, $4, $5,
				$6::date, $7, $8, $9
			)`,
			id,
			task.CreatedBy,
			task.TaskType,
			task.Title,
			task.Description,
			task.DueDate,
			task.Status,
			task.AutoGenerated,
			task.CompletedAt,
		)
		if err != nil {
			return domain.Crop{}, mapDBError(err)
		}
	}

	created, err := scanCrop(tx.QueryRow(ctx, selectCropColumns+` WHERE c.id = $1::uuid`, id))
	if err != nil {
		return domain.Crop{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.Crop{}, mapDBError(err)
	}
	return created, nil
}

func (r *Repository) ListObservations(ctx context.Context, actorID, cropID string) ([]domain.CropObservation, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, `
		SELECT
			id::text,
			crop_id::text,
			COALESCE(recorded_by::text, ''),
			COALESCE(observed_date, now()),
			COALESCE(stage_observed, ''),
			COALESCE(image_path, ''),
			photo_data_url,
			photo_mime_type,
			photo_sha256,
			leaf_discoloration,
			lesion_coverage_pct::float8,
			canopy_vigor_pct::float8,
			COALESCE(issue_type, 'none'),
			COALESCE(severity, 'none'),
			COALESCE(ai_detection_score::float8, 0),
			COALESCE(recommended_action, ''),
			notes
		FROM crop_land.crop_observations
		WHERE crop_id = $1::uuid
		ORDER BY observed_date DESC`, cropID)
	if err != nil {
		return nil, mapDBError(err)
	}
	observations := make([]domain.CropObservation, 0)
	for rows.Next() {
		var o domain.CropObservation
		if err := rows.Scan(
			&o.ID,
			&o.CropID,
			&o.RecordedBy,
			&o.ObservedDate,
			&o.StageObserved,
			&o.ImagePath,
			&o.PhotoDataURL,
			&o.PhotoMimeType,
			&o.PhotoSHA256,
			&o.LeafDiscoloration,
			&o.LesionCoveragePct,
			&o.CanopyVigorPct,
			&o.IssueType,
			&o.Severity,
			&o.AIDetectionScore,
			&o.RecommendedAction,
			&o.Notes,
		); err != nil {
			rows.Close()
			return nil, errors.New("could not decode crop observation")
		}
		observations = append(observations, o)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, mapDBError(err)
	}
	rows.Close()
	if err := tx.Commit(ctx); err != nil {
		return nil, errors.New("could not commit observation list read")
	}
	return observations, nil
}

func (r *Repository) RecordObservation(ctx context.Context, actorID string, observation domain.CropObservation, updatedCrop domain.Crop) (domain.CropObservation, domain.Crop, error) {
	tx, err := r.beginWrite(ctx, actorID)
	if err != nil {
		return domain.CropObservation{}, domain.Crop{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	err = tx.QueryRow(ctx, `
		INSERT INTO crop_land.crop_observations (
			crop_id, recorded_by, observed_date, stage_observed, image_path,
			photo_data_url, photo_mime_type, photo_sha256, leaf_discoloration,
			lesion_coverage_pct, canopy_vigor_pct, issue_type, severity,
			ai_detection_score, recommended_action, notes
		) VALUES (
			$1::uuid, $2::uuid, $3, $4, $5,
			$6, $7, $8, $9,
			$10, $11, $12, $13,
			$14, $15, $16
		) RETURNING id::text`,
		observation.CropID,
		observation.RecordedBy,
		observation.ObservedDate,
		observation.StageObserved,
		observation.ImagePath,
		observation.PhotoDataURL,
		observation.PhotoMimeType,
		observation.PhotoSHA256,
		observation.LeafDiscoloration,
		observation.LesionCoveragePct,
		observation.CanopyVigorPct,
		observation.IssueType,
		observation.Severity,
		observation.AIDetectionScore,
		observation.RecommendedAction,
		observation.Notes,
	).Scan(&observation.ID)
	if err != nil {
		return domain.CropObservation{}, domain.Crop{}, mapDBError(err)
	}

	tag, err := tx.Exec(ctx, `
		UPDATE crop_land.crops
		SET
			days_to_harvest = $2,
			expected_harvest_date = $3::date,
			predicted_yield_kg = $4,
			growth_stage = $5,
			health_status = $6,
			alert_level = $7,
			alert_message = $8,
			updated_at = now()
		WHERE id = $1::uuid`,
		updatedCrop.ID,
		updatedCrop.DaysToHarvest,
		updatedCrop.ExpectedHarvestDate,
		updatedCrop.PredictedYieldKg,
		updatedCrop.GrowthStage,
		updatedCrop.HealthStatus,
		updatedCrop.AlertLevel,
		updatedCrop.AlertMessage,
	)
	if err != nil {
		return domain.CropObservation{}, domain.Crop{}, mapDBError(err)
	}
	if tag.RowsAffected() == 0 {
		return domain.CropObservation{}, domain.Crop{}, domain.ErrForbidden
	}

	savedCrop, err := scanCrop(tx.QueryRow(ctx, selectCropColumns+` WHERE c.id = $1::uuid`, updatedCrop.ID))
	if err != nil {
		return domain.CropObservation{}, domain.Crop{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.CropObservation{}, domain.Crop{}, mapDBError(err)
	}
	return observation, savedCrop, nil
}

func (r *Repository) ListHarvests(ctx context.Context, actorID, cropID string) ([]domain.Harvest, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, `
		SELECT
			id::text,
			crop_id::text,
			COALESCE(recorded_by::text, ''),
			batch_reference,
			COALESCE(predicted_qty::float8, 0),
			COALESCE(actual_qty::float8, 0),
			loss_qty::float8,
			COALESCE(to_char(harvest_date, 'YYYY-MM-DD'), ''),
			COALESCE(quality_grade, 'A'),
			COALESCE(surplus_qty::float8, 0),
			COALESCE(harvest_status, 'completed'),
			COALESCE(unit, 'kg'),
			notes,
			created_at
		FROM crop_land.harvests
		WHERE crop_id = $1::uuid
		ORDER BY harvest_date DESC, created_at DESC`, cropID)
	if err != nil {
		return nil, mapDBError(err)
	}
	harvests := make([]domain.Harvest, 0)
	for rows.Next() {
		var h domain.Harvest
		if err := rows.Scan(
			&h.ID,
			&h.CropID,
			&h.RecordedBy,
			&h.BatchReference,
			&h.PredictedQtyKg,
			&h.ActualQtyKg,
			&h.LossQtyKg,
			&h.HarvestDate,
			&h.QualityGrade,
			&h.SurplusQtyKg,
			&h.HarvestStatus,
			&h.Unit,
			&h.Notes,
			&h.CreatedAt,
		); err != nil {
			rows.Close()
			return nil, errors.New("could not decode harvest record")
		}
		harvests = append(harvests, h)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, mapDBError(err)
	}
	rows.Close()
	if err := tx.Commit(ctx); err != nil {
		return nil, errors.New("could not commit harvest list read")
	}
	return harvests, nil
}

func (r *Repository) RecordHarvest(ctx context.Context, actorID string, harvest domain.Harvest, updatedCrop domain.Crop) (domain.Harvest, domain.Crop, error) {
	tx, err := r.beginWrite(ctx, actorID)
	if err != nil {
		return domain.Harvest{}, domain.Crop{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	err = tx.QueryRow(ctx, `
		INSERT INTO crop_land.harvests (
			crop_id, recorded_by, batch_reference, predicted_qty, actual_qty,
			loss_qty, harvest_date, quality_grade, surplus_qty, harvest_status,
			unit, notes
		) VALUES (
			$1::uuid, $2::uuid, $3, $4, $5,
			$6, $7::date, $8, $9, $10,
			$11, $12
		) RETURNING id::text, created_at`,
		harvest.CropID,
		harvest.RecordedBy,
		harvest.BatchReference,
		harvest.PredictedQtyKg,
		harvest.ActualQtyKg,
		harvest.LossQtyKg,
		harvest.HarvestDate,
		harvest.QualityGrade,
		harvest.SurplusQtyKg,
		harvest.HarvestStatus,
		harvest.Unit,
		harvest.Notes,
	).Scan(&harvest.ID, &harvest.CreatedAt)
	if err != nil {
		return domain.Harvest{}, domain.Crop{}, mapDBError(err)
	}

	tag, err := tx.Exec(ctx, `
		UPDATE crop_land.crops
		SET
			growth_stage = $2,
			alert_level = $3,
			alert_message = $4,
			updated_at = now()
		WHERE id = $1::uuid`,
		updatedCrop.ID,
		updatedCrop.GrowthStage,
		updatedCrop.AlertLevel,
		updatedCrop.AlertMessage,
	)
	if err != nil {
		return domain.Harvest{}, domain.Crop{}, mapDBError(err)
	}
	if tag.RowsAffected() == 0 {
		return domain.Harvest{}, domain.Crop{}, domain.ErrForbidden
	}

	savedCrop, err := scanCrop(tx.QueryRow(ctx, selectCropColumns+` WHERE c.id = $1::uuid`, updatedCrop.ID))
	if err != nil {
		return domain.Harvest{}, domain.Crop{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.Harvest{}, domain.Crop{}, mapDBError(err)
	}
	return harvest, savedCrop, nil
}

const selectTaskColumns = `
	SELECT
		id::text,
		crop_id::text,
		created_by::text,
		task_type,
		title,
		description,
		to_char(due_date, 'YYYY-MM-DD'),
		status,
		auto_generated,
		completed_at,
		created_at,
		updated_at
	FROM crop_land.agronomic_tasks
`

func scanTask(scanner interface{ Scan(...any) error }) (domain.AgronomicTask, error) {
	var t domain.AgronomicTask
	err := scanner.Scan(
		&t.ID,
		&t.CropID,
		&t.CreatedBy,
		&t.TaskType,
		&t.Title,
		&t.Description,
		&t.DueDate,
		&t.Status,
		&t.AutoGenerated,
		&t.CompletedAt,
		&t.CreatedAt,
		&t.UpdatedAt,
	)
	return t, err
}

func (r *Repository) ListCropTasks(ctx context.Context, actorID, cropID string) ([]domain.AgronomicTask, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, selectTaskColumns+` WHERE crop_id = $1::uuid ORDER BY due_date ASC, created_at ASC`, cropID)
	if err != nil {
		return nil, mapDBError(err)
	}
	tasks := make([]domain.AgronomicTask, 0)
	for rows.Next() {
		t, err := scanTask(rows)
		if err != nil {
			rows.Close()
			return nil, errors.New("could not decode agronomic task")
		}
		tasks = append(tasks, t)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, mapDBError(err)
	}
	rows.Close()
	if err := tx.Commit(ctx); err != nil {
		return nil, errors.New("could not commit task list read")
	}
	return tasks, nil
}

func (r *Repository) GetTask(ctx context.Context, actorID, taskID string) (domain.AgronomicTask, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return domain.AgronomicTask{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	task, err := scanTask(tx.QueryRow(ctx, selectTaskColumns+` WHERE id = $1::uuid`, taskID))
	if err != nil {
		return domain.AgronomicTask{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.AgronomicTask{}, errors.New("could not commit task read")
	}
	return task, nil
}

func (r *Repository) CreateTask(ctx context.Context, actorID string, task domain.AgronomicTask) (domain.AgronomicTask, error) {
	tx, err := r.beginWrite(ctx, actorID)
	if err != nil {
		return domain.AgronomicTask{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO crop_land.agronomic_tasks (
			crop_id, created_by, task_type, title, description,
			due_date, status, auto_generated, completed_at
		) VALUES (
			$1::uuid, $2::uuid, $3, $4, $5,
			$6::date, $7, $8, $9
		) RETURNING id::text`,
		task.CropID,
		task.CreatedBy,
		task.TaskType,
		task.Title,
		task.Description,
		task.DueDate,
		task.Status,
		task.AutoGenerated,
		task.CompletedAt,
	).Scan(&id)
	if err != nil {
		return domain.AgronomicTask{}, mapDBError(err)
	}

	created, err := scanTask(tx.QueryRow(ctx, selectTaskColumns+` WHERE id = $1::uuid`, id))
	if err != nil {
		return domain.AgronomicTask{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.AgronomicTask{}, mapDBError(err)
	}
	return created, nil
}

func (r *Repository) UpdateTaskStatus(ctx context.Context, actorID string, task domain.AgronomicTask) (domain.AgronomicTask, error) {
	tx, err := r.beginWrite(ctx, actorID)
	if err != nil {
		return domain.AgronomicTask{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	tag, err := tx.Exec(ctx, `
		UPDATE crop_land.agronomic_tasks
		SET
			status = $2,
			completed_at = $3,
			updated_at = now()
		WHERE id = $1::uuid`,
		task.ID,
		task.Status,
		task.CompletedAt,
	)
	if err != nil {
		return domain.AgronomicTask{}, mapDBError(err)
	}
	if tag.RowsAffected() == 0 {
		return domain.AgronomicTask{}, domain.ErrForbidden
	}

	updated, err := scanTask(tx.QueryRow(ctx, selectTaskColumns+` WHERE id = $1::uuid`, task.ID))
	if err != nil {
		return domain.AgronomicTask{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.AgronomicTask{}, mapDBError(err)
	}
	return updated, nil
}

func (r *Repository) ListSoilReadings(ctx context.Context, actorID, landID string) ([]domain.SoilReading, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, `
		SELECT
			id::text,
			land_id::text,
			recorded_by::text,
			ph_level::float8,
			moisture_pct::float8,
			npk_notes,
			recorded_at,
			created_at
		FROM crop_land.soil_readings
		WHERE land_id = $1::uuid
		ORDER BY recorded_at DESC, created_at DESC`, landID)
	if err != nil {
		return nil, mapDBError(err)
	}
	readings := make([]domain.SoilReading, 0)
	for rows.Next() {
		var item domain.SoilReading
		if err := rows.Scan(
			&item.ID,
			&item.LandID,
			&item.RecordedBy,
			&item.PHLevel,
			&item.MoisturePct,
			&item.NPKNotes,
			&item.RecordedAt,
			&item.CreatedAt,
		); err != nil {
			rows.Close()
			return nil, errors.New("could not decode soil reading")
		}
		readings = append(readings, item)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, mapDBError(err)
	}
	rows.Close()
	if err := tx.Commit(ctx); err != nil {
		return nil, errors.New("could not commit soil reading list read")
	}
	return readings, nil
}

func (r *Repository) CreateSoilReading(ctx context.Context, actorID string, reading domain.SoilReading) (domain.SoilReading, error) {
	tx, err := r.beginWrite(ctx, actorID)
	if err != nil {
		return domain.SoilReading{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	err = tx.QueryRow(ctx, `
		INSERT INTO crop_land.soil_readings (
			land_id, recorded_by, ph_level, moisture_pct, npk_notes, recorded_at
		) VALUES (
			$1::uuid, $2::uuid, $3, $4, $5, $6
		) RETURNING id::text, created_at`,
		reading.LandID,
		reading.RecordedBy,
		reading.PHLevel,
		reading.MoisturePct,
		reading.NPKNotes,
		reading.RecordedAt,
	).Scan(&reading.ID, &reading.CreatedAt)
	if err != nil {
		return domain.SoilReading{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.SoilReading{}, mapDBError(err)
	}
	return reading, nil
}

func (r *Repository) ListInputApplications(ctx context.Context, actorID, cropID string) ([]domain.InputApplication, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, `
		SELECT
			id::text,
			crop_id::text,
			recorded_by::text,
			input_type,
			product_name,
			quantity::float8,
			unit,
			to_char(applied_date, 'YYYY-MM-DD'),
			pre_harvest_interval_days,
			to_char(safe_harvest_date, 'YYYY-MM-DD'),
			notes,
			created_at
		FROM crop_land.input_applications
		WHERE crop_id = $1::uuid
		ORDER BY applied_date DESC, created_at DESC`, cropID)
	if err != nil {
		return nil, mapDBError(err)
	}
	apps := make([]domain.InputApplication, 0)
	for rows.Next() {
		var app domain.InputApplication
		if err := rows.Scan(
			&app.ID,
			&app.CropID,
			&app.RecordedBy,
			&app.InputType,
			&app.ProductName,
			&app.Quantity,
			&app.Unit,
			&app.AppliedDate,
			&app.PreHarvestIntervalDays,
			&app.SafeHarvestDate,
			&app.Notes,
			&app.CreatedAt,
		); err != nil {
			rows.Close()
			return nil, errors.New("could not decode input application")
		}
		apps = append(apps, app)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, mapDBError(err)
	}
	rows.Close()
	if err := tx.Commit(ctx); err != nil {
		return nil, errors.New("could not commit input application list read")
	}
	return apps, nil
}

func (r *Repository) CreateInputApplication(ctx context.Context, actorID string, app domain.InputApplication) (domain.InputApplication, error) {
	tx, err := r.beginWrite(ctx, actorID)
	if err != nil {
		return domain.InputApplication{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	err = tx.QueryRow(ctx, `
		INSERT INTO crop_land.input_applications (
			crop_id, recorded_by, input_type, product_name, quantity, unit,
			applied_date, pre_harvest_interval_days, safe_harvest_date, notes
		) VALUES (
			$1::uuid, $2::uuid, $3, $4, $5, $6,
			$7::date, $8, $9::date, $10
		) RETURNING id::text, created_at`,
		app.CropID,
		app.RecordedBy,
		app.InputType,
		app.ProductName,
		app.Quantity,
		app.Unit,
		app.AppliedDate,
		app.PreHarvestIntervalDays,
		app.SafeHarvestDate,
		app.Notes,
	).Scan(&app.ID, &app.CreatedAt)
	if err != nil {
		return domain.InputApplication{}, mapDBError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.InputApplication{}, mapDBError(err)
	}
	return app, nil
}

func (r *Repository) GetHarvestPassportBundle(ctx context.Context, actorID, harvestID string) (ports.HarvestPassportBundle, error) {
	tx, err := r.beginRead(ctx, actorID)
	if err != nil {
		return ports.HarvestPassportBundle{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var raw []byte
	if err := tx.QueryRow(ctx, `SELECT crop_land.get_harvest_passport_bundle($1::uuid)`, harvestID).Scan(&raw); err != nil {
		return ports.HarvestPassportBundle{}, mapDBError(err)
	}
	if len(raw) == 0 || string(raw) == "null" {
		return ports.HarvestPassportBundle{}, domain.ErrNotFound
	}
	var bundle ports.HarvestPassportBundle
	if err := json.Unmarshal(raw, &bundle); err != nil {
		return ports.HarvestPassportBundle{}, errors.New("could not decode harvest passport bundle")
	}
	if err := tx.Commit(ctx); err != nil {
		return ports.HarvestPassportBundle{}, errors.New("could not commit harvest passport read")
	}
	return bundle, nil
}

func mapDBError(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrNotFound
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "23505":
			switch {
			case strings.Contains(pgErr.ConstraintName, "parcel_ref"):
				return domain.ConflictErrorf("A plot with this parcel reference already exists in your account.")
			case strings.Contains(pgErr.ConstraintName, "batch_ref"):
				return domain.ConflictErrorf("This harvest batch reference is already recorded for this crop.")
			default:
				return domain.ConflictErrorf("A duplicate cropland record already exists.")
			}
		case "23503":
			return domain.ValidationErrorf("Referenced cropland or region record does not exist.")
		case "23514", "22023", "22P02":
			return domain.ValidationErrorf("One or more cropland fields failed validation constraints.")
		case "42501":
			return domain.ErrForbidden
		case "42P01", "42703", "42883":
			return fmt.Errorf("%w (sqlstate=%s: %s)", domain.ErrSchemaNotReady, pgErr.Code, pgErr.Message)
		}
	}
	return fmt.Errorf("cropland database operation failed")
}

var _ ports.Repository = (*Repository)(nil)
