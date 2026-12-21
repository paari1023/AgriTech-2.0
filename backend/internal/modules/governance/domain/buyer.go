package domain

import (
	"errors"
	"strings"
	"time"
)

var (
	ErrBuyerInvalidInput = errors.New("invalid Buyer governance input")
	ErrBuyerConflict     = errors.New("Buyer governance request conflicts")
	ErrBuyerUnavailable  = errors.New("Buyer governance service unavailable")
)

type BuyerDemandThreshold struct {
	Crop        string    `json:"crop"`
	Region      string    `json:"region,omitempty"`
	QuantityKg  float64   `json:"quantityKg"`
	EffectiveAt time.Time `json:"effectiveFrom"`
}

type BuyerDispute struct {
	ID          string    `json:"id"`
	SubjectRef  string    `json:"subjectRef"`
	DisputeType string    `json:"disputeType"`
	Description string    `json:"description"`
	Status      string    `json:"status"`
	RaisedAt    time.Time `json:"raisedAt"`
}

type CreateBuyerDispute struct {
	OrderID     string
	DisputeType string
	Description string
}

func ValidateBuyerDispute(input CreateBuyerDispute) error {
	input.OrderID = strings.TrimSpace(input.OrderID)
	input.DisputeType = strings.TrimSpace(input.DisputeType)
	input.Description = strings.TrimSpace(input.Description)
	switch input.DisputeType {
	case "quality", "quantity", "delivery", "payment", "other":
	default:
		return ErrBuyerInvalidInput
	}
	if input.OrderID == "" || len(input.Description) < 10 || len(input.Description) > 2000 {
		return ErrBuyerInvalidInput
	}
	return nil
}
