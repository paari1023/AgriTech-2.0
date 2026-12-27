package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type ConsumerAffairsRepository struct {
	pool *database.Pool
}

func NewConsumerAffairsRepository(pool *database.Pool) *ConsumerAffairsRepository {
	return &ConsumerAffairsRepository{pool: pool}
}

var allowedPriceRecordSortColumns = map[string]string{
	"effective_from": "effective_from",
	"crop_type":      "crop_type",
	"region":         "region",
	"fair_price":     "fair_price",
}

func escapeMarketLike(raw string) string {
	escaped := strings.ReplaceAll(raw, `\`, `\\`)
	escaped = strings.ReplaceAll(escaped, `%`, `\%`)
	escaped = strings.ReplaceAll(escaped, `_`, `\_`)
	return escaped
}

func (r *ConsumerAffairsRepository) withOfficerTx(
	ctx context.Context,
	officerID string,
	readOnly bool,
	fn func(pgx.Tx) error,
) error {
	opts := pgx.TxOptions{}
	if readOnly {
		opts.AccessMode = pgx.ReadOnly
	}
	tx, err := r.pool.BeginTx(ctx, opts)
	if err != nil {
		return mapConsumerAffairsMarketError(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, tx, officerID); err != nil {
		return mapConsumerAffairsMarketError(err)
	}
	if err := fn(tx); err != nil {
		return err
	}
	return mapConsumerAffairsMarketError(tx.Commit(ctx))
}

func isMarketPending015ReadError(err error) bool {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		return false
	}
	if pgErr.Code == "42883" || pgErr.Code == "42P01" {
		return true
	}
	return pgErr.Code == "42501" && strings.Contains(strings.ToLower(pgErr.Message), "permission denied for ")
}

func (r *ConsumerAffairsRepository) ListPriceRecords(
	ctx context.Context,
	officerID string,
	filter ports.PriceRecordFilter,
) ([]domain.RegulatedPriceRecord, int, error) {
	sortCol, ok := allowedPriceRecordSortColumns[filter.SortColumn]
	if !ok {
		sortCol = "effective_from"
	}
	sortDir := "ASC"
	if filter.SortDesc {
		sortDir = "DESC"
	}

	items := make([]domain.RegulatedPriceRecord, 0)
	total := 0
	pending015 := false
	err := r.withOfficerTx(ctx, officerID, true, func(tx pgx.Tx) error {
		searchPattern := ""
		if filter.Search != "" {
			searchPattern = "%" + escapeMarketLike(filter.Search) + "%"
		}
		var overriddenArg *bool
		if filter.OverriddenOnly != nil {
			overriddenArg = filter.OverriddenOnly
		}

		query := fmt.Sprintf(`
			SELECT id::text,
			       crop_type,
			       coalesce(region, ''),
			       coalesce(fair_price, 0)::float8,
			       coalesce(effective_from, now()),
			       coalesce(is_overridden, false),
			       override_price::float8,
			       coalesce(override_reason, ''),
			       coalesce(overridden_by::text, ''),
			       count(*) OVER ()
			FROM market.price_records
			WHERE ($1::text = '' OR crop_type ILIKE $1 ESCAPE '\' OR coalesce(region, '') ILIKE $1 ESCAPE '\')
			  AND ($2::text = '' OR lower(coalesce(region, '')) = lower($2))
			  AND ($3::boolean IS NULL OR coalesce(is_overridden, false) = $3)
			ORDER BY %s %s NULLS LAST, id DESC
			LIMIT $4 OFFSET $5`, sortCol, sortDir)

		rows, err := tx.Query(ctx, query, searchPattern, filter.Region, overriddenArg, filter.Limit, filter.Offset)
		if err != nil {
			if isMarketPending015ReadError(err) {
				pending015 = true
				return err
			}
			return mapConsumerAffairsMarketError(err)
		}
		defer rows.Close()

		for rows.Next() {
			var item domain.RegulatedPriceRecord
			var rowTotal int64
			if err := rows.Scan(
				&item.ID,
				&item.CropType,
				&item.Region,
				&item.FairPrice,
				&item.EffectiveFrom,
				&item.IsOverridden,
				&item.OverridePrice,
				&item.OverrideReason,
				&item.OverriddenBy,
				&rowTotal,
			); err != nil {
				return mapConsumerAffairsMarketError(err)
			}
			total = int(rowTotal)
			items = append(items, item)
		}
		return mapConsumerAffairsMarketError(rows.Err())
	})
	if pending015 {
		return []domain.RegulatedPriceRecord{}, 0, nil
	}
	return items, total, err
}

func (r *ConsumerAffairsRepository) CreatePriceRecord(
	ctx context.Context,
	officerID string,
	input domain.CreatePriceRecordInput,
) (domain.RegulatedPriceRecord, error) {
	var created domain.RegulatedPriceRecord
	err := r.withOfficerTx(ctx, officerID, false, func(tx pgx.Tx) error {
		effective := time.Now().UTC()
		if input.EffectiveFrom != nil {
			effective = input.EffectiveFrom.UTC()
		}
		var overriddenBy *string
		if input.IsOverridden {
			overriddenBy = &officerID
		}
		err := tx.QueryRow(ctx, `
			INSERT INTO market.price_records
			  (crop_type, region, fair_price, effective_from, is_overridden, override_price, override_reason, overridden_by)
			VALUES ($1, NULLIF($2, ''), $3::numeric, $4, $5, $6::numeric, NULLIF($7, ''), $8::uuid)
			RETURNING id::text, crop_type, coalesce(region, ''), coalesce(fair_price, 0)::float8,
			          coalesce(effective_from, now()), coalesce(is_overridden, false),
			          override_price::float8, coalesce(override_reason, ''), coalesce(overridden_by::text, '')`,
			input.CropType,
			input.Region,
			input.FairPrice,
			effective,
			input.IsOverridden,
			input.OverridePrice,
			input.OverrideReason,
			overriddenBy,
		).Scan(
			&created.ID,
			&created.CropType,
			&created.Region,
			&created.FairPrice,
			&created.EffectiveFrom,
			&created.IsOverridden,
			&created.OverridePrice,
			&created.OverrideReason,
			&created.OverriddenBy,
		)
		return mapConsumerAffairsMarketError(err)
	})
	return created, err
}

func (r *ConsumerAffairsRepository) UpdatePriceRecord(
	ctx context.Context,
	officerID string,
	input domain.UpdatePriceRecordInput,
) (domain.RegulatedPriceRecord, error) {
	var updated domain.RegulatedPriceRecord
	err := r.withOfficerTx(ctx, officerID, false, func(tx pgx.Tx) error {
		var overriddenBy *string
		if input.IsOverridden {
			overriddenBy = &officerID
		}
		err := tx.QueryRow(ctx, `
			UPDATE market.price_records
			SET fair_price = $2::numeric,
			    is_overridden = $3,
			    override_price = $4::numeric,
			    override_reason = NULLIF($5, ''),
			    overridden_by = $6::uuid
			WHERE id = $1::uuid
			RETURNING id::text, crop_type, coalesce(region, ''), coalesce(fair_price, 0)::float8,
			          coalesce(effective_from, now()), coalesce(is_overridden, false),
			          override_price::float8, coalesce(override_reason, ''), coalesce(overridden_by::text, '')`,
			input.ID,
			input.FairPrice,
			input.IsOverridden,
			input.OverridePrice,
			input.OverrideReason,
			overriddenBy,
		).Scan(
			&updated.ID,
			&updated.CropType,
			&updated.Region,
			&updated.FairPrice,
			&updated.EffectiveFrom,
			&updated.IsOverridden,
			&updated.OverridePrice,
			&updated.OverrideReason,
			&updated.OverriddenBy,
		)
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrPriceRecordNotFound
		}
		return mapConsumerAffairsMarketError(err)
	})
	return updated, err
}

func (r *ConsumerAffairsRepository) CountPriceRecordsSummary(
	ctx context.Context,
	officerID string,
) (sharedports.MarketPriceSummary, error) {
	var summary sharedports.MarketPriceSummary
	pending015 := false
	err := r.withOfficerTx(ctx, officerID, true, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			SELECT count(*),
			       count(*) FILTER (WHERE coalesce(is_overridden, false))
			FROM market.price_records`,
		).Scan(&summary.TotalPriceRecords, &summary.ActivePriceOverrides)
		if isMarketPending015ReadError(err) {
			pending015 = true
			return err
		}
		return mapConsumerAffairsMarketError(err)
	})
	if pending015 {
		return sharedports.MarketPriceSummary{}, nil
	}
	return summary, err
}

func mapConsumerAffairsMarketError(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, domain.ErrPriceRecordNotFound) ||
		errors.Is(err, domain.ErrPriceRecordInvalidInput) ||
		errors.Is(err, domain.ErrPriceRecordForbidden) {
		return err
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "22P02", "22023", "23514":
			return domain.ErrPriceRecordInvalidInput
		case "42501", "42P01", "42883":
			return domain.ErrPriceRecordUnavailable
		}
	}
	return domain.ErrPriceRecordUnavailable
}

var _ ports.ConsumerAffairsMarketRepository = (*ConsumerAffairsRepository)(nil)
