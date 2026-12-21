package domain

import "time"

type BuyerTransaction struct {
	ID            string     `json:"id"`
	Amount        float64    `json:"amount"`
	Currency      string     `json:"currency"`
	Status        string     `json:"status"`
	CreatedAt     *time.Time `json:"createdAt,omitempty"`
	ReceiptNumber *string    `json:"receiptNumber,omitempty"`
}
