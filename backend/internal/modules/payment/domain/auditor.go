package domain

import (
	"errors"
	"time"
)

var (
	ErrAuditorLedgerInvalidInput = errors.New("invalid transaction ledger query parameters")
	ErrAuditorLedgerUnavailable  = errors.New("auditor transaction ledger is unavailable")
)

type AuditorLedgerTransaction struct {
	ID               string    `json:"id"`
	PayerID          string    `json:"payerId"`
	PayerName        string    `json:"payerName,omitempty"`
	PayeeID          string    `json:"payeeId"`
	PayeeName        string    `json:"payeeName,omitempty"`
	Amount           float64   `json:"amount"`
	Currency         string    `json:"currency"`
	Status           string    `json:"status"`
	PaymentMethod    string    `json:"paymentMethod"`
	ReferenceType    string    `json:"referenceType"`
	ReferenceID      string    `json:"referenceId"`
	EscrowStatus     string    `json:"escrowStatus,omitempty"`
	SettlementStatus string    `json:"settlementStatus,omitempty"`
	RefundStatus     string    `json:"refundStatus,omitempty"`
	ReceiptNumber    string    `json:"receiptNumber,omitempty"`
	Timestamp        time.Time `json:"timestamp"`
}
