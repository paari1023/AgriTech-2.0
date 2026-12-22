package domain

import (
	"errors"
	"strings"
	"time"
)

var (
	ErrConflict = errors.New("logistics request conflicts with current state")
)

type SellerDelivery struct {
	ID               string          `json:"id"`
	OrderID          string          `json:"orderId"`
	Status           string          `json:"status"`
	VehicleType      string          `json:"vehicleType,omitempty"`
	PickupAddress    string          `json:"pickupAddress,omitempty"`
	DropAddress      string          `json:"dropAddress,omitempty"`
	Notes            string          `json:"notes,omitempty"`
	CargoQty         float64         `json:"cargoQuantityKg"`
	RequestedAt      time.Time       `json:"requestedAt"`
	PickupTime       *time.Time      `json:"pickupTime,omitempty"`
	ArrivalTime      *time.Time      `json:"arrivalTime,omitempty"`
	EstimatedArrival *time.Time      `json:"estimatedArrival,omitempty"`
	Tracking         []BuyerTracking `json:"tracking"`
}

type RequestSellerDelivery struct {
	VehicleType   string
	PickupTime    *time.Time
	PickupAddress string
	DropAddress   string
	Notes         string
}

func NormalizeRequestSellerDelivery(input RequestSellerDelivery) (RequestSellerDelivery, error) {
	input.VehicleType = strings.TrimSpace(input.VehicleType)
	input.PickupAddress = strings.TrimSpace(input.PickupAddress)
	input.DropAddress = strings.TrimSpace(input.DropAddress)
	input.Notes = strings.TrimSpace(input.Notes)

	if len([]rune(input.VehicleType)) < 2 || len([]rune(input.VehicleType)) > 80 {
		return RequestSellerDelivery{}, ErrInvalidInput
	}
	if len([]rune(input.PickupAddress)) > 500 || len([]rune(input.DropAddress)) > 500 || len([]rune(input.Notes)) > 1000 {
		return RequestSellerDelivery{}, ErrInvalidInput
	}
	return input, nil
}

func ValidateDeliveryStatus(nextStatus string) (string, error) {
	status := strings.ToLower(strings.TrimSpace(nextStatus))
	switch status {
	case "assigned", "in_transit", "delivered":
		return status, nil
	default:
		return "", ErrInvalidInput
	}
}

func CanAdvanceDeliveryStatus(current, next string) bool {
	current = strings.ToLower(strings.TrimSpace(current))
	next = strings.ToLower(strings.TrimSpace(next))
	switch next {
	case "assigned":
		return current == "requested"
	case "in_transit":
		return current == "requested" || current == "assigned"
	case "delivered":
		return current == "in_transit"
	default:
		return false
	}
}
