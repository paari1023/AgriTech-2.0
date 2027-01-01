package domain

import (
	"errors"
	"math"
	"strings"
	"time"
)

var (
	ErrInvalidInput = errors.New("invalid Buyer market input")
	ErrNotFound     = errors.New("Buyer market record not found")
	ErrConflict     = errors.New("Buyer market request conflicts with current state")
	ErrUnavailable  = errors.New("Buyer market service unavailable")
)

type ListingFilter struct {
	Query           string
	Category        string
	Location        string
	Availability    string
	MinPrice        *float64
	MaxPrice        *float64
	Sort            string
	Page            int
	PageSize        int
	ExcludeSellerID string
}

type SellerReview struct {
	ID           string    `json:"id"`
	Product      string    `json:"product"`
	ReviewerName string    `json:"reviewerName"`
	Rating       int       `json:"rating"`
	Comment      string    `json:"comment,omitempty"`
	CreatedAt    time.Time `json:"createdAt"`
}

type Listing struct {
	ID                string         `json:"id"`
	Product           string         `json:"product"`
	Category          string         `json:"category,omitempty"`
	Variety           string         `json:"variety,omitempty"`
	Quality           string         `json:"quality,omitempty"`
	Description       string         `json:"description,omitempty"`
	SellerID          string         `json:"sellerId"`
	SellerName        string         `json:"sellerName"`
	SellerRating      *float64       `json:"sellerRating,omitempty"`
	SellerReviewCount int64          `json:"sellerReviewCount"`
	Region            string         `json:"region,omitempty"`
	Quantity          float64        `json:"quantityKg"`
	Available         float64        `json:"availableQuantityKg"`
	MinimumOrder      *float64       `json:"minimumOrderKg,omitempty"`
	PricePerKg        float64        `json:"pricePerKg"`
	SaleType          string         `json:"saleType"`
	Status            string         `json:"status"`
	HarvestDate       *string        `json:"harvestDate,omitempty"`
	ImageURL          string         `json:"imageUrl,omitempty"`
	ListedAt          time.Time      `json:"listedAt"`
	ExpiresAt         *time.Time     `json:"expiresAt,omitempty"`
	Reviews           []SellerReview `json:"reviews,omitempty"`
}

type ListingPage struct {
	Items      []Listing `json:"items"`
	Page       int       `json:"page"`
	PageSize   int       `json:"pageSize"`
	TotalItems int64     `json:"totalItems"`
}

type BuyerPriceRecord struct {
	Crop        string    `json:"crop"`
	Region      string    `json:"region,omitempty"`
	PricePerKg  float64   `json:"pricePerKg"`
	EffectiveAt time.Time `json:"effectiveAt"`
}

type Bid struct {
	ID        string    `json:"id"`
	ListingID string    `json:"listingId"`
	Product   string    `json:"product"`
	Reference string    `json:"reference"`
	Quantity  float64   `json:"quantityKg"`
	Price     float64   `json:"pricePerKg"`
	Total     float64   `json:"total"`
	Status    string    `json:"status"`
	CreatedAt time.Time `json:"createdAt"`
}

type OrderReview struct {
	ID        string    `json:"id"`
	Rating    int       `json:"rating"`
	Comment   string    `json:"comment,omitempty"`
	CreatedAt time.Time `json:"createdAt"`
}

type Order struct {
	ID                  string       `json:"id"`
	ListingID           string       `json:"listingId"`
	BidID               *string      `json:"bidId,omitempty"`
	Reference           string       `json:"reference"`
	Product             string       `json:"product"`
	SellerName          string       `json:"sellerName"`
	Quantity            float64      `json:"quantityKg"`
	Price               float64      `json:"pricePerKg"`
	Total               float64      `json:"total"`
	Status              string       `json:"status"`
	DeliveryAddress     string       `json:"deliveryAddress,omitempty"`
	DeliveryNearestTown string       `json:"deliveryNearestTown,omitempty"`
	DeliveryLat         *float64     `json:"deliveryLat,omitempty"`
	DeliveryLng         *float64     `json:"deliveryLng,omitempty"`
	PickupNearestTown   string       `json:"pickupNearestTown,omitempty"`
	PickupAddress       string       `json:"pickupAddress,omitempty"`
	PickupLat           *float64     `json:"pickupLat,omitempty"`
	PickupLng           *float64     `json:"pickupLng,omitempty"`
	Notes               string       `json:"notes,omitempty"`
	CreatedAt           time.Time    `json:"createdAt"`
	HoldExpiresAt       *time.Time   `json:"holdExpiresAt,omitempty"`
	PaymentAvailable    bool         `json:"paymentAvailable"`
	Review              *OrderReview `json:"review,omitempty"`
}

