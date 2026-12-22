package domain

import (
	"errors"
	"net/mail"
	"strings"
	"time"
)

var (
	ErrInvalidInput            = errors.New("invalid driver logistics input")
	ErrNotFound                = errors.New("logistics record not found")
	ErrForbidden               = errors.New("driver operation is not permitted")
	ErrOfferUnavailable        = errors.New("this transport offer is no longer available")
	ErrInvalidStatusTransition = errors.New("this delivery status transition is not allowed")
	ErrBackendUnavailable      = errors.New("logistics driver schema is not yet ready")
)

type GeoPoint struct {
	Lat float64 `json:"lat"`
	Lng float64 `json:"lng"`
}

func (p GeoPoint) Valid() bool {
	return p.Lat >= -90 && p.Lat <= 90 && p.Lng >= -180 && p.Lng <= 180
}

type DriverProfile struct {
	UserID                 string     `json:"userId"`
	Name                   string     `json:"name"`
	Mobile                 string     `json:"mobile"`
	Email                  string     `json:"email"`
	District               string     `json:"district"`
	City                   string     `json:"city"`
	LicenceNo              string     `json:"licenceNo"`
	IssuingAuthority       string     `json:"issuingAuthority"`
	VehicleClass           string     `json:"vehicleClass"`
	LicenceExpiry          *string    `json:"licenceExpiry"`
	VerificationStatus     string     `json:"verificationStatus"`
	VerifiedAt             *time.Time `json:"verifiedAt,omitempty"`
	IsAvailable            bool       `json:"isAvailable"`
	LocationSharingEnabled bool       `json:"locationSharingEnabled"`
	Documents              []Document `json:"documents"`
}

type Document struct {
	ID           string     `json:"id"`
	DocumentType string     `json:"documentType"`
	FileName     string     `json:"fileName"`
	Status       string     `json:"status"`
	ReviewedAt   *time.Time `json:"reviewedAt,omitempty"`
	ReviewNote   string     `json:"reviewNote,omitempty"`
}

type Notification struct {
	ID         string     `json:"id"`
	Type       string     `json:"type"`
	SubjectRef string     `json:"subjectRef,omitempty"`
	Message    string     `json:"message"`
	SentAt     *time.Time `json:"sentAt,omitempty"`
	ReadStatus bool       `json:"readStatus"`
}

type RouteStop struct {
	DeliveryID           string     `json:"deliveryId"`
	ShipmentCode         string     `json:"shipmentCode"`
	StopOrder            int        `json:"stopOrder"`
	LocationLabel        string     `json:"locationLabel"`
	PickupLabel          string     `json:"pickupLabel"`
	DropLabel            string     `json:"dropLabel"`
	ProduceSummary       string     `json:"produceSummary"`
	CargoQty             float64    `json:"cargoQty"`
	CrateCount           *int       `json:"crateCount,omitempty"`
	Status               string     `json:"status"`
	PickupPoint          *GeoPoint  `json:"pickupPoint,omitempty"`
	DropPoint            *GeoPoint  `json:"dropPoint,omitempty"`
	EstimatedArrivalTime *time.Time `json:"estimatedArrivalTime,omitempty"`
	PickupTime           *time.Time `json:"pickupTime,omitempty"`
	ArrivalTime          *time.Time `json:"arrivalTime,omitempty"`
	HandoverTime         *time.Time `json:"handoverTime,omitempty"`
}

type BatchRoute struct {
	ID                string      `json:"id"`
	BatchCode         string      `json:"batchCode"`
	Title             string      `json:"title"`
	Status            string      `json:"status"`
	ProduceSummary    string      `json:"produceSummary"`
	TotalCargoKg      float64     `json:"totalCargoKg"`
	TotalDistanceKm   float64     `json:"totalDistanceKm"`
	EstimatedMinutes  int         `json:"estimatedMinutes"`
	StopCount         int         `json:"stopCount"`
	CompletedStops    int         `json:"completedStops"`
	ActiveStop        *RouteStop  `json:"activeStop,omitempty"`
	NextStop          *RouteStop  `json:"nextStop,omitempty"`
	Stops             []RouteStop `json:"stops"`
	CurrentPosition   *GeoPoint   `json:"currentPosition,omitempty"`
	LastLocationLabel string      `json:"lastLocationLabel,omitempty"`
}

