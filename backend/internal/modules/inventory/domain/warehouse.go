package domain

import (
	"errors"
	"net/mail"
	"strings"
	"time"
)

var (
	ErrInvalidInput           = errors.New("invalid warehouse inventory input")
	ErrNotFound               = errors.New("warehouse record not found")
	ErrForbidden              = errors.New("warehouse operation is not permitted")
	ErrInsufficientStock      = errors.New("stock-out quantity exceeds available posted balance")
	ErrCapacityExceeded       = errors.New("stock-in quantity exceeds available warehouse capacity")
	ErrHandoverNotReady       = errors.New("driver must complete delivery before handover can be confirmed")
	ErrDeallocationNotPending = errors.New("storage booking is not awaiting deallocation approval")
	ErrBookingNotPending      = errors.New("storage booking is not awaiting approval")
	ErrInventoryNotReady      = errors.New("warehouse operator inventory migration has not been applied yet")
)

type OperatorDocument struct {
	ID           string     `json:"id"`
	DocumentType string     `json:"documentType"`
	FileName     string     `json:"fileName"`
	Status       string     `json:"status"`
	ReviewedAt   *time.Time `json:"reviewedAt,omitempty"`
	ReviewNote   string     `json:"reviewNote,omitempty"`
}

type OperatorNotification struct {
	ID         string     `json:"id"`
	Type       string     `json:"type"`
	SubjectRef string     `json:"subjectRef,omitempty"`
	Message    string     `json:"message"`
	SentAt     *time.Time `json:"sentAt,omitempty"`
	ReadStatus bool       `json:"readStatus"`
}

type OperatorProfile struct {
	UserID             string             `json:"userId"`
	Name               string             `json:"name"`
	Mobile             string             `json:"mobile"`
	Email              string             `json:"email"`
	District           string             `json:"district"`
	City               string             `json:"city"`
	VerificationStatus string             `json:"verificationStatus"`
	Documents          []OperatorDocument `json:"documents"`
}

type WarehouseBay struct {
	ID             string  `json:"id"`
	BayCode        string  `json:"bayCode"`
	Type           string  `json:"type"`
	StorageKind    string  `json:"storageKind"`
	CapacityKg     float64 `json:"capacityKg"`
	CurrentStockKg float64 `json:"currentStockKg"`
	Availability   bool    `json:"availability"`
}

type WarehouseRecord struct {
	ID                   string     `json:"id"`
	WarehouseCode        string     `json:"warehouseCode"`
	WarehouseName        string     `json:"warehouseName"`
	OperatorOrganization string     `json:"operatorOrganization"`
	Address              string     `json:"address"`
	RegistrationNumber   string     `json:"registrationNumber"`
	ColdCapacityTonnes   float64    `json:"coldCapacityTonnes"`
	DryCapacityTonnes    float64    `json:"dryCapacityTonnes"`
	ColdTempRange        string     `json:"coldTempRange"`
	TotalCapacityTonnes  float64    `json:"totalCapacityTonnes"`
	VerificationStatus   string     `json:"verificationStatus"`
	VerifiedAt           *time.Time `json:"verifiedAt,omitempty"`
	VerifiedAuthority    string     `json:"verifiedAuthority,omitempty"`
	CurrentTempCelsius   *float64   `json:"currentTempCelsius,omitempty"`
	TempStatus           string     `json:"tempStatus"`
	TempRecordedAt       *time.Time `json:"tempRecordedAt,omitempty"`
	Availability         bool       `json:"availability"`
}

type AllocatedStorageUnit struct {
	ID                    string     `json:"id"`
	BookingCode           string     `json:"bookingCode"`
	BayID                 string     `json:"bayId,omitempty"`
	BayCode               string     `json:"bayCode"`
	StorageKind           string     `json:"storageKind"`
	RequestedQtyKg        float64    `json:"requestedQtyKg"`
	AllocatedQtyKg        float64    `json:"allocatedQtyKg"`
	FromDate              *time.Time `json:"fromDate,omitempty"`
	ToDate                *time.Time `json:"toDate,omitempty"`
	Status                string     `json:"status"`
	DeallocationRequested bool       `json:"deallocationRequested"`
	Notes                 string     `json:"notes,omitempty"`
}

