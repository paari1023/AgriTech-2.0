package domain

import "time"

type SellerTransaction struct {
	ID            string     `json:"id"`
	Reference     string     `json:"reference"`
	OrderID       *string    `json:"orderId,omitempty"`
	BuyerName     string     `json:"buyerName,omitempty"`
	Product       string     `json:"product,omitempty"`
	QuantityKg    *float64   `json:"quantityKg,omitempty"`
	Amount        float64    `json:"amount"`
	Currency      string     `json:"currency"`
	PaymentMethod string     `json:"paymentMethod,omitempty"`
	Status        string     `json:"status"`
	EscrowStatus  *string    `json:"escrowStatus,omitempty"`
	CreatedAt     *time.Time `json:"createdAt,omitempty"`
	ReceiptNumber *string    `json:"receiptNumber,omitempty"`
}
