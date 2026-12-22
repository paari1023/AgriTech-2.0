package domain

import (
	"errors"
	"net/mail"
	"strings"
	"time"
)

var (
	ErrRentalConflict      = errors.New("this vehicle rental cannot transition to the requested state")
	ErrVehicleNotVerified  = errors.New("vehicle documents must be verified before approving rentals or listing")
	ErrDuplicateVehicleNo  = errors.New("a vehicle with this registration number already exists")
	ErrOwnerSchemaNotReady = errors.New("vehicle owner logistics migration 009 has not been applied yet")
)

type OwnerProfile struct {
	UserID                string     `json:"userId"`
	Name                  string     `json:"name"`
	Mobile                string     `json:"mobile"`
	Email                 string     `json:"email"`
	District              string     `json:"district"`
	City                  string     `json:"city"`
	VerificationStatus    string     `json:"verificationStatus"`
	VerifiedVehiclesCount int        `json:"verifiedVehiclesCount"`
	TotalVehiclesCount    int        `json:"totalVehiclesCount"`
	AlsoActAsDriver       bool       `json:"alsoActAsDriver"`
	HasDriverRole         bool       `json:"hasDriverRole"`
	Documents             []Document `json:"documents"`
}

type FleetVehicle struct {
	ID                 string     `json:"id"`
	VehicleNo          string     `json:"vehicleNo"`
	VehicleName        string     `json:"vehicleName"`
	VehicleType        string     `json:"vehicleType"`
	CapacityKg         float64    `json:"capacityKg"`
	OperatingRegion    string     `json:"operatingRegion"`
	DailyRate          float64    `json:"dailyRate"`
	Currency           string     `json:"currency"`
	Availability       bool       `json:"availability"`
	VerificationStatus string     `json:"verificationStatus"`
	RentalState        string     `json:"rentalState"`
	ActiveRentalID     string     `json:"activeRentalId,omitempty"`
	ActiveRentalCode   string     `json:"activeRentalCode,omitempty"`
	CurrentRenterName  string     `json:"currentRenterName,omitempty"`
	CurrentReturnDueAt *time.Time `json:"currentReturnDueAt,omitempty"`
}

type VehicleRental struct {
	ID                  string     `json:"id"`
	RentalCode          string     `json:"rentalCode"`
	VehicleID           string     `json:"vehicleId"`
	VehicleName         string     `json:"vehicleName"`
	VehicleNo           string     `json:"vehicleNo"`
	RenterID            string     `json:"renterId"`
	RenterName          string     `json:"renterName"`
	RenterVerified      bool       `json:"renterVerified"`
	RenterRating        *float64   `json:"renterRating,omitempty"`
	StartAt             time.Time  `json:"startAt"`
	EndAt               time.Time  `json:"endAt"`
	Purpose             string     `json:"purpose"`
	DailyRate           float64    `json:"dailyRate"`
	TotalAmount         float64    `json:"totalAmount"`
	Currency            string     `json:"currency"`
	Status              string     `json:"status"`
	PaymentStatus       string     `json:"paymentStatus"`
	HandoverAt          *time.Time `json:"handoverAt,omitempty"`
	ReturnedAt          *time.Time `json:"returnedAt,omitempty"`
	ReturnOdometerKm    *float64   `json:"returnOdometerKm,omitempty"`
	ReturnConditionNote string     `json:"returnConditionNote,omitempty"`
	DeclineReason       string     `json:"declineReason,omitempty"`
	ReceiptReference    string     `json:"receiptReference,omitempty"`
	PaidOutAt           *time.Time `json:"paidOutAt,omitempty"`
	CreatedAt           time.Time  `json:"createdAt"`
}

type RentalsOverview struct {
	All       []VehicleRental `json:"all"`
	Pending   []VehicleRental `json:"pending"`
	Active    []VehicleRental `json:"active"`
	Completed []VehicleRental `json:"completed"`
	Counts    RentalCounts    `json:"counts"`
}

type RentalCounts struct {
	All       int `json:"all"`
	Pending   int `json:"pending"`
	Active    int `json:"active"`
	Completed int `json:"completed"`
}

type OwnerTransactionsOverview struct {
	Currency       string          `json:"currency"`
	RecordedIncome float64         `json:"recordedIncome"`
	HeldAmount     float64         `json:"heldAmount"`
	ReleasedAmount float64         `json:"releasedAmount"`
	PaidOutAmount  float64         `json:"paidOutAmount"`
	Entries        []VehicleRental `json:"entries"`
	PendingOffers  []VehicleRental `json:"pendingOffers"`
}