type IncomingDelivery struct {
	ID                string     `json:"id"`
	DeliveryCode      string     `json:"deliveryCode"`
	DriverName        string     `json:"driverName"`
	Commodity         string     `json:"commodity"`
	QuantityKg        float64    `json:"quantityKg"`
	DeliveryStatus    string     `json:"deliveryStatus"`
	HandoverConfirmed bool       `json:"handoverConfirmed"`
	AssignedAt        *time.Time `json:"assignedAt,omitempty"`
	CompletedAt       *time.Time `json:"completedAt,omitempty"`
}

type CapacitySnapshot struct {
	WarehouseCode        string                 `json:"warehouseCode"`
	ColdTotalTonnes      float64                `json:"coldTotalTonnes"`
	ColdUsedTonnes       float64                `json:"coldUsedTonnes"`
	ColdAvailableTonnes  float64                `json:"coldAvailableTonnes"`
	ColdOccupancyPercent int                    `json:"coldOccupancyPercent"`
	DryTotalTonnes       float64                `json:"dryTotalTonnes"`
	DryUsedTonnes        float64                `json:"dryUsedTonnes"`
	DryAvailableTonnes   float64                `json:"dryAvailableTonnes"`
	DryOccupancyPercent  int                    `json:"dryOccupancyPercent"`
	TotalCapacityTonnes  float64                `json:"totalCapacityTonnes"`
	TotalUsedTonnes      float64                `json:"totalUsedTonnes"`
	TotalOccupancyPct    int                    `json:"totalOccupancyPercent"`
	CurrentTempCelsius   *float64               `json:"currentTempCelsius,omitempty"`
	TempStatus           string                 `json:"tempStatus"`
	SnapshotAt           time.Time              `json:"snapshotAt"`
	Bays                 []WarehouseBay         `json:"bays"`
	AllocatedUnits       []AllocatedStorageUnit `json:"allocatedUnits"`
}

type WarehouseSettingsOverview struct {
	Operator            OperatorProfile   `json:"operator"`
	Warehouse           *WarehouseRecord  `json:"warehouse,omitempty"`
	Warehouses          []WarehouseRecord `json:"warehouses"`
	Capacity            CapacitySnapshot  `json:"capacity"`
	Bays                []WarehouseBay    `json:"bays"`
	UnreadNotifications int               `json:"unreadNotifications"`
}

type StockMovement struct {
	ID              string    `json:"id"`
	MovementCode    string    `json:"movementCode"`
	LotRef          string    `json:"lotRef"`
	Commodity       string    `json:"commodity"`
	MovementType    string    `json:"movementType"`
	PostingStatus   string    `json:"postingStatus"`
	QuantityKg      float64   `json:"quantityKg"`
	BalanceAfterKg  *float64  `json:"balanceAfterKg,omitempty"`
	BayLabel        string    `json:"bayLabel"`
	StorageKind     string    `json:"storageKind"`
	OwnerOrderRef   string    `json:"ownerOrderRef,omitempty"`
	ConditionNote   string    `json:"conditionNote,omitempty"`
	ReceivedByLabel string    `json:"receivedByLabel,omitempty"`
	RecordedAt      time.Time `json:"recordedAt"`
}

type StorageBookingSummary struct {
	ID                   string  `json:"id"`
	BookingCode          string  `json:"bookingCode"`
	WarehouseCode        string  `json:"warehouseCode"`
	RequestedQtyKg       float64 `json:"requestedQtyKg"`
	DurationDays         int     `json:"durationDays"`
	PlannedFee           float64 `json:"plannedFee"`
	Currency             string  `json:"currency"`
	Status               string  `json:"status"`
	ProviderPaymentState string  `json:"providerPaymentState"`
	EscrowStatus         string  `json:"escrowStatus"`
	Notes                string  `json:"notes,omitempty"`
}

