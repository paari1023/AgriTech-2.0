package domain

import (
	"math"
	"strings"
	"time"
)

type SellerListing struct {
	ID              string     `json:"id"`
	Product         string     `json:"product"`
	Category        string     `json:"category,omitempty"`
	Variety         string     `json:"variety,omitempty"`
	Quality         string     `json:"quality,omitempty"`
	Description     string     `json:"description,omitempty"`
	Location        string     `json:"location,omitempty"`
	NearestTown     string     `json:"nearestTown,omitempty"`
	PickupAddress   string     `json:"pickupAddress,omitempty"`
	PickupLat       *float64   `json:"pickupLat,omitempty"`
	PickupLng       *float64   `json:"pickupLng,omitempty"`
	Quantity        float64    `json:"quantityKg"`
	Available       float64    `json:"availableQuantityKg"`
	MinimumOrder    *float64   `json:"minimumOrderKg,omitempty"`
	PricePerKg      float64    `json:"pricePerKg"`
	SaleType        string     `json:"saleType"`
	Status          string     `json:"status"`
	HarvestDate     *string    `json:"harvestDate,omitempty"`
	ImageURL        string     `json:"imageUrl,omitempty"`
	ListedAt        time.Time  `json:"listedAt"`
	ExpiresAt       *time.Time `json:"expiresAt,omitempty"`
	UpdatedAt       time.Time  `json:"updatedAt"`
	PendingBidCount int64      `json:"pendingBidCount"`
	OrderCount      int64      `json:"orderCount"`
}

type CreateSellerListing struct {
	Product       string
	Category      string
	Variety       string
	Quality       string
	Description   string
	Location      string
	NearestTown   string
	PickupAddress string
	PickupLat     *float64
	PickupLng     *float64
	Quantity      float64
	MinimumOrder  *float64
	PricePerKg    float64
	SaleType      string
	Status        string
	HarvestDate   string
	ExpiresAt     string
	ImageURL      string
}

type UpdateSellerListing struct {
	Product       *string
	Category      *string
	Variety       *string
	Quality       *string
	Description   *string
	Location      *string
	NearestTown   *string
	PickupAddress *string
	PickupLat     *float64
	PickupLng     *float64
	Quantity      *float64
	MinimumOrder  *float64
	PricePerKg    *float64
	SaleType      *string
	Status        *string
	HarvestDate   *string
	ExpiresAt     *string
	ImageURL      *string
}

type SellerReviewItem struct {
	ID           string    `json:"id"`
	OrderID      string    `json:"orderId"`
	Product      string    `json:"product"`
	ReviewerName string    `json:"reviewerName"`
	Rating       int       `json:"rating"`
	Comment      string    `json:"comment,omitempty"`
	CreatedAt    time.Time `json:"createdAt"`
}

type SellerReviewsSummary struct {
	AverageRating *float64           `json:"averageRating,omitempty"`
	TotalReviews  int64              `json:"totalReviews"`
	Items         []SellerReviewItem `json:"items"`
}

type SellerBid struct {
	ID        string    `json:"id"`
	ListingID string    `json:"listingId"`
	Reference string    `json:"reference"`
	BuyerID   string    `json:"buyerId"`
	BuyerName string    `json:"buyerName"`
	Product   string    `json:"product"`
	Quantity  float64   `json:"quantityKg"`
	Price     float64   `json:"pricePerKg"`
	Total     float64   `json:"total"`
	Status    string    `json:"status"`
	CreatedAt time.Time `json:"createdAt"`
}

type OrderStatusHistoryEvent struct {
	ID         string    `json:"id,omitempty"`
	Status     string    `json:"status"`
	Note       string    `json:"note,omitempty"`
	ActorID    string    `json:"actorId,omitempty"`
	ActorName  string    `json:"actorName,omitempty"`
	RecordedAt time.Time `json:"recordedAt"`
}

