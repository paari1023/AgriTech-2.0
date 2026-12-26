package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type AuditorRepository struct {
	pool *database.Pool
}

func NewAuditorRepository(pool *database.Pool) *AuditorRepository {
	return &AuditorRepository{pool: pool}
}

var allowedAuditorTransactionSort = map[string]string{
	"timestamp": "t.timestamp",
	"amount":    "t.amount",
	"status":    "t.status",
}

func escapePaymentLike(raw string) string {
	escaped := strings.ReplaceAll(raw, `\`, `\\`)
	escaped = strings.ReplaceAll(escaped, `%`, `\%`)
	escaped = strings.ReplaceAll(escaped, `_`, `\_`)
	return escaped
}

func (r *AuditorRepository) withReadOnlyAuditorTx(
	ctx context.Context,
	auditorID string,
	fn func(pgx.Tx) error,
) error {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return mapAuditorPaymentError(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, tx, auditorID); err != nil {
		return mapAuditorPaymentError(err)
	}
	if err := fn(tx); err != nil {
		return err
	}
	return mapAuditorPaymentError(tx.Commit(ctx))
}

func isPaymentPending015ReadError(err error) bool {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		return false
	}
	if pgErr.Code == "42883" || pgErr.Code == "42P01" {
		return true
	}
	return pgErr.Code == "42501" && strings.Contains(strings.ToLower(pgErr.Message), "permission denied for ")
}

func (r *AuditorRepository) ListLedgerTransactions(
	ctx context.Context,
	auditorID string,
	filter ports.AuditorTransactionFilter,
) ([]domain.AuditorLedgerTransaction, int, error) {
	sortCol, ok := allowedAuditorTransactionSort[filter.SortColumn]
	if !ok {
		sortCol = "t.timestamp"
	}
	sortDir := "ASC"
	if filter.SortDesc {
		sortDir = "DESC"
	}
	searchPattern := ""
	if filter.Search != "" {
		searchPattern = "%" + escapePaymentLike(filter.Search) + "%"
	}

	var items []domain.AuditorLedgerTransaction
	total := 0
	err := r.withReadOnlyAuditorTx(ctx, auditorID, func(tx pgx.Tx) error {
		query := fmt.Sprintf(`
			SELECT t.id::text,
			       t.payer_id::text,
			       t.payee_id::text,
			       t.amount::float8,
			       t.currency,
			       lower(coalesce(t.status, 'pending')),
			       coalesce(t.payment_method, 'unspecified'),
			       CASE
			         WHEN t.harvest_order_id IS NOT NULL THEN 'harvest_order'
			         WHEN t.input_order_id IS NOT NULL THEN 'input_order'
			         WHEN t.delivery_id IS NOT NULL THEN 'delivery'
			         WHEN t.booking_id IS NOT NULL THEN 'storage_booking'
			         WHEN t.agreement_id IS NOT NULL THEN 'land_agreement'
			         ELSE 'transaction'
			       END AS ref_type,
			       coalesce(
			         t.harvest_order_id::text,
			         t.input_order_id::text,
			         t.delivery_id::text,
			         t.booking_id::text,
			         t.agreement_id::text,
			         ''
			       ) AS ref_id,
			       coalesce(e.status, ''),
			       coalesce(st.status, ''),
			       coalesce(rf.status, ''),
			       coalesce(rc.receipt_number, ''),
			       coalesce(t.timestamp, now()),
			       count(*) OVER ()
			FROM payment.transactions t
			LEFT JOIN payment.escrows e ON e.transaction_id = t.id
			LEFT JOIN LATERAL (
			  SELECT status FROM payment.settlements
			  WHERE transaction_id = t.id
			  ORDER BY settled_at DESC NULLS LAST, id DESC
			  LIMIT 1
			) st ON true
			LEFT JOIN LATERAL (
			  SELECT status FROM payment.refunds
			  WHERE transaction_id = t.id
			  ORDER BY requested_at DESC NULLS LAST, id DESC
			  LIMIT 1
			) rf ON true
			LEFT JOIN LATERAL (
			  SELECT receipt_number FROM payment.receipts
			  WHERE transaction_id = t.id
			  ORDER BY issued_at DESC NULLS LAST, id DESC
			  LIMIT 1
			) rc ON true
			WHERE ($1::text = '' OR lower(coalesce(t.status, '')) = $1)
			  AND ($2::text = '' OR lower(coalesce(t.payment_method, '')) = $2)
			  AND (
			    $3::text = ''
			    OR t.id::text ILIKE $3 ESCAPE '\'
			    OR coalesce(rc.receipt_number, '') ILIKE $3 ESCAPE '\'
			    OR coalesce(t.payment_method, '') ILIKE $3 ESCAPE '\'
			  )
			ORDER BY %s %s NULLS LAST, t.id DESC
			LIMIT $4 OFFSET $5`, sortCol, sortDir)

		rows, err := tx.Query(ctx, query, filter.Status, filter.PaymentMethod, searchPattern, filter.Limit, filter.Offset)
		if err != nil {
			if isPaymentPending015ReadError(err) {
				return err
			}
			return mapAuditorPaymentError(err)
		}
		defer rows.Close()

		items = make([]domain.AuditorLedgerTransaction, 0)
		for rows.Next() {
			var item domain.AuditorLedgerTransaction
			var rowTotal int64
			if err := rows.Scan(
				&item.ID,
				&item.PayerID,
				&item.PayeeID,
				&item.Amount,
				&item.Currency,
				&item.Status,
				&item.PaymentMethod,
				&item.ReferenceType,
				&item.ReferenceID,
				&item.EscrowStatus,
				&item.SettlementStatus,
				&item.RefundStatus,
				&item.ReceiptNumber,
				&item.Timestamp,
				&rowTotal,
			); err != nil {
				return mapAuditorPaymentError(err)
			}
			total = int(rowTotal)
			items = append(items, item)
		}
		return mapAuditorPaymentError(rows.Err())
	})
	if isPaymentPending015ReadError(err) {
		return []domain.AuditorLedgerTransaction{}, 0, nil
	}
	return items, total, err
}

func (r *AuditorRepository) GetLedgerSummary(
	ctx context.Context,
	auditorID string,
) (sharedports.PaymentLedgerSummary, error) {
	var summary sharedports.PaymentLedgerSummary
	err := r.withReadOnlyAuditorTx(ctx, auditorID, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			SELECT
			  (SELECT count(*) FROM payment.transactions),
			  coalesce((
			    SELECT sum(amount)::float8
			    FROM payment.transactions
			    WHERE lower(coalesce(status, '')) IN ('completed', 'settled', 'paid')
			  ), 0),
			  (SELECT count(*) FROM payment.escrows WHERE lower(coalesce(status, '')) IN ('held', 'pending')),
			  (SELECT count(*) FROM payment.refunds WHERE lower(coalesce(status, '')) = 'pending')`,
		).Scan(
			&summary.TotalTransactions,
			&summary.SettledVolumeLKR,
			&summary.HeldEscrowCount,
			&summary.PendingRefundCount,
		)
		if isPaymentPending015ReadError(err) {
			return err
		}
		return mapAuditorPaymentError(err)
	})
	if isPaymentPending015ReadError(err) {
		return sharedports.PaymentLedgerSummary{}, nil
	}
	return summary, err
}

func mapAuditorPaymentError(err error) error {
	if err == nil {
		return nil
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "22P02", "22023":
			return domain.ErrAuditorLedgerInvalidInput
		case "42501", "42P01", "42883":
			return domain.ErrAuditorLedgerUnavailable
		}
	}
	return domain.ErrAuditorLedgerUnavailable
}

var _ ports.AuditorLedgerRepository = (*AuditorRepository)(nil)
