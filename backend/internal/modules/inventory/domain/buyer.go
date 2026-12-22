package domain

import (
	"errors"
	"math"
	"strings"
	"time"
)

var (
	ErrInvalidBuyerInput = errors.New("invalid Buyer inventory input")
	ErrBuyerNotFound     = errors.New("Buyer inventory record not found")
	ErrBuyerConflict     = errors.New("Buyer inventory request conflicts")
	ErrBuyerUnavailable  = errors.New("Buyer inventory service unavailable")
)

type Facility struct {
	ID                  string   `json:"id"`
	Name                string   `json:"name"`
	Region              string   `json:"region"`
	Address             string   `json:"address,omitempty"`
	AvailableCapacityKg float64  `json:"availableCapacityKg"`
	RatePerKgDay        *float64 `json:"ratePerKgDay,omitempty"`
	Conditions          string   `json:"conditions,omitempty"`
}

type Booking struct {
	ID                string     `json:"id"`
	WarehouseID       string     `json:"warehouseId"`
	WarehouseName     string     `json:"warehouseName"`
	BayID             *string    `json:"bayId,omitempty"`
	QuantityKg        float64    `json:"quantityKg"`
	AllocatedQuantity float64    `json:"allocatedQuantityKg"`
	FromDate          *time.Time `json:"fromDate,omitempty"`
	ToDate            *time.Time `json:"toDate,omitempty"`
	Status            string     `json:"status"`
}

type Movement struct {
	ID         string    `json:"id"`
	BookingID  string    `json:"bookingId"`
	Type       string    `json:"type"`
	QuantityKg float64   `json:"quantityKg"`
	RecordedAt time.Time `json:"recordedAt"`
}

type CreateBooking struct {
	WarehouseID string
	QuantityKg  float64
	FromDate    time.Time
	ToDate      time.Time
}

func ValidateCreateBooking(input CreateBooking) error {
	if strings.TrimSpace(input.WarehouseID) == "" ||
		math.IsNaN(input.QuantityKg) || math.IsInf(input.QuantityKg, 0) ||
		input.QuantityKg <= 0 || input.QuantityKg > 1_000_000_000 ||
		input.ToDate.Before(input.FromDate) ||
		input.FromDate.Before(time.Now().UTC().Truncate(24*time.Hour)) ||
		input.ToDate.Sub(input.FromDate) > 365*24*time.Hour {
		return ErrInvalidBuyerInput
	}
	return nil
}