type SellerOrder struct {
	ID                    string                    `json:"id"`
	ListingID             string                    `json:"listingId"`
	BidID                 *string                   `json:"bidId,omitempty"`
	Reference             string                    `json:"reference"`
	BuyerID               string                    `json:"buyerId"`
	BuyerName             string                    `json:"buyerName"`
	BuyerContact          string                    `json:"buyerContact,omitempty"`
	Product               string                    `json:"product"`
	Location              string                    `json:"location,omitempty"`
	PickupNearestTown     string                    `json:"pickupNearestTown,omitempty"`
	PickupAddress         string                    `json:"pickupAddress,omitempty"`
	PickupLat             *float64                  `json:"pickupLat,omitempty"`
	PickupLng             *float64                  `json:"pickupLng,omitempty"`
	Quantity              float64                   `json:"quantityKg"`
	Price                 float64                   `json:"pricePerKg"`
	Total                 float64                   `json:"total"`
	Status                string                    `json:"status"`
	NextAllowedStatus     string                    `json:"nextAllowedStatus,omitempty"`
	CanUndoReadyForPickup bool                      `json:"canUndoReadyForPickup,omitempty"`
	StatusHistory         []OrderStatusHistoryEvent `json:"statusHistory,omitempty"`
	Review                *OrderReview              `json:"review,omitempty"`
	DeliveryAddress       string                    `json:"deliveryAddress,omitempty"`
	DeliveryNearestTown   string                    `json:"deliveryNearestTown,omitempty"`
	DeliveryLat           *float64                  `json:"deliveryLat,omitempty"`
	DeliveryLng           *float64                  `json:"deliveryLng,omitempty"`
	Notes                 string                    `json:"notes,omitempty"`
	CreatedAt             time.Time                 `json:"createdAt"`
	HoldExpiresAt         *time.Time                `json:"holdExpiresAt,omitempty"`
	DeliveryID            *string                   `json:"deliveryId,omitempty"`
	DeliveryStatus        *string                   `json:"deliveryStatus,omitempty"`
	VehicleType           *string                   `json:"vehicleType,omitempty"`
	PickupTime            *time.Time                `json:"pickupTime,omitempty"`
	EstimatedArrival      *time.Time                `json:"estimatedArrival,omitempty"`
}

func NormalizeCreateSellerListing(input CreateSellerListing) (CreateSellerListing, error) {
	input.Product = strings.TrimSpace(input.Product)
	input.Category = strings.TrimSpace(input.Category)
	input.Variety = strings.TrimSpace(input.Variety)
	input.Quality = strings.TrimSpace(input.Quality)
	input.Description = strings.TrimSpace(input.Description)
	input.Location = strings.TrimSpace(input.Location)
	input.NearestTown = strings.TrimSpace(input.NearestTown)
	input.PickupAddress = strings.TrimSpace(input.PickupAddress)
	if input.Location == "" && input.NearestTown != "" {
		input.Location = truncateRunes(input.NearestTown, 140)
	}
	if input.Location == "" && input.PickupAddress != "" {
		input.Location = truncateRunes(input.PickupAddress, 140)
	}
	input.SaleType = strings.ToLower(strings.TrimSpace(input.SaleType))
	input.Status = strings.ToLower(strings.TrimSpace(input.Status))
	input.HarvestDate = strings.TrimSpace(input.HarvestDate)
	input.ExpiresAt = strings.TrimSpace(input.ExpiresAt)
	input.ImageURL = strings.TrimSpace(input.ImageURL)

	if len([]rune(input.Product)) < 2 || len([]rune(input.Product)) > 120 {
		return CreateSellerListing{}, ErrInvalidInput
	}
	if len([]rune(input.Location)) < 2 || len([]rune(input.Location)) > 140 {
		return CreateSellerListing{}, ErrInvalidInput
	}
	if len([]rune(input.NearestTown)) > 140 || len([]rune(input.PickupAddress)) > 500 {
		return CreateSellerListing{}, ErrInvalidInput
	}
	if !validOptionalCoordinates(input.PickupLat, input.PickupLng) {
		return CreateSellerListing{}, ErrInvalidInput
	}
	if len([]rune(input.Category)) > 80 || len([]rune(input.Variety)) > 80 ||
		len([]rune(input.Quality)) > 60 || len([]rune(input.Description)) > 2000 {
		return CreateSellerListing{}, ErrInvalidInput
	}
	if !validQuantity(input.Quantity) || !validMoney(input.PricePerKg) {
		return CreateSellerListing{}, ErrInvalidInput
	}
	if input.MinimumOrder != nil {
		minOrd := *input.MinimumOrder
		if math.IsNaN(minOrd) || math.IsInf(minOrd, 0) || minOrd < 0 || minOrd > input.Quantity || !roundWithin(minOrd, 3) {
			return CreateSellerListing{}, ErrInvalidInput
		}
	}
	if input.SaleType == "" {
		input.SaleType = "direct"
	}
	if !isValidSaleType(input.SaleType) {
		return CreateSellerListing{}, ErrInvalidInput
	}
	if input.Status == "" {
		input.Status = "draft"
	}
	if !isValidListingStatus(input.Status) {
		return CreateSellerListing{}, ErrInvalidInput
	}
	if input.HarvestDate != "" {
		if _, err := time.Parse("2006-01-02", input.HarvestDate); err != nil {
			return CreateSellerListing{}, ErrInvalidInput
		}
	}
	if input.ExpiresAt != "" {
		if _, err := time.Parse("2006-01-02", input.ExpiresAt); err != nil {
			return CreateSellerListing{}, ErrInvalidInput
		}
	}
	if !isValidImageURL(input.ImageURL) {
		return CreateSellerListing{}, ErrInvalidInput
	}
	return input, nil
}