type DeliveryJob struct {
	ID                string     `json:"id"`
	ShipmentCode      string     `json:"shipmentCode"`
	BatchCode         string     `json:"batchCode,omitempty"`
	ProduceSummary    string     `json:"produceSummary"`
	CargoQty          float64    `json:"cargoQty"`
	CrateCount        *int       `json:"crateCount,omitempty"`
	PickupLabel       string     `json:"pickupLabel"`
	DropLabel         string     `json:"dropLabel"`
	DistanceKm        float64    `json:"distanceKm"`
	OfferedFee        float64    `json:"offeredFee"`
	Currency          string     `json:"currency"`
	Status            string     `json:"status"`
	ScheduledPickupAt *time.Time `json:"scheduledPickupAt,omitempty"`
	OfferExpiresAt    *time.Time `json:"offerExpiresAt,omitempty"`
	RequestedDate     *time.Time `json:"requestedDate,omitempty"`
	AssignedDate      *time.Time `json:"assignedDate,omitempty"`
	CompletedAt       *time.Time `json:"completedAt,omitempty"`
	PickupPoint       *GeoPoint  `json:"pickupPoint,omitempty"`
	DropPoint         *GeoPoint  `json:"dropPoint,omitempty"`
}

type JobsOverview struct {
	Available []DeliveryJob `json:"available"`
	Active    []DeliveryJob `json:"active"`
	Completed []DeliveryJob `json:"completed"`
	Counts    JobCounts     `json:"counts"`
}

type JobCounts struct {
	Available int `json:"available"`
	Active    int `json:"active"`
	Completed int `json:"completed"`
}

type TrackingTelemetry struct {
	SharingEnabled       bool        `json:"sharingEnabled"`
	OnDuty               bool        `json:"onDuty"`
	StatusLabel          string      `json:"statusLabel"`
	ActiveRoute          *BatchRoute `json:"activeRoute,omitempty"`
	ActiveDeliveryID     string      `json:"activeDeliveryId,omitempty"`
	CurrentPosition      *GeoPoint   `json:"currentPosition,omitempty"`
	AccuracyMeters       *float64    `json:"accuracyMeters,omitempty"`
	SpeedKmh             *float64    `json:"speedKmh,omitempty"`
	HeadingDeg           *float64    `json:"headingDeg,omitempty"`
	BatteryPercent       *int        `json:"batteryPercent,omitempty"`
	SignalLabel          string      `json:"signalLabel,omitempty"`
	LastUpdatedAt        *time.Time  `json:"lastUpdatedAt,omitempty"`
	AuthorizedRecipients []string    `json:"authorizedRecipients"`
}

type EarningsEntry struct {
	ID             string     `json:"id"`
	DeliveryID     string     `json:"deliveryId"`
	ShipmentCode   string     `json:"shipmentCode"`
	RouteLabel     string     `json:"routeLabel"`
	Date           *time.Time `json:"date,omitempty"`
	ProduceSummary string     `json:"produceSummary"`
	CargoQty       float64    `json:"cargoQty"`
	DistanceKm     float64    `json:"distanceKm"`
	Status         string     `json:"status"`
	Amount         float64    `json:"amount"`
	Currency       string     `json:"currency"`
	PaymentMethod  string     `json:"paymentMethod,omitempty"`
	SettledAt      *time.Time `json:"settledAt,omitempty"`
}

type EarningsOverview struct {
	Currency            string          `json:"currency"`
	TotalEarnings       float64         `json:"totalEarnings"`
	CompletedJobsCount  int             `json:"completedJobsCount"`
	PendingVerification float64         `json:"pendingVerification"`
	ActiveJobsCount     int             `json:"activeJobsCount"`
	TodayEarnings       float64         `json:"todayEarnings"`
	LastPayoutAmount    float64         `json:"lastPayoutAmount"`
	LastPayoutDate      *time.Time      `json:"lastPayoutDate,omitempty"`
	LastPayoutMethod    string          `json:"lastPayoutMethod,omitempty"`
	Entries             []EarningsEntry `json:"entries"`
}

type DriverWorkspaceOverview struct {
	Driver               DriverProfile   `json:"driver"`
	ActiveRoute          *BatchRoute     `json:"activeRoute,omitempty"`
	RouteCount           int             `json:"routeCount"`
	AvailableOffersCount int             `json:"availableOffersCount"`
	TodayEarnings        float64         `json:"todayEarnings"`
	PendingEarnings      float64         `json:"pendingEarnings"`
	Currency             string          `json:"currency"`
	UnreadNotifications  int             `json:"unreadNotifications"`
	RecentDeliveries     []EarningsEntry `json:"recentDeliveries"`
}

type UpdateStatusInput struct {
	Status      string   `json:"status"`
	ReceivedQty *float64 `json:"receivedQty,omitempty"`
	Note        string   `json:"note,omitempty"`
}