type CreateBid struct {
	ListingID string
	Quantity  float64
	Price     float64
}

type UpdateBid struct {
	Quantity float64
	Price    float64
}

type CreateOrder struct {
	ListingID           string
	BidID               string
	Quantity            float64
	DeliveryAddress     string
	DeliveryNearestTown string
	DeliveryLat         *float64
	DeliveryLng         *float64
	Notes               string
}

func NormalizeFilter(filter ListingFilter) (ListingFilter, error) {
	filter.Query = strings.TrimSpace(filter.Query)
	filter.Category = strings.TrimSpace(filter.Category)
	filter.Location = strings.TrimSpace(filter.Location)
	filter.Availability = strings.ToLower(strings.TrimSpace(filter.Availability))
	filter.ExcludeSellerID = strings.TrimSpace(filter.ExcludeSellerID)
	if len(filter.Query) > 200 || len(filter.Category) > 80 || len(filter.Location) > 100 {
		return ListingFilter{}, ErrInvalidInput
	}
	switch filter.Availability {
	case "", "available":
		filter.Availability = "available"
	case "all", "low_stock":
	default:
		return ListingFilter{}, ErrInvalidInput
	}
	if filter.Page == 0 {
		filter.Page = 1
	}
	if filter.PageSize == 0 {
		filter.PageSize = 20
	}
	if filter.Page < 1 || filter.Page > 1_000_000 || filter.PageSize < 1 || filter.PageSize > 50 {
		return ListingFilter{}, ErrInvalidInput
	}
	if filter.MinPrice != nil && (math.IsNaN(*filter.MinPrice) || math.IsInf(*filter.MinPrice, 0) || *filter.MinPrice < 0 || *filter.MinPrice > 1_000_000_000) {
		return ListingFilter{}, ErrInvalidInput
	}
	if filter.MaxPrice != nil && (math.IsNaN(*filter.MaxPrice) || math.IsInf(*filter.MaxPrice, 0) || *filter.MaxPrice < 0 || *filter.MaxPrice > 1_000_000_000) {
		return ListingFilter{}, ErrInvalidInput
	}
	if filter.MinPrice != nil && filter.MaxPrice != nil && *filter.MinPrice > *filter.MaxPrice {
		return ListingFilter{}, ErrInvalidInput
	}
	switch filter.Sort {
	case "", "newest", "price_asc", "price_desc", "quantity_desc", "rating_desc":
		if filter.Sort == "" {
			filter.Sort = "newest"
		}
	default:
		return ListingFilter{}, ErrInvalidInput
	}
	return filter, nil
}

func ValidateCreateBid(input CreateBid) error {
	if strings.TrimSpace(input.ListingID) == "" ||
		!validQuantity(input.Quantity) || !validMoney(input.Price) {
		return ErrInvalidInput
	}
	return nil
}

func ValidateUpdateBid(input UpdateBid) error {
	if !validQuantity(input.Quantity) || !validMoney(input.Price) {
		return ErrInvalidInput
	}
	return nil
}

func ValidateCreateOrder(input CreateOrder) error {
	input.DeliveryAddress = strings.TrimSpace(input.DeliveryAddress)
	input.DeliveryNearestTown = strings.TrimSpace(input.DeliveryNearestTown)
	input.Notes = strings.TrimSpace(input.Notes)
	if (strings.TrimSpace(input.ListingID) == "") == (strings.TrimSpace(input.BidID) == "") ||
		len(input.DeliveryAddress) > 500 || len([]rune(input.DeliveryNearestTown)) > 140 || len(input.Notes) > 1000 {
		return ErrInvalidInput
	}
	if !validOptionalLatitude(input.DeliveryLat) || !validOptionalLongitude(input.DeliveryLng) {
		return ErrInvalidInput
	}
	if input.BidID == "" && !validQuantity(input.Quantity) {
		return ErrInvalidInput
	}
	return nil
}

func validQuantity(value float64) bool {
	return value > 0 && value <= 1_000_000_000 && roundWithin(value, 3)
}

func validMoney(value float64) bool {
	return value > 0 && value <= 1_000_000_000 && roundWithin(value, 2)
}

func roundWithin(value float64, places float64) bool {
	scale := 1.0
	for range int(places) {
		scale *= 10
	}
	difference := value*scale - float64(int64(value*scale+0.5))
	if difference < 0 {
		difference = -difference
	}
	return difference < 0.00001
}