func NormalizeUpdateSellerListing(input UpdateSellerListing) (UpdateSellerListing, error) {
	if input.Product != nil {
		trimmed := strings.TrimSpace(*input.Product)
		if len([]rune(trimmed)) < 2 || len([]rune(trimmed)) > 120 {
			return UpdateSellerListing{}, ErrInvalidInput
		}
		input.Product = &trimmed
	}
	if input.Category != nil {
		trimmed := strings.TrimSpace(*input.Category)
		if len([]rune(trimmed)) > 80 {
			return UpdateSellerListing{}, ErrInvalidInput
		}
		input.Category = &trimmed
	}
	if input.Variety != nil {
		trimmed := strings.TrimSpace(*input.Variety)
		if len([]rune(trimmed)) > 80 {
			return UpdateSellerListing{}, ErrInvalidInput
		}
		input.Variety = &trimmed
	}
	if input.Quality != nil {
		trimmed := strings.TrimSpace(*input.Quality)
		if len([]rune(trimmed)) > 60 {
			return UpdateSellerListing{}, ErrInvalidInput
		}
		input.Quality = &trimmed
	}
	if input.Description != nil {
		trimmed := strings.TrimSpace(*input.Description)
		if len([]rune(trimmed)) > 2000 {
			return UpdateSellerListing{}, ErrInvalidInput
		}
		input.Description = &trimmed
	}
	if input.Location != nil {
		trimmed := strings.TrimSpace(*input.Location)
		if len([]rune(trimmed)) < 2 || len([]rune(trimmed)) > 140 {
			return UpdateSellerListing{}, ErrInvalidInput
		}
		input.Location = &trimmed
	}
	if input.NearestTown != nil {
		trimmed := strings.TrimSpace(*input.NearestTown)
		if len([]rune(trimmed)) > 140 {
			return UpdateSellerListing{}, ErrInvalidInput
		}
		input.NearestTown = &trimmed
	}
	if input.PickupAddress != nil {
		trimmed := strings.TrimSpace(*input.PickupAddress)
		if len([]rune(trimmed)) > 500 {
			return UpdateSellerListing{}, ErrInvalidInput
		}
		input.PickupAddress = &trimmed
	}
	if !validOptionalCoordinates(input.PickupLat, input.PickupLng) {
		return UpdateSellerListing{}, ErrInvalidInput
	}
	if input.Quantity != nil && !validQuantity(*input.Quantity) {
		return UpdateSellerListing{}, ErrInvalidInput
	}
	if input.PricePerKg != nil && !validMoney(*input.PricePerKg) {
		return UpdateSellerListing{}, ErrInvalidInput
	}
	if input.MinimumOrder != nil {
		minOrd := *input.MinimumOrder
		if math.IsNaN(minOrd) || math.IsInf(minOrd, 0) || minOrd < 0 || minOrd > 1_000_000_000 || !roundWithin(minOrd, 3) {
			return UpdateSellerListing{}, ErrInvalidInput
		}
	}
	if input.Quantity != nil && input.MinimumOrder != nil && *input.MinimumOrder > *input.Quantity {
		return UpdateSellerListing{}, ErrInvalidInput
	}
	if input.SaleType != nil {
		saleType := strings.ToLower(strings.TrimSpace(*input.SaleType))
		if !isValidSaleType(saleType) {
			return UpdateSellerListing{}, ErrInvalidInput
		}
		input.SaleType = &saleType
	}
	if input.Status != nil {
		status := strings.ToLower(strings.TrimSpace(*input.Status))
		if !isValidListingStatus(status) {
			return UpdateSellerListing{}, ErrInvalidInput
		}
		input.Status = &status
	}
	if input.HarvestDate != nil {
		trimmed := strings.TrimSpace(*input.HarvestDate)
		if trimmed != "" {
			if _, err := time.Parse("2006-01-02", trimmed); err != nil {
				return UpdateSellerListing{}, ErrInvalidInput
			}
		}
		input.HarvestDate = &trimmed
	}
	if input.ExpiresAt != nil {
		trimmed := strings.TrimSpace(*input.ExpiresAt)
		if trimmed != "" {
			if _, err := time.Parse("2006-01-02", trimmed); err != nil {
				return UpdateSellerListing{}, ErrInvalidInput
			}
		}
		input.ExpiresAt = &trimmed
	}
	if input.ImageURL != nil {
		trimmed := strings.TrimSpace(*input.ImageURL)
		if !isValidImageURL(trimmed) {
			return UpdateSellerListing{}, ErrInvalidInput
		}
		input.ImageURL = &trimmed
	}
	return input, nil
}