type IncomingStorageBooking struct {
	ID             string     `json:"id"`
	BookingCode    string     `json:"bookingCode"`
	BuyerName      string     `json:"buyerName"`
	BayCode        string     `json:"bayCode"`
	StorageKind    string     `json:"storageKind"`
	RequestedQtyKg float64    `json:"requestedQtyKg"`
	AllocatedQtyKg float64    `json:"allocatedQtyKg"`
	FromDate       *time.Time `json:"fromDate,omitempty"`
	ToDate         *time.Time `json:"toDate,omitempty"`
	DurationDays   int        `json:"durationDays"`
	Status         string     `json:"status"`
	Notes          string     `json:"notes,omitempty"`
}

type ReceivingOverview struct {
	Warehouse          *WarehouseRecord         `json:"warehouse,omitempty"`
	Bays               []WarehouseBay           `json:"bays"`
	DraftReceipts      []StockMovement          `json:"draftReceipts"`
	IncomingDeliveries []IncomingDelivery       `json:"incomingDeliveries"`
	IncomingBookings   []IncomingStorageBooking `json:"incomingBookings"`
	PlannedBooking     *StorageBookingSummary   `json:"plannedBooking,omitempty"`
}

type StorageFeeTransaction struct {
	ID            string    `json:"id"`
	BookingCode   string    `json:"bookingCode"`
	Reference     string    `json:"reference"`
	Date          time.Time `json:"date"`
	Amount        float64   `json:"amount"`
	Currency      string    `json:"currency"`
	Direction     string    `json:"direction"`
	FeeType       string    `json:"feeType"`
	PaymentStatus string    `json:"paymentStatus"`
	PaymentMethod string    `json:"paymentMethod,omitempty"`
}

type TransactionHistoryOverview struct {
	Currency       string                  `json:"currency"`
	Entries        []StorageFeeTransaction `json:"entries"`
	FutureBookings []StorageBookingSummary `json:"futureBookings"`
}

type SaveWarehouseSettingsInput struct {
	WarehouseID          string  `json:"warehouseId,omitempty"`
	WarehouseName        string  `json:"warehouseName"`
	OperatorOrganization string  `json:"operatorOrganization"`
	Address              string  `json:"address"`
	RegistrationNumber   string  `json:"registrationNumber"`
	ColdCapacityTonnes   float64 `json:"coldCapacityTonnes"`
	DryCapacityTonnes    float64 `json:"dryCapacityTonnes"`
	ColdTempRange        string  `json:"coldTempRange"`
}

type UploadDocumentInput struct {
	DocumentType string `json:"documentType"`
	FileName     string `json:"fileName"`
}

type RecordMovementInput struct {
	MovementType    string  `json:"movementType"`
	PostingStatus   string  `json:"postingStatus"`
	QuantityKg      float64 `json:"quantityKg"`
	LotRef          string  `json:"lotRef"`
	Commodity       string  `json:"commodity"`
	StorageKind     string  `json:"storageKind"`
	BayLabel        string  `json:"bayLabel"`
	OwnerOrderRef   string  `json:"ownerOrderRef,omitempty"`
	ConditionNote   string  `json:"conditionNote,omitempty"`
	ReceivedByLabel string  `json:"receivedByLabel,omitempty"`
}

type OperatorProfileUpdateInput struct {
	Name  string `json:"name"`
	Email string `json:"email"`
}

func ValidateWarehouseSettings(in SaveWarehouseSettingsInput) (SaveWarehouseSettingsInput, error) {
	out := SaveWarehouseSettingsInput{
		WarehouseID:          strings.TrimSpace(in.WarehouseID),
		WarehouseName:        strings.TrimSpace(in.WarehouseName),
		OperatorOrganization: strings.TrimSpace(in.OperatorOrganization),
		Address:              strings.TrimSpace(in.Address),
		RegistrationNumber:   strings.TrimSpace(in.RegistrationNumber),
		ColdCapacityTonnes:   in.ColdCapacityTonnes,
		DryCapacityTonnes:    in.DryCapacityTonnes,
		ColdTempRange:        strings.TrimSpace(in.ColdTempRange),
	}
	if len(out.WarehouseName) < 2 || len(out.WarehouseName) > 120 {
		return SaveWarehouseSettingsInput{}, ErrInvalidInput
	}
	if len(out.OperatorOrganization) > 160 || len(out.Address) > 240 || len(out.RegistrationNumber) > 80 || len(out.ColdTempRange) > 40 {
		return SaveWarehouseSettingsInput{}, ErrInvalidInput
	}
	if out.ColdCapacityTonnes < 0 || out.DryCapacityTonnes < 0 || (out.ColdCapacityTonnes+out.DryCapacityTonnes) <= 0 {
		return SaveWarehouseSettingsInput{}, ErrInvalidInput
	}
	if out.ColdCapacityTonnes > 100000 || out.DryCapacityTonnes > 100000 {
		return SaveWarehouseSettingsInput{}, ErrInvalidInput
	}
	if out.ColdTempRange == "" {
		out.ColdTempRange = "2–8 °C"
	}
	return out, nil
}

