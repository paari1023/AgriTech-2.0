package domain

import "time"

type BuyerDelivery struct {
	ID               string          `json:"id"`
	OrderID          string          `json:"orderId"`
	Status           string          `json:"status"`
	OfferedFee       *float64        `json:"offeredFee,omitempty"`
	RequestedAt      time.Time       `json:"requestedAt"`
	EstimatedArrival *time.Time      `json:"estimatedArrival,omitempty"`
	Tracking         []BuyerTracking `json:"tracking"`
}

type BuyerTracking struct {
	StatusNote string    `json:"statusNote"`
	RecordedAt time.Time `json:"recordedAt"`
}

type RequestBuyerDelivery struct {
	OrderID       string     `json:"orderId,omitempty"`
	VehicleType   string     `json:"vehicleType"`
	PickupTime    *time.Time `json:"pickupTime,omitempty"`
	PickupAddress string     `json:"pickupAddress"`
	DropAddress   string     `json:"dropAddress"`
	OfferedFee    *float64   `json:"offeredFee,omitempty"`
	Notes         string     `json:"notes,omitempty"`
}