func ValidateSellerOrderStatus(nextStatus string) (string, error) {
	status := strings.ToLower(strings.TrimSpace(nextStatus))
	switch status {
	case "confirmed", "processing", "ready_for_dispatch":
		return status, nil
	default:
		return "", ErrInvalidInput
	}
}

func CanAdvanceSellerOrderStatus(current, next string, isBidOrder bool) bool {
	current = strings.ToLower(strings.TrimSpace(current))
	next = strings.ToLower(strings.TrimSpace(next))
	if current == "expired" {
		current = "awaiting_payment"
	}
	switch current {
	case "cancelled", "rejected", "refunded", "ready_for_dispatch", "ready_for_pickup",
		"dispatched", "in_transit", "delivered", "completed", "reviewed", "closed":
		return false
	}
	switch next {
	case "confirmed":
		return isBidOrder && (current == "awaiting_payment" || current == "pending")
	case "processing":
		if isBidOrder {
			return current == "confirmed" || current == "accepted" || current == "paid"
		}
		return current == "awaiting_payment" ||
			current == "pending" ||
			current == "confirmed" ||
			current == "accepted" ||
			current == "paid"
	case "ready_for_dispatch":
		return current == "processing" || current == "preparing"
	default:
		return false
	}
}

func IsDriverOwnedDeliveryStatus(deliveryStatus string) bool {
	switch strings.ToLower(strings.TrimSpace(deliveryStatus)) {
	case "assigned", "picked_up", "dispatched", "in_transit", "arrived", "delivered", "completed":
		return true
	default:
		return false
	}
}