func ValidateRecordMovement(in RecordMovementInput) (RecordMovementInput, error) {
	out := RecordMovementInput{
		MovementType:    strings.ToLower(strings.TrimSpace(in.MovementType)),
		PostingStatus:   strings.ToLower(strings.TrimSpace(in.PostingStatus)),
		QuantityKg:      in.QuantityKg,
		LotRef:          strings.TrimSpace(in.LotRef),
		Commodity:       strings.TrimSpace(in.Commodity),
		StorageKind:     strings.ToLower(strings.TrimSpace(in.StorageKind)),
		BayLabel:        strings.TrimSpace(in.BayLabel),
		OwnerOrderRef:   strings.TrimSpace(in.OwnerOrderRef),
		ConditionNote:   strings.TrimSpace(in.ConditionNote),
		ReceivedByLabel: strings.TrimSpace(in.ReceivedByLabel),
	}
	if out.MovementType != "in" && out.MovementType != "out" {
		return RecordMovementInput{}, ErrInvalidInput
	}
	if out.PostingStatus == "" {
		out.PostingStatus = "posted"
	}
	if out.PostingStatus != "draft" && out.PostingStatus != "posted" {
		return RecordMovementInput{}, ErrInvalidInput
	}
	if out.StorageKind == "" {
		if strings.Contains(strings.ToLower(out.BayLabel), "cold") || strings.HasPrefix(strings.ToUpper(out.BayLabel), "C-") {
			out.StorageKind = "cold"
		} else {
			out.StorageKind = "dry"
		}
	}
	if out.StorageKind != "cold" && out.StorageKind != "dry" {
		return RecordMovementInput{}, ErrInvalidInput
	}
	if out.QuantityKg <= 0 || out.QuantityKg > 10000000 {
		return RecordMovementInput{}, ErrInvalidInput
	}
	if len(out.LotRef) > 64 || len(out.Commodity) > 80 || len(out.BayLabel) > 60 ||
		len(out.OwnerOrderRef) > 120 || len(out.ConditionNote) > 240 || len(out.ReceivedByLabel) > 120 {
		return RecordMovementInput{}, ErrInvalidInput
	}
	return out, nil
}

func ValidateUploadDocument(in UploadDocumentInput) (UploadDocumentInput, error) {
	out := UploadDocumentInput{
		DocumentType: strings.TrimSpace(in.DocumentType),
		FileName:     strings.TrimSpace(in.FileName),
	}
	if len(out.DocumentType) < 2 || len(out.DocumentType) > 80 {
		return UploadDocumentInput{}, ErrInvalidInput
	}
	if len(out.FileName) < 1 || len(out.FileName) > 180 || strings.ContainsAny(out.FileName, `/\`) {
		return UploadDocumentInput{}, ErrInvalidInput
	}
	return out, nil
}

func ValidateOperatorProfileUpdate(in OperatorProfileUpdateInput) (OperatorProfileUpdateInput, error) {
	out := OperatorProfileUpdateInput{
		Name:  strings.TrimSpace(in.Name),
		Email: strings.TrimSpace(in.Email),
	}
	if len(out.Name) < 2 || len(out.Name) > 120 {
		return OperatorProfileUpdateInput{}, ErrInvalidInput
	}
	if out.Email != "" {
		if len(out.Email) > 180 {
			return OperatorProfileUpdateInput{}, ErrInvalidInput
		}
		if _, err := mail.ParseAddress(out.Email); err != nil {
			return OperatorProfileUpdateInput{}, ErrInvalidInput
		}
	}
	return out, nil
}
