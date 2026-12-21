package postgres

import (
	"context"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/domain"
)

type SellerRepository struct {
	pool *database.Pool
}

func NewSellerRepository(pool *database.Pool) *SellerRepository {
	return &SellerRepository{pool: pool}
}

func (r *SellerRepository) ListSellerTransactions(ctx context.Context, sellerID string) (result []domain.SellerTransaction, err error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, mapBuyerPaymentError(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, tx, sellerID); err != nil {
		return nil, mapBuyerPaymentError(err)
	}
	rows, err := tx.Query(ctx, `
		SELECT tx_rec.id::text,
		  tx_rec.harvest_order_id::text,
		  coalesce(buyer.display_name, ''),
		  coalesce(nullif(btrim(listing.product_name), ''), crop.crop_name, ''),
		  ord.quantity::float8,
		  tx_rec.amount::float8,
		  tx_rec.currency,
		  coalesce(tx_rec.payment_method, ''),
		  lower(coalesce(tx_rec.status, 'pending')),
		  escrow.status,
		  tx_rec.timestamp,
		  receipt.receipt_number
		FROM payment.transactions tx_rec
		LEFT JOIN payment.escrows escrow ON escrow.transaction_id = tx_rec.id
		LEFT JOIN market.harvest_orders ord ON ord.id = tx_rec.harvest_order_id
		LEFT JOIN market.market_listings listing ON listing.id = ord.listing_id
		LEFT JOIN crop_land.harvests harvest ON harvest.id = listing.harvest_id
		LEFT JOIN crop_land.crops crop ON crop.id = harvest.crop_id
		LEFT JOIN identity.profiles buyer ON buyer.id = tx_rec.payer_id
		LEFT JOIN LATERAL (
		  SELECT receipt_number
		  FROM payment.receipts
		  WHERE transaction_id = tx_rec.id
		  ORDER BY issued_at DESC, id DESC
		  LIMIT 1
		) receipt ON true
		WHERE tx_rec.payee_id = $1::uuid
		ORDER BY tx_rec.timestamp DESC, tx_rec.id DESC
		LIMIT 100`, sellerID)
	if err != nil {
		return nil, mapBuyerPaymentError(err)
	}
	defer rows.Close()
	result = make([]domain.SellerTransaction, 0)
	for rows.Next() {
		var item domain.SellerTransaction
		if err := rows.Scan(
			&item.ID, &item.OrderID, &item.BuyerName, &item.Product, &item.QuantityKg,
			&item.Amount, &item.Currency, &item.PaymentMethod, &item.Status,
			&item.EscrowStatus, &item.CreatedAt, &item.ReceiptNumber,
		); err != nil {
			return nil, mapBuyerPaymentError(err)
		}
		item.Reference = "TX-" + strings.ToUpper(item.ID[:min(8, len(item.ID))])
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

var _ ports.SellerRepository = (*SellerRepository)(nil)