type VehicleOwnerOverview struct {
	Owner                OwnerProfile    `json:"owner"`
	ActiveRental         *VehicleRental  `json:"activeRental,omitempty"`
	TotalVehicles        int             `json:"totalVehicles"`
	AvailableVehicles    int             `json:"availableVehicles"`
	RentedOutVehicles    int             `json:"rentedOutVehicles"`
	PendingVehicles      int             `json:"pendingVehicles"`
	PendingRequestsCount int             `json:"pendingRequestsCount"`
	LatestPendingRequest *VehicleRental  `json:"latestPendingRequest,omitempty"`
	RecordedRentalIncome float64         `json:"recordedRentalIncome"`
	HeldAmount           float64         `json:"heldAmount"`
	Currency             string          `json:"currency"`
	UnreadNotifications  int             `json:"unreadNotifications"`
	RecentRentals        []VehicleRental `json:"recentRentals"`
}

type VehicleUpsertInput struct {
	VehicleName     string  `json:"vehicleName"`
	VehicleNo       string  `json:"vehicleNo"`
	VehicleType     string  `json:"vehicleType"`
	CapacityKg      float64 `json:"capacityKg"`
	OperatingRegion string  `json:"operatingRegion"`
	DailyRate       float64 `json:"dailyRate"`
	Availability    bool    `json:"availability"`
}

type CompleteReturnInput struct {
	OdometerKm    *float64 `json:"odometerKm,omitempty"`
	ConditionNote string   `json:"conditionNote,omitempty"`
}

type OwnerProfileUpdateInput struct {
	Name  string `json:"name"`
	Email string `json:"email"`
}

func ValidateVehicleUpsert(in VehicleUpsertInput) (VehicleUpsertInput, error) {
	out := VehicleUpsertInput{
		VehicleName:     strings.TrimSpace(in.VehicleName),
		VehicleNo:       strings.ToUpper(strings.TrimSpace(in.VehicleNo)),
		VehicleType:     strings.TrimSpace(in.VehicleType),
		CapacityKg:      in.CapacityKg,
		OperatingRegion: strings.TrimSpace(in.OperatingRegion),
		DailyRate:       in.DailyRate,
		Availability:    in.Availability,
	}
	if len(out.VehicleName) < 2 || len(out.VehicleName) > 120 {
		return VehicleUpsertInput{}, ErrInvalidInput
	}
	if len(out.VehicleNo) < 3 || len(out.VehicleNo) > 32 {
		return VehicleUpsertInput{}, ErrInvalidInput
	}
	if len(out.VehicleType) < 2 || len(out.VehicleType) > 64 {
		return VehicleUpsertInput{}, ErrInvalidInput
	}
	if out.CapacityKg <= 0 || out.CapacityKg > 100000 {
		return VehicleUpsertInput{}, ErrInvalidInput
	}
	if len(out.OperatingRegion) > 120 {
		return VehicleUpsertInput{}, ErrInvalidInput
	}
	if out.DailyRate < 0 || out.DailyRate > 10000000 {
		return VehicleUpsertInput{}, ErrInvalidInput
	}
	return out, nil
}

func ValidateCompleteReturn(in CompleteReturnInput) (CompleteReturnInput, error) {
	out := CompleteReturnInput{
		OdometerKm:    in.OdometerKm,
		ConditionNote: strings.TrimSpace(in.ConditionNote),
	}
	if out.OdometerKm != nil && (*out.OdometerKm < 0 || *out.OdometerKm > 10000000) {
		return CompleteReturnInput{}, ErrInvalidInput
	}
	if len(out.ConditionNote) > 300 {
		return CompleteReturnInput{}, ErrInvalidInput
	}
	return out, nil
}

func ValidateOwnerProfileUpdate(in OwnerProfileUpdateInput) (OwnerProfileUpdateInput, error) {
	out := OwnerProfileUpdateInput{
		Name:  strings.TrimSpace(in.Name),
		Email: strings.TrimSpace(in.Email),
	}
	if len(out.Name) < 2 || len(out.Name) > 120 {
		return OwnerProfileUpdateInput{}, ErrInvalidInput
	}
	if out.Email != "" {
		if len(out.Email) > 180 {
			return OwnerProfileUpdateInput{}, ErrInvalidInput
		}
		if _, err := mail.ParseAddress(out.Email); err != nil {
			return OwnerProfileUpdateInput{}, ErrInvalidInput
		}
	}
	return out, nil
}