func CanUndoSellerReadyForPickup(current, deliveryStatus string) bool {
	normalized := strings.ToLower(strings.TrimSpace(current))
	if normalized != "ready_for_dispatch" && normalized != "ready_for_pickup" {
		return false
	}
	return !IsDriverOwnedDeliveryStatus(deliveryStatus)
}

func CanTransitionSellerOrderStatus(current, next string, isBidOrder bool, deliveryStatus string) bool {
	if IsDriverOwnedDeliveryStatus(deliveryStatus) {
		return false
	}
	if CanUndoSellerReadyForPickup(current, deliveryStatus) &&
		strings.ToLower(strings.TrimSpace(next)) == "processing" {
		return true
	}
	return CanAdvanceSellerOrderStatus(current, next, isBidOrder)
}

func NextSellerOrderStatus(current string, isBidOrder bool) string {
	for _, candidate := range []string{"confirmed", "processing", "ready_for_dispatch"} {
		if CanAdvanceSellerOrderStatus(current, candidate, isBidOrder) {
			return candidate
		}
	}
	return ""
}

func ValidateOrderStatusNote(note string) (string, error) {
	trimmed := strings.TrimSpace(note)
	if len([]rune(trimmed)) > 300 {
		return "", ErrInvalidInput
	}
	return trimmed, nil
}

func ResolveOrderStatusNote(currentStatus, nextStatus, note string) (string, error) {
	trimmed, err := ValidateOrderStatusNote(note)
	if err != nil {
		return "", err
	}
	if trimmed != "" {
		return trimmed, nil
	}
	cur := strings.ToLower(strings.TrimSpace(currentStatus))
	nxt := strings.ToLower(strings.TrimSpace(nextStatus))
	if (cur == "ready_for_dispatch" || cur == "ready_for_pickup") && nxt == "processing" {
		return "Ready for Pickup undone by seller; order returned to Processing.", nil
	}
	return NormalizeOrderStatusNote(nextStatus, "")
}

func NormalizeOrderStatusNote(status, note string) (string, error) {
	trimmed := strings.TrimSpace(note)
	if len([]rune(trimmed)) > 300 {
		return "", ErrInvalidInput
	}
	if trimmed != "" {
		return trimmed, nil
	}
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "confirmed":
		return "Order accepted and confirmed by seller.", nil
	case "processing":
		return "Order processing started by seller.", nil
	case "ready_for_dispatch":
		return "Order marked ready for pickup by seller.", nil
	default:
		return "", nil
	}
}

func isValidSaleType(saleType string) bool {
	switch saleType {
	case "direct", "bid":
		return true
	default:
		return false
	}
}

func isValidListingStatus(status string) bool {
	switch status {
	case "draft", "published", "inactive", "unavailable":
		return true
	default:
		return false
	}
}

func isValidImageURL(raw string) bool {
	if raw == "" {
		return true
	}
	if len(raw) > 512 {
		return false
	}
	if strings.ContainsAny(raw, "\r\n\t\"'<>") {
		return false
	}
	return strings.HasPrefix(raw, "/assets/")
}

func validOptionalCoordinates(lat, lng *float64) bool {
	if (lat == nil) != (lng == nil) {
		return false
	}
	return validOptionalLatitude(lat) && validOptionalLongitude(lng)
}

func truncateRunes(value string, limit int) string {
	runes := []rune(strings.TrimSpace(value))
	if len(runes) <= limit {
		return string(runes)
	}
	return strings.TrimSpace(string(runes[:limit]))
}

func validOptionalLatitude(value *float64) bool {
	if value == nil {
		return true
	}
	return !math.IsNaN(*value) && !math.IsInf(*value, 0) && *value >= -90 && *value <= 90
}

func validOptionalLongitude(value *float64) bool {
	if value == nil {
		return true
	}
	return !math.IsNaN(*value) && !math.IsInf(*value, 0) && *value >= -180 && *value <= 180
}
