package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
)

type BuyerRepository struct {
	pool *database.Pool
}

func NewBuyerRepository(pool *database.Pool) *BuyerRepository {
	return &BuyerRepository{pool: pool}
}

func (r *BuyerRepository) ListDemandThresholds(ctx context.Context, buyerID string) (result []domain.BuyerDemandThreshold, err error) {
	err = r.withPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT DISTINCT ON (lower(crop_type), lower(coalesce(region, '')))
			  crop_type, coalesce(region, ''), coalesce(threshold_qty, 0)::float8, coalesce(effective_from, now())
			FROM governance.demand_thresholds
			WHERE effective_from IS NOT NULL AND effective_from <= statement_timestamp()
			ORDER BY lower(crop_type), lower(coalesce(region, '')), effective_from DESC`)
		if err != nil {
			return mapBuyerGovernanceError(err)
		}
		defer rows.Close()
		result = make([]domain.BuyerDemandThreshold, 0)
		for rows.Next() {
			var item domain.BuyerDemandThreshold
			if err := rows.Scan(&item.Crop, &item.Region, &item.QuantityKg, &item.EffectiveAt); err != nil {
				return mapBuyerGovernanceError(err)
			}
			result = append(result, item)
		}
		return mapBuyerGovernanceError(rows.Err())
	})
	return result, err
}

func (r *BuyerRepository) ListBuyerDisputes(ctx context.Context, buyerID string) (result []domain.BuyerDispute, err error) {
	err = r.withPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT id::text, coalesce(subject_ref, ''), coalesce(dispute_type, ''),
			  coalesce(description, ''), lower(coalesce(resolution_status, 'open')), coalesce(raised_date, now())
			FROM governance.disputes
			WHERE raised_by = $1::uuid
			ORDER BY raised_date DESC NULLS LAST, id DESC
			LIMIT 100`, buyerID)
		if err != nil {
			return mapBuyerGovernanceError(err)
		}
		defer rows.Close()
		result = make([]domain.BuyerDispute, 0)
		for rows.Next() {
			var item domain.BuyerDispute
			if err := rows.Scan(
				&item.ID, &item.SubjectRef, &item.DisputeType,
				&item.Description, &item.Status, &item.RaisedAt,
			); err != nil {
				return mapBuyerGovernanceError(err)
			}
			result = append(result, item)
		}
		return mapBuyerGovernanceError(rows.Err())
	})
	return result, err
}

func (r *BuyerRepository) CreateBuyerDispute(
	ctx context.Context,
	buyerID string,
	input domain.CreateBuyerDispute,
) (result domain.BuyerDispute, err error) {
	err = r.withPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		var ownsOrder bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS (
			  SELECT 1 FROM market.harvest_orders
			  WHERE id = $1::uuid AND buyer_id = $2::uuid
			)`, input.OrderID, buyerID).Scan(&ownsOrder); err != nil {
			return mapBuyerGovernanceError(err)
		}
		if !ownsOrder {
			return domain.ErrBuyerConflict
		}
		return tx.QueryRow(ctx, `
			INSERT INTO governance.disputes
			  (raised_by, subject_ref, dispute_type, description)
			VALUES ($1::uuid, $2, $3, $4)
			RETURNING id::text, subject_ref, dispute_type, description,
			  resolution_status, raised_date`,
			buyerID, "order:"+input.OrderID, input.DisputeType, input.Description,
		).Scan(
			&result.ID, &result.SubjectRef, &result.DisputeType,
			&result.Description, &result.Status, &result.RaisedAt,
		)
	})
	return result, err
}

func (r *BuyerRepository) withPrincipal(
	ctx context.Context,
	userID string,
	operation func(pgx.Tx) error,
) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return mapBuyerGovernanceError(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, tx, userID); err != nil {
		return mapBuyerGovernanceError(err)
	}
	if err := operation(tx); err != nil {
		return err
	}
	return mapBuyerGovernanceError(tx.Commit(ctx))
}

func mapBuyerGovernanceError(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrBuyerConflict
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "22P02", "22023":
			return domain.ErrBuyerInvalidInput
		case "23505", "40001", "40P01":
			return domain.ErrBuyerConflict
		}
	}
	return domain.ErrBuyerUnavailable
}

var _ ports.BuyerRepository = (*BuyerRepository)(nil)
