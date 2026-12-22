package domain

import "time"

type BuyerDelivery struct {
	ID               string          `json:"id"`
	OrderID          string          `json:"orderId"`
	Status           string          `json:"status"`
	RequestedAt      time.Time       `json:"requestedAt"`
	EstimatedArrival *time.Time      `json:"estimatedArrival,omitempty"`
	Tracking         []BuyerTracking `json:"tracking"`
}

type BuyerTracking struct {
	StatusNote string    `json:"statusNote"`
	RecordedAt time.Time `json:"recordedAt"`
}