type TrackingPingInput struct {
	DeliveryID     string   `json:"deliveryId,omitempty"`
	Lat            float64  `json:"lat"`
	Lng            float64  `json:"lng"`
	AccuracyMeters *float64 `json:"accuracyMeters,omitempty"`
	SpeedKmh       *float64 `json:"speedKmh,omitempty"`
	HeadingDeg     *float64 `json:"headingDeg,omitempty"`
	BatteryPercent *int     `json:"batteryPercent,omitempty"`
	SignalLabel    string   `json:"signalLabel,omitempty"`
	StatusNote     string   `json:"statusNote,omitempty"`
}

type GPSIssueInput struct {
	DeliveryID  string `json:"deliveryId,omitempty"`
	RouteID     string `json:"routeId,omitempty"`
	IssueType   string `json:"issueType"`
	Description string `json:"description"`
}

type ProfileUpdateInput struct {
	Name             string  `json:"name"`
	Email            string  `json:"email"`
	LicenceNo        string  `json:"licenceNo"`
	IssuingAuthority string  `json:"issuingAuthority"`
	VehicleClass     string  `json:"vehicleClass"`
	LicenceExpiry    *string `json:"licenceExpiry,omitempty"`
}

func IsAllowedNextDeliveryStatus(status string) bool {
	switch status {
	case "in_transit", "arrived", "completed":
		return true
	default:
		return false
	}
}

func ValidateProfileUpdate(in ProfileUpdateInput) (ProfileUpdateInput, error) {
	out := ProfileUpdateInput{
		Name:             strings.TrimSpace(in.Name),
		Email:            strings.TrimSpace(in.Email),
		LicenceNo:        strings.TrimSpace(in.LicenceNo),
		IssuingAuthority: strings.TrimSpace(in.IssuingAuthority),
		VehicleClass:     strings.TrimSpace(in.VehicleClass),
	}
	if len(out.Name) < 2 || len(out.Name) > 120 {
		return ProfileUpdateInput{}, ErrInvalidInput
	}
	if out.Email != "" {
		if len(out.Email) > 180 {
			return ProfileUpdateInput{}, ErrInvalidInput
		}
		if _, err := mail.ParseAddress(out.Email); err != nil {
			return ProfileUpdateInput{}, ErrInvalidInput
		}
	}
	if len(out.LicenceNo) > 64 || len(out.IssuingAuthority) > 160 || len(out.VehicleClass) > 120 {
		return ProfileUpdateInput{}, ErrInvalidInput
	}
	if in.LicenceExpiry != nil {
		trimmed := strings.TrimSpace(*in.LicenceExpiry)
		if trimmed != "" {
			if _, err := time.Parse("2006-01-02", trimmed); err != nil {
				return ProfileUpdateInput{}, ErrInvalidInput
			}
			out.LicenceExpiry = &trimmed
		}
	}
	return out, nil
}

func ValidateTrackingPing(in TrackingPingInput) (TrackingPingInput, error) {
	pt := GeoPoint{Lat: in.Lat, Lng: in.Lng}
	if !pt.Valid() || (in.Lat == 0 && in.Lng == 0) {
		return TrackingPingInput{}, ErrInvalidInput
	}
	if in.AccuracyMeters != nil && (*in.AccuracyMeters < 0 || *in.AccuracyMeters > 100000) {
		return TrackingPingInput{}, ErrInvalidInput
	}
	if in.SpeedKmh != nil && (*in.SpeedKmh < 0 || *in.SpeedKmh > 300) {
		return TrackingPingInput{}, ErrInvalidInput
	}
	if in.HeadingDeg != nil && (*in.HeadingDeg < 0 || *in.HeadingDeg > 360) {
		return TrackingPingInput{}, ErrInvalidInput
	}
	if in.BatteryPercent != nil && (*in.BatteryPercent < 0 || *in.BatteryPercent > 100) {
		return TrackingPingInput{}, ErrInvalidInput
	}
	in.DeliveryID = strings.TrimSpace(in.DeliveryID)
	in.SignalLabel = strings.TrimSpace(in.SignalLabel)
	in.StatusNote = strings.TrimSpace(in.StatusNote)
	if len(in.SignalLabel) > 80 || len(in.StatusNote) > 240 {
		return TrackingPingInput{}, ErrInvalidInput
	}
	return in, nil
}

func ValidateGPSIssue(in GPSIssueInput) (GPSIssueInput, error) {
	in.DeliveryID = strings.TrimSpace(in.DeliveryID)
	in.RouteID = strings.TrimSpace(in.RouteID)
	in.IssueType = strings.TrimSpace(in.IssueType)
	in.Description = strings.TrimSpace(in.Description)
	if len(in.IssueType) < 2 || len(in.IssueType) > 80 {
		return GPSIssueInput{}, ErrInvalidInput
	}
	if len(in.Description) < 5 || len(in.Description) > 500 {
		return GPSIssueInput{}, ErrInvalidInput
	}
	return in, nil
}
