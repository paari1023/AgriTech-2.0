package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/domain"
)

type BuyerRepository struct {
	pool *database.Pool
}

func NewBuyerRepository(pool *database.Pool) *BuyerRepository {
	return &BuyerRepository{pool: pool}
}

func (r *BuyerRepository) ListBuyerTransactions(ctx context.Context, buyerID string) (result []domain.BuyerTransaction, err error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, mapBuyerPaymentError(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, tx, buyerID); err != nil {
		return nil, mapBuyerPaymentError(err)
	}
	rows, err := tx.Query(ctx, `
		SELECT transaction_record.id::text, transaction_record.amount::float8,
		  transaction_record.currency, coalesce(transaction_record.status, 'unknown'),
		  transaction_record.timestamp, receipt.receipt_number
		FROM payment.transactions transaction_record
		LEFT JOIN LATERAL (
		  SELECT receipt_number
		  FROM payment.receipts
		  WHERE transaction_id = transaction_record.id
		  ORDER BY issued_at DESC, id DESC
		  LIMIT 1
		) receipt ON true
		WHERE transaction_record.payer_id = $1::uuid
		   OR transaction_record.payee_id = $1::uuid
		ORDER BY transaction_record.timestamp DESC, transaction_record.id DESC
		LIMIT 100`, buyerID)
	if err != nil {
		return nil, mapBuyerPaymentError(err)
	}
	defer rows.Close()
	result = make([]domain.BuyerTransaction, 0)
	for rows.Next() {
		var item domain.BuyerTransaction
		if err := rows.Scan(
			&item.ID, &item.Amount, &item.Currency, &item.Status,
			&item.CreatedAt, &item.ReceiptNumber,
		); err != nil {
			return nil, mapBuyerPaymentError(err)
		}
		result = append(result, item)
	}
	if err := rows.Err(); err != nil {
		return nil, mapBuyerPaymentError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, mapBuyerPaymentError(err)
	}
	return result, nil
}

func mapBuyerPaymentError(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return errors.New("transaction not found")
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "42501" {
		return errors.New("transaction access is unavailable")
	}
	return errors.New("Buyer transaction query failed")
}

var _ ports.BuyerRepository = (*BuyerRepository)(nil)
