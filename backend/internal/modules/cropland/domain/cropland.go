package domain

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
)

const (
	RoleFarmer               = "farmer"
	RoleLandowner            = "landowner"
	RoleAgricultureOfficer   = "agriculture_officer"
	RoleLandRegistryOfficer  = "land_registry_officer"
	RoleEnvironmentalOfficer = "environmental_officer"
)

var (
	ErrUnauthenticated      = errors.New("authentication is required")
	ErrForbidden            = errors.New("this operation is not permitted")
	ErrNotFound             = errors.New("requested cropland record was not found")
	ErrConflict             = errors.New("cropland state conflict")
	ErrValidation           = errors.New("invalid cropland input")
	ErrSelfActionNotAllowed = errors.New("officers and owners cannot perform this action on their own record")
	ErrSchemaNotReady       = errors.New("cropland database schema is not ready")
)

func ValidationErrorf(format string, args ...any) error {
	return fmt.Errorf("%w: %s", ErrValidation, fmt.Sprintf(format, args...))
}

func ConflictErrorf(format string, args ...any) error {
	return fmt.Errorf("%w: %s", ErrConflict, fmt.Sprintf(format, args...))
}

func ForbiddenErrorf(format string, args ...any) error {
	return fmt.Errorf("%w: %s", ErrForbidden, fmt.Sprintf(format, args...))
}

func UserMessage(err error) string {
	if err == nil {
		return ""
	}
	msg := err.Error()
	for _, prefix := range []string{
		ErrValidation.Error() + ": ",
		ErrConflict.Error() + ": ",
		ErrForbidden.Error() + ": ",
	} {
		if strings.HasPrefix(msg, prefix) {
			return strings.TrimPrefix(msg, prefix)
		}
	}
	return msg
}

var uuidPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

func IsValidUUID(raw string) bool {
	return uuidPattern.MatchString(strings.TrimSpace(raw))
}

type Actor struct {
	UserID string
	Roles  []string
}

func (a Actor) IsAuthenticated() bool {
	return IsValidUUID(a.UserID)
}

func (a Actor) HasAnyRole(roles ...string) bool {
	for _, assigned := range a.Roles {
		for _, candidate := range roles {
			if assigned == candidate {
				return true
			}
		}
	}
	return false
}

type RegionProfile struct {
	ID                 string            `json:"id"`
	RegionName         string            `json:"regionName"`
	Season             string            `json:"season"`
	PHLevel            float64           `json:"phLevel"`
	NutrientProfile    map[string]string `json:"nutrientProfile"`
	AvgYieldKgPerAcre  float64           `json:"avgYieldKgPerAcre"`
	LocalDemandQtyKg   float64           `json:"localDemandQtyKg"`
	AgroEcologicalZone string            `json:"agroEcologicalZone"`
	ClimateSummary     string            `json:"climateSummary"`
}

type CropProfile struct {
	ID                     string   `json:"id"`
	RegionID               string   `json:"regionId"`
	CropName               string   `json:"cropName"`
	RecommendedVarieties   []string `json:"recommendedVarieties"`
	StandardDaysToHarvest  int      `json:"standardDaysToHarvest"`
	ExpectedYieldPerAcreKg float64  `json:"expectedYieldPerAcreKg"`
	OptimalSoilTypes       []string `json:"optimalSoilTypes"`
	WaterRequirement       string   `json:"waterRequirement"`
}

type LandPlot struct {
	ID                        string     `json:"id"`
	OwnerID                   string     `json:"ownerId"`
	OwnerName                 string     `json:"ownerName,omitempty"`
	OwnerPhone                string     `json:"ownerPhone,omitempty"`
	RegionID                  string     `json:"regionId"`
	RegionName                string     `json:"regionName,omitempty"`
	Title                     string     `json:"title"`
	ParcelReference           string     `json:"parcelReference,omitempty"`
	DeedReference             string     `json:"deedReference,omitempty"`
	LocationAddress           string     `json:"locationAddress"`
	AddressLine1              string     `json:"addressLine1,omitempty"`
	AddressLine2              string     `json:"addressLine2,omitempty"`
	AddressCity               string     `json:"addressCity,omitempty"`
	AddressPostalCode         string     `json:"addressPostalCode,omitempty"`
	LocationPlaceID           string     `json:"locationPlaceId,omitempty"`
	Extent                    float64    `json:"extent"`
	ExtentUnit                string     `json:"extentUnit"`
	SoilType                  string     `json:"soilType"`
	IrrigationSource          string     `json:"irrigationSource"`
	Description               string     `json:"description"`
	LandRegistrationDocName   string     `json:"landRegistrationDocName,omitempty"`
	LandRegistrationDocMime   string     `json:"landRegistrationDocMime,omitempty"`
	LandRegistrationDocSHA256 string     `json:"landRegistrationDocSha256,omitempty"`
	LandOwnershipDocName      string     `json:"landOwnershipDocName,omitempty"`
	LandOwnershipDocMime      string     `json:"landOwnershipDocMime,omitempty"`
	LandOwnershipDocSHA256    string     `json:"landOwnershipDocSha256,omitempty"`
	OwnershipStatus           string     `json:"ownershipStatus"`
	OwnershipReviewedBy       string     `json:"ownershipReviewedBy,omitempty"`
	OwnershipReviewedAt       *time.Time `json:"ownershipReviewedAt,omitempty"`
	OwnershipNotes            string     `json:"ownershipNotes"`
	SuitabilityStatus         string     `json:"suitabilityStatus"`
	SuitabilityReviewedBy     string     `json:"suitabilityReviewedBy,omitempty"`
	SuitabilityReviewedAt     *time.Time `json:"suitabilityReviewedAt,omitempty"`
	SuitabilityNotes          string     `json:"suitabilityNotes"`
	VerificationStatus        string     `json:"verificationStatus"`
	VerifiedDate              *time.Time `json:"verifiedDate,omitempty"`
	Availability              bool       `json:"availability"`
	LeaseRateLKR              float64    `json:"leaseRateLkr"`
	MinLeaseMonths            int        `json:"minLeaseMonths"`
	MaxLeaseMonths            int        `json:"maxLeaseMonths"`
	CreatedAt                 time.Time  `json:"createdAt"`
	UpdatedAt                 time.Time  `json:"updatedAt"`
}

type LandAgreement struct {
	ID                    string     `json:"id"`
	LandID                string     `json:"landId"`
	PlotTitle             string     `json:"plotTitle,omitempty"`
	ParcelReference       string     `json:"parcelReference,omitempty"`
	PlotOwnerID           string     `json:"plotOwnerId,omitempty"`
	PlotOwnerName         string     `json:"plotOwnerName,omitempty"`
	PlotOwnerPhone        string     `json:"plotOwnerPhone,omitempty"`
	ExtentUnit            string     `json:"extentUnit,omitempty"`
	FarmerID              string     `json:"farmerId"`
	FarmerName            string     `json:"farmerName,omitempty"`
	FarmerPhone           string     `json:"farmerPhone,omitempty"`
	AgreementType         string     `json:"agreementType"`
	RequestedExtent       float64    `json:"requestedExtent"`
	LeaseMonths           int        `json:"leaseMonths"`
	StartDate             string     `json:"startDate"`
	EndDate               string     `json:"endDate"`
	ProposedCrop          string     `json:"proposedCrop"`
	Description           string     `json:"description"`
	AgreedDate            string     `json:"agreedDate,omitempty"`
	Status                string     `json:"status"`
	ProfitSharePercentage float64    `json:"profitSharePercentage"`
	FixedAmountLKR        float64    `json:"fixedAmountLkr"`
	OwnerNotes            string     `json:"ownerNotes"`
	DecidedAt             *time.Time `json:"decidedAt,omitempty"`
	CreatedAt             time.Time  `json:"createdAt"`
	UpdatedAt             time.Time  `json:"updatedAt"`
}

type CultivationPlan struct {
	ID                    string     `json:"id"`
	LandID                string     `json:"landId"`
	PlotTitle             string     `json:"plotTitle,omitempty"`
	ParcelReference       string     `json:"parcelReference,omitempty"`
	ExtentUnit            string     `json:"extentUnit,omitempty"`
	FarmerID              string     `json:"farmerId"`
	AgreementID           string     `json:"agreementId,omitempty"`
	Title                 string     `json:"title"`
	Season                string     `json:"season"`
	CropProfileID         string     `json:"cropProfileId,omitempty"`
	SelectedCropName      string     `json:"selectedCropName"`
	SelectedVariety       string     `json:"selectedVariety"`
	AISuggestedCrop       string     `json:"aiSuggestedCrop"`
	AIRecommendationScore float64    `json:"aiRecommendationScore"`
	PlantingStartDate     string     `json:"plantingStartDate"`
	PlantingEndDate       string     `json:"plantingEndDate"`
	CultivableExtent      float64    `json:"cultivableExtent"`
	ExpectedYieldKg       float64    `json:"expectedYieldKg"`
	IrrigationPlan        string     `json:"irrigationPlan"`
	FertilizerPlan        string     `json:"fertilizerPlan"`
	FarmerNotes           string     `json:"farmerNotes"`
	ApprovalStatus        string     `json:"approvalStatus"`
	ApprovedDate          string     `json:"approvedDate,omitempty"`
	ReviewedBy            string     `json:"reviewedBy,omitempty"`
	ReviewedAt            *time.Time `json:"reviewedAt,omitempty"`
	OfficerNotes          string     `json:"officerNotes"`
	RevisionNumber        int        `json:"revisionNumber"`
	CreatedAt             time.Time  `json:"createdAt"`
	UpdatedAt             time.Time  `json:"updatedAt"`
}

type CropRecommendation struct {
	CropProfileID         string   `json:"cropProfileId"`
	CropName              string   `json:"cropName"`
	RecommendedVarieties  []string `json:"recommendedVarieties"`
	Score                 float64  `json:"score"`
	StandardDaysToHarvest int      `json:"standardDaysToHarvest"`
	ExpectedYieldKg       float64  `json:"expectedYieldKg"`
	WaterRequirement      string   `json:"waterRequirement"`
	Rationale             string   `json:"rationale"`
}

type Crop struct {
	ID                  string    `json:"id"`
	PlanID              string    `json:"planId"`
	PlanTitle           string    `json:"planTitle,omitempty"`
	LandID              string    `json:"landId,omitempty"`
	PlotTitle           string    `json:"plotTitle,omitempty"`
	ExtentUnit          string    `json:"extentUnit,omitempty"`
	FarmerID            string    `json:"farmerId,omitempty"`
	CropProfileID       string    `json:"cropProfileId,omitempty"`
	CropName            string    `json:"cropName"`
	Variety             string    `json:"variety"`
	PlantedExtent       float64   `json:"plantedExtent"`
	PlantedDate         string    `json:"plantedDate"`
	DaysToHarvest       int       `json:"daysToHarvest"`
	ExpectedHarvestDate string    `json:"expectedHarvestDate"`
	PredictedYieldKg    float64   `json:"predictedYieldKg"`
	GrowthStage         string    `json:"growthStage"`
	HealthStatus        string    `json:"healthStatus"`
	AlertLevel          string    `json:"alertLevel"`
	AlertMessage        string    `json:"alertMessage"`
	CreatedAt           time.Time `json:"createdAt"`
	UpdatedAt           time.Time `json:"updatedAt"`
}

type CropObservation struct {
	ID                string    `json:"id"`
	CropID            string    `json:"cropId"`
	RecordedBy        string    `json:"recordedBy"`
	ObservedDate      time.Time `json:"observedDate"`
	StageObserved     string    `json:"stageObserved"`
	ImagePath         string    `json:"imagePath"`
	PhotoDataURL      string    `json:"photoDataUrl,omitempty"`
	PhotoMimeType     string    `json:"photoMimeType,omitempty"`
	PhotoSHA256       string    `json:"photoSha256,omitempty"`
	LeafDiscoloration string    `json:"leafDiscoloration"`
	LesionCoveragePct float64   `json:"lesionCoveragePct"`
	CanopyVigorPct    float64   `json:"canopyVigorPct"`
	IssueType         string    `json:"issueType"`
	Severity          string    `json:"severity"`
	AIDetectionScore  float64   `json:"aiDetectionScore"`
	RecommendedAction string    `json:"recommendedAction"`
	Notes             string    `json:"notes"`
}

type Harvest struct {
	ID             string    `json:"id"`
	CropID         string    `json:"cropId"`
	RecordedBy     string    `json:"recordedBy"`
	BatchReference string    `json:"batchReference"`
	PredictedQtyKg float64   `json:"predictedQtyKg"`
	ActualQtyKg    float64   `json:"actualQtyKg"`
	LossQtyKg      float64   `json:"lossQtyKg"`
	HarvestDate    string    `json:"harvestDate"`
	QualityGrade   string    `json:"qualityGrade"`
	SurplusQtyKg   float64   `json:"surplusQtyKg"`
	HarvestStatus  string    `json:"harvestStatus"`
	Unit           string    `json:"unit"`
	Notes          string    `json:"notes"`
	CreatedAt      time.Time `json:"createdAt"`
}

type CroplandAlert struct {
	CropID              string  `json:"cropId"`
	CropName            string  `json:"cropName"`
	Variety             string  `json:"variety"`
	PlotTitle           string  `json:"plotTitle"`
	GrowthStage         string  `json:"growthStage"`
	HealthStatus        string  `json:"healthStatus"`
	AlertLevel          string  `json:"alertLevel"`
	AlertMessage        string  `json:"alertMessage"`
	ExpectedHarvestDate string  `json:"expectedHarvestDate"`
	PredictedYieldKg    float64 `json:"predictedYieldKg"`
	DaysRemaining       int     `json:"daysRemaining"`
}

type WorkspaceSnapshot struct {
	Regions      []RegionProfile   `json:"regions"`
	CropProfiles []CropProfile     `json:"cropProfiles"`
	Plots        []LandPlot        `json:"plots"`
	MarketPlots  []LandPlot        `json:"marketPlots"`
	Agreements   []LandAgreement   `json:"agreements"`
	Plans        []CultivationPlan `json:"plans"`
	Crops        []Crop            `json:"crops"`
	Alerts       []CroplandAlert   `json:"alerts"`
}

var (
	validExtentUnits = map[string]struct{}{
		"acres": {}, "hectares": {}, "perches": {},
	}
	validSoilTypes = map[string]struct{}{
		"clay": {}, "loamy": {}, "sandy_loam": {}, "alluvial": {}, "peaty": {}, "reddish_brown_earth": {},
	}
	validIrrigationSources = map[string]struct{}{
		"rainfed": {}, "canal": {}, "well": {}, "drip": {}, "reservoir": {},
	}
	validSeasons = map[string]struct{}{
		"Maha": {}, "Yala": {}, "Inter-Season": {}, "All-Year": {},
	}
	growthStageOrder = map[string]int{
		"germination":   1,
		"vegetative":    2,
		"flowering":     3,
		"fruiting":      4,
		"maturation":    5,
		"harvest_ready": 6,
		"harvested":     7,
	}
)

type PlotDocumentUpload struct {
	FileName    string `json:"fileName"`
	MimeType    string `json:"mimeType"`
	FileDataURL string `json:"fileDataUrl"`
}

type CreatePlotInput struct {
	RegionID            string
	Title               string
	ParcelReference     string
	DeedReference       string
	LocationAddress     string
	AddressLine1        string
	AddressLine2        string
	AddressCity         string
	AddressPostalCode   string
	LocationPlaceID     string
	Extent              float64
	ExtentUnit          string
	SoilType            string
	IrrigationSource    string
	Description         string
	LeaseRateLKR        float64
	MinLeaseMonths      int
	MaxLeaseMonths      int
	LandRegistrationDoc *PlotDocumentUpload
	LandOwnershipDoc    *PlotDocumentUpload
}

type UpdatePlotDetailsInput struct {
	RegionID            string
	Title               string
	LocationAddress     string
	AddressLine1        string
	AddressLine2        string
	AddressCity         string
	AddressPostalCode   string
	LocationPlaceID     string
	Extent              float64
	ExtentUnit          string
	SoilType            string
	IrrigationSource    string
	Description         string
	LeaseRateLKR        float64
	MinLeaseMonths      int
	MaxLeaseMonths      int
	LandRegistrationDoc *PlotDocumentUpload
	LandOwnershipDoc    *PlotDocumentUpload
}

func composePlotLocationAddress(locationAddress, line1, line2, city, postal string) (string, string, string, string, string) {
	cLine1 := cleanText(line1)
	cLine2 := cleanText(line2)
	cCity := cleanText(city)
	cPostal := cleanText(postal)
	cLoc := cleanText(locationAddress)
	if cLoc == "" {
		parts := make([]string, 0, 4)
		for _, p := range []string{cLine1, cLine2, cCity, cPostal} {
			if p != "" {
				parts = append(parts, p)
			}
		}
		cLoc = strings.Join(parts, ", ")
	}
	return cLoc, cLine1, cLine2, cCity, cPostal
}

func validatePlotDocumentPayload(doc PlotDocumentUpload) (string, string, string, float64, error) {
	fileName := cleanText(doc.FileName)
	if len(fileName) < 1 || len(fileName) > 200 {
		return "", "", "", 0, ValidationErrorf("Document file name must be between 1 and 200 characters.")
	}
	mimeType := strings.ToLower(strings.TrimSpace(doc.MimeType))
	if _, ok := validLandDocumentMIMETypes[mimeType]; !ok {
		return "", "", "", 0, ValidationErrorf("Only PDF, JPEG, PNG, and WebP land verification documents are supported.")
	}
	dataURL := strings.TrimSpace(doc.FileDataURL)
	expectedPrefix := "data:" + mimeType + ";base64,"
	if !strings.HasPrefix(strings.ToLower(dataURL), expectedPrefix) {
		return "", "", "", 0, ValidationErrorf("Document payload must be a base64 data URL matching %s.", mimeType)
	}
	rawBase64 := strings.TrimSpace(dataURL[len(expectedPrefix):])
	if rawBase64 == "" {
		return "", "", "", 0, ValidationErrorf("Uploaded document file is empty.")
	}
	decoded, err := base64.StdEncoding.DecodeString(rawBase64)
	if err != nil {
		return "", "", "", 0, ValidationErrorf("Document payload is not valid base64 data.")
	}
	if len(decoded) == 0 {
		return "", "", "", 0, ValidationErrorf("Uploaded document file is empty.")
	}
	if len(decoded) > MaxLandDocumentBytes {
		return "", "", "", 0, ValidationErrorf("Document exceeds the maximum allowed size of 5 MB.")
	}
	sum := sha256.Sum256(decoded)
	shortDigest := hex.EncodeToString(sum[:8])
	sizeKB := float64(len(decoded)) / 1024.0
	return fileName, mimeType, shortDigest, sizeKB, nil
}

func NewLandPlot(ownerID string, in CreatePlotInput) (LandPlot, error) {
	if !IsValidUUID(ownerID) {
		return LandPlot{}, ErrUnauthenticated
	}
	if !IsValidUUID(in.RegionID) {
		return LandPlot{}, ValidationErrorf("Select a valid agro-ecological region.")
	}
	title := cleanText(in.Title)
	if len(title) < 3 || len(title) > 120 {
		return LandPlot{}, ValidationErrorf("Plot title must be between 3 and 120 characters.")
	}
	parcelRef := cleanText(in.ParcelReference)
	if len(parcelRef) > 64 {
		return LandPlot{}, ValidationErrorf("Parcel reference must be 64 characters or fewer.")
	}
	deedRef := cleanText(in.DeedReference)
	if len(deedRef) > 80 {
		return LandPlot{}, ValidationErrorf("Title deed reference must be 80 characters or fewer.")
	}
	location, line1, line2, city, postal := composePlotLocationAddress(
		in.LocationAddress, in.AddressLine1, in.AddressLine2, in.AddressCity, in.AddressPostalCode,
	)
	if len(location) < 3 || len(location) > 250 {
		return LandPlot{}, ValidationErrorf("Location address must be between 3 and 250 characters.")
	}
	placeID := cleanText(in.LocationPlaceID)
	if len(placeID) > 256 {
		return LandPlot{}, ValidationErrorf("Location place ID must be 256 characters or fewer.")
	}
	if in.Extent <= 0 || in.Extent > 100000 {
		return LandPlot{}, ValidationErrorf("Plot extent must be greater than 0 and at most 100,000.")
	}
	unit := strings.ToLower(strings.TrimSpace(in.ExtentUnit))
	if _, ok := validExtentUnits[unit]; !ok {
		return LandPlot{}, ValidationErrorf("Extent unit must be acres, hectares, or perches.")
	}
	soil := strings.ToLower(strings.TrimSpace(in.SoilType))
	if _, ok := validSoilTypes[soil]; !ok {
		return LandPlot{}, ValidationErrorf("Select a supported soil classification.")
	}
	irrigation := strings.ToLower(strings.TrimSpace(in.IrrigationSource))
	if _, ok := validIrrigationSources[irrigation]; !ok {
		return LandPlot{}, ValidationErrorf("Select a supported irrigation source.")
	}
	description := cleanText(in.Description)
	if len(description) > 1000 {
		return LandPlot{}, ValidationErrorf("Description must be 1,000 characters or fewer.")
	}
	if in.LeaseRateLKR < 0 || in.LeaseRateLKR > 1_000_000_000 {
		return LandPlot{}, ValidationErrorf("Suggested lease rate must be zero or a positive amount.")
	}
	minMonths := in.MinLeaseMonths
	if minMonths == 0 {
		minMonths = 3
	}
	maxMonths := in.MaxLeaseMonths
	if maxMonths == 0 {
		maxMonths = 24
	}
	if minMonths < 1 || minMonths > 120 || maxMonths < 1 || maxMonths > 120 || maxMonths < minMonths {
		return LandPlot{}, ValidationErrorf("Lease month range must be between 1 and 120 months with maximum >= minimum.")
	}

	plot := LandPlot{
		OwnerID:            ownerID,
		RegionID:           strings.TrimSpace(in.RegionID),
		Title:              title,
		ParcelReference:    parcelRef,
		DeedReference:      deedRef,
		LocationAddress:    location,
		AddressLine1:       line1,
		AddressLine2:       line2,
		AddressCity:        city,
		AddressPostalCode:  postal,
		LocationPlaceID:    placeID,
		Extent:             round2(in.Extent),
		ExtentUnit:         unit,
		SoilType:           soil,
		IrrigationSource:   irrigation,
		Description:        description,
		OwnershipStatus:    "pending",
		SuitabilityStatus:  "pending",
		VerificationStatus: "pending",
		Availability:       false,
		LeaseRateLKR:       round2(in.LeaseRateLKR),
		MinLeaseMonths:     minMonths,
		MaxLeaseMonths:     maxMonths,
	}

	if in.LandRegistrationDoc != nil {
		name, mime, digest, _, err := validatePlotDocumentPayload(*in.LandRegistrationDoc)
		if err != nil {
			return LandPlot{}, err
		}
		plot.LandRegistrationDocName = name
		plot.LandRegistrationDocMime = mime
		plot.LandRegistrationDocSHA256 = digest
	}
	if in.LandOwnershipDoc != nil {
		name, mime, digest, _, err := validatePlotDocumentPayload(*in.LandOwnershipDoc)
		if err != nil {
			return LandPlot{}, err
		}
		plot.LandOwnershipDocName = name
		plot.LandOwnershipDocMime = mime
		plot.LandOwnershipDocSHA256 = digest
	}

	return plot, nil
}

func ApplyAutoVerificationIfDocumentsComplete(plot LandPlot, ownerID string, now time.Time) LandPlot {
	if plot.LandRegistrationDocName == "" || plot.LandOwnershipDocName == "" {
		return plot
	}
	note := fmt.Sprintf(
		"Verified via Land Registration (%s, sha256:%s) & Land Ownership (%s, sha256:%s)",
		plot.LandRegistrationDocName,
		plot.LandRegistrationDocSHA256,
		plot.LandOwnershipDocName,
		plot.LandOwnershipDocSHA256,
	)
	if len(note) > 1000 {
		note = note[:1000]
	}
	reviewedAt := now.UTC()
	plot.OwnershipStatus = "verified"
	plot.OwnershipReviewedBy = ownerID
	plot.OwnershipReviewedAt = &reviewedAt
	plot.OwnershipNotes = note
	plot.SuitabilityStatus = "approved"
	plot.SuitabilityReviewedBy = ownerID
	plot.SuitabilityReviewedAt = &reviewedAt
	plot.SuitabilityNotes = note
	return syncPlotVerification(plot, reviewedAt)
}

func ApplyPlotDetailsUpdate(plot LandPlot, ownerID string, in UpdatePlotDetailsInput, now time.Time) (LandPlot, error) {
	if !IsValidUUID(ownerID) {
		return LandPlot{}, ErrUnauthenticated
	}
	if plot.OwnerID != ownerID {
		return LandPlot{}, ForbiddenErrorf("Only the plot owner can edit land plot details.")
	}
	if !IsValidUUID(in.RegionID) {
		return LandPlot{}, ValidationErrorf("Select a valid agro-ecological region.")
	}
	title := cleanText(in.Title)
	if len(title) < 3 || len(title) > 120 {
		return LandPlot{}, ValidationErrorf("Plot title must be between 3 and 120 characters.")
	}
	location, line1, line2, city, postal := composePlotLocationAddress(
		in.LocationAddress, in.AddressLine1, in.AddressLine2, in.AddressCity, in.AddressPostalCode,
	)
	if len(location) < 3 || len(location) > 250 {
		return LandPlot{}, ValidationErrorf("Location address must be between 3 and 250 characters.")
	}
	placeID := cleanText(in.LocationPlaceID)
	if len(placeID) > 256 {
		return LandPlot{}, ValidationErrorf("Location place ID must be 256 characters or fewer.")
	}
	if in.Extent <= 0 || in.Extent > 100000 {
		return LandPlot{}, ValidationErrorf("Plot extent must be greater than 0 and at most 100,000.")
	}
	unit := strings.ToLower(strings.TrimSpace(in.ExtentUnit))
	if _, ok := validExtentUnits[unit]; !ok {
		return LandPlot{}, ValidationErrorf("Extent unit must be acres, hectares, or perches.")
	}
	soil := strings.ToLower(strings.TrimSpace(in.SoilType))
	if _, ok := validSoilTypes[soil]; !ok {
		return LandPlot{}, ValidationErrorf("Select a supported soil classification.")
	}
	irrigation := strings.ToLower(strings.TrimSpace(in.IrrigationSource))
	if _, ok := validIrrigationSources[irrigation]; !ok {
		return LandPlot{}, ValidationErrorf("Select a supported irrigation source.")
	}
	description := cleanText(in.Description)
	if len(description) > 1000 {
		return LandPlot{}, ValidationErrorf("Description must be 1,000 characters or fewer.")
	}
	if in.LeaseRateLKR < 0 || in.LeaseRateLKR > 1_000_000_000 {
		return LandPlot{}, ValidationErrorf("Lease rate must be zero or a positive amount.")
	}
	minMonths := in.MinLeaseMonths
	if minMonths == 0 {
		minMonths = plot.MinLeaseMonths
	}
	maxMonths := in.MaxLeaseMonths
	if maxMonths == 0 {
		maxMonths = plot.MaxLeaseMonths
	}
	if minMonths < 1 || minMonths > 120 || maxMonths < 1 || maxMonths > 120 || maxMonths < minMonths {
		return LandPlot{}, ValidationErrorf("Lease month range must be between 1 and 120 months with maximum >= minimum.")
	}

	plot.RegionID = strings.TrimSpace(in.RegionID)
	plot.Title = title
	plot.LocationAddress = location
	plot.AddressLine1 = line1
	plot.AddressLine2 = line2
	plot.AddressCity = city
	plot.AddressPostalCode = postal
	plot.LocationPlaceID = placeID
	plot.Extent = round2(in.Extent)
	plot.ExtentUnit = unit
	plot.SoilType = soil
	plot.IrrigationSource = irrigation
	plot.Description = description
	plot.LeaseRateLKR = round2(in.LeaseRateLKR)
	plot.MinLeaseMonths = minMonths
	plot.MaxLeaseMonths = maxMonths

	docsUpdated := false
	if in.LandRegistrationDoc != nil {
		name, mime, digest, _, err := validatePlotDocumentPayload(*in.LandRegistrationDoc)
		if err != nil {
			return LandPlot{}, err
		}
		plot.LandRegistrationDocName = name
		plot.LandRegistrationDocMime = mime
		plot.LandRegistrationDocSHA256 = digest
		docsUpdated = true
	}
	if in.LandOwnershipDoc != nil {
		name, mime, digest, _, err := validatePlotDocumentPayload(*in.LandOwnershipDoc)
		if err != nil {
			return LandPlot{}, err
		}
		plot.LandOwnershipDocName = name
		plot.LandOwnershipDocMime = mime
		plot.LandOwnershipDocSHA256 = digest
		docsUpdated = true
	}
	if docsUpdated && plot.LandRegistrationDocName != "" && plot.LandOwnershipDocName != "" {
		plot = ApplyAutoVerificationIfDocumentsComplete(plot, ownerID, now)
	}
	return plot, nil
}

func ApplyOwnershipVerification(plot LandPlot, officerID, decision, notes string, now time.Time) (LandPlot, error) {
	if !IsValidUUID(officerID) {
		return LandPlot{}, ErrUnauthenticated
	}
	if plot.OwnerID == officerID {
		return LandPlot{}, ForbiddenErrorf("Land Registry officers cannot verify ownership of their own plot.")
	}
	status := strings.ToLower(strings.TrimSpace(decision))
	if status != "verified" && status != "rejected" {
		return LandPlot{}, ValidationErrorf("Ownership decision must be verified or rejected.")
	}
	cleanedNotes := cleanText(notes)
	if len(cleanedNotes) > 1000 {
		return LandPlot{}, ValidationErrorf("Review notes must be 1,000 characters or fewer.")
	}
	if status == "rejected" && len(cleanedNotes) < 5 {
		return LandPlot{}, ValidationErrorf("Provide a reason of at least 5 characters when rejecting ownership.")
	}
	reviewedAt := now.UTC()
	plot.OwnershipStatus = status
	plot.OwnershipReviewedBy = officerID
	plot.OwnershipReviewedAt = &reviewedAt
	plot.OwnershipNotes = cleanedNotes
	plot = syncPlotVerification(plot, reviewedAt)
	return plot, nil
}

func ApplySuitabilityVerification(plot LandPlot, officerID, decision, notes string, now time.Time) (LandPlot, error) {
	if !IsValidUUID(officerID) {
		return LandPlot{}, ErrUnauthenticated
	}
	if plot.OwnerID == officerID {
		return LandPlot{}, ForbiddenErrorf("Environmental officers cannot evaluate suitability of their own plot.")
	}
	status := strings.ToLower(strings.TrimSpace(decision))
	if status != "approved" && status != "restricted" && status != "rejected" {
		return LandPlot{}, ValidationErrorf("Suitability decision must be approved, restricted, or rejected.")
	}
	cleanedNotes := cleanText(notes)
	if len(cleanedNotes) > 1000 {
		return LandPlot{}, ValidationErrorf("Environmental review notes must be 1,000 characters or fewer.")
	}
	if (status == "restricted" || status == "rejected") && len(cleanedNotes) < 5 {
		return LandPlot{}, ValidationErrorf("Provide environmental conditions or rejection details (at least 5 characters).")
	}
	reviewedAt := now.UTC()
	plot.SuitabilityStatus = status
	plot.SuitabilityReviewedBy = officerID
	plot.SuitabilityReviewedAt = &reviewedAt
	plot.SuitabilityNotes = cleanedNotes
	plot = syncPlotVerification(plot, reviewedAt)
	return plot, nil
}

const MaxLandDocumentBytes = 5 << 20 // 5 MB

var validLandDocumentMIMETypes = map[string]struct{}{
	"application/pdf": {},
	"image/jpeg":      {},
	"image/png":       {},
	"image/webp":      {},
}

var validLandDocumentTypes = map[string]string{
	"title_deed":        "Title Deed",
	"survey_plan":       "Survey Plan",
	"land_registration": "Land Registration Document",
	"land_ownership":    "Land Ownership Document",
}

type UploadPlotDocumentInput struct {
	DocumentType string
	FileName     string
	MimeType     string
	FileDataURL  string
}

func ApplyPlotDocumentVerification(plot LandPlot, ownerID string, in UploadPlotDocumentInput, now time.Time) (LandPlot, error) {
	if !IsValidUUID(ownerID) {
		return LandPlot{}, ErrUnauthenticated
	}
	if plot.OwnerID != ownerID {
		return LandPlot{}, ForbiddenErrorf("Only the plot owner can upload land verification documents.")
	}
	if plot.VerificationStatus == "verified" {
		return LandPlot{}, ConflictErrorf("This land plot is already verified.")
	}

	docTypeKey := strings.ToLower(strings.TrimSpace(in.DocumentType))
	if docTypeKey == "" {
		docTypeKey = "title_deed"
	}
	docTypeLabel, ok := validLandDocumentTypes[docTypeKey]
	if !ok {
		return LandPlot{}, ValidationErrorf("Document type must be title_deed or survey_plan.")
	}

	fileName, mimeType, shortDigest, sizeKB, err := validatePlotDocumentPayload(PlotDocumentUpload{
		FileName:    in.FileName,
		MimeType:    in.MimeType,
		FileDataURL: in.FileDataURL,
	})
	if err != nil {
		return LandPlot{}, err
	}

	note := fmt.Sprintf("Verified via uploaded %s (%s, %s, %.1f KB, sha256:%s)", docTypeLabel, fileName, mimeType, sizeKB, shortDigest)
	if len(note) > 1000 {
		note = note[:1000]
	}

	if docTypeKey == "land_registration" || docTypeKey == "survey_plan" {
		plot.LandRegistrationDocName = fileName
		plot.LandRegistrationDocMime = mimeType
		plot.LandRegistrationDocSHA256 = shortDigest
	} else {
		plot.LandOwnershipDocName = fileName
		plot.LandOwnershipDocMime = mimeType
		plot.LandOwnershipDocSHA256 = shortDigest
	}

	reviewedAt := now.UTC()
	plot.OwnershipStatus = "verified"
	plot.OwnershipReviewedBy = ownerID
	plot.OwnershipReviewedAt = &reviewedAt
	plot.OwnershipNotes = note
	plot.SuitabilityStatus = "approved"
	plot.SuitabilityReviewedBy = ownerID
	plot.SuitabilityReviewedAt = &reviewedAt
	plot.SuitabilityNotes = note
	plot = syncPlotVerification(plot, reviewedAt)
	return plot, nil
}

func syncPlotVerification(plot LandPlot, now time.Time) LandPlot {
	suitabilityClear := plot.SuitabilityStatus == "approved" || plot.SuitabilityStatus == "restricted"
	switch {
	case plot.OwnershipStatus == "rejected" || plot.SuitabilityStatus == "rejected":
		plot.VerificationStatus = "rejected"
		plot.VerifiedDate = nil
		plot.Availability = false
	case plot.OwnershipStatus == "verified" && suitabilityClear:
		plot.VerificationStatus = "verified"
		if plot.VerifiedDate == nil {
			verified := now.UTC()
			plot.VerifiedDate = &verified
		}
	case plot.OwnershipStatus == "verified" || suitabilityClear:
		plot.VerificationStatus = "partially_verified"
		plot.VerifiedDate = nil
		plot.Availability = false
	default:
		plot.VerificationStatus = "pending"
		plot.VerifiedDate = nil
		plot.Availability = false
	}
	return plot
}

type SetPlotAvailabilityInput struct {
	Available      bool
	LeaseRateLKR   float64
	MinLeaseMonths int
	MaxLeaseMonths int
}

func ApplyPlotAvailability(plot LandPlot, actorID string, in SetPlotAvailabilityInput) (LandPlot, error) {
	if plot.OwnerID != actorID {
		return LandPlot{}, ForbiddenErrorf("Only the plot owner can update lease availability.")
	}
	if in.Available && plot.VerificationStatus != "verified" {
		return LandPlot{}, ConflictErrorf("Plot must pass both Land Registry ownership and Environmental suitability verification before publishing for lease.")
	}
	if in.LeaseRateLKR < 0 || in.LeaseRateLKR > 1_000_000_000 {
		return LandPlot{}, ValidationErrorf("Lease rate must be zero or a positive amount.")
	}
	minMonths := in.MinLeaseMonths
	if minMonths == 0 {
		minMonths = plot.MinLeaseMonths
	}
	maxMonths := in.MaxLeaseMonths
	if maxMonths == 0 {
		maxMonths = plot.MaxLeaseMonths
	}
	if minMonths < 1 || minMonths > 120 || maxMonths < 1 || maxMonths > 120 || maxMonths < minMonths {
		return LandPlot{}, ValidationErrorf("Lease month range must be between 1 and 120 months with maximum >= minimum.")
	}
	plot.Availability = in.Available
	plot.LeaseRateLKR = round2(in.LeaseRateLKR)
	plot.MinLeaseMonths = minMonths
	plot.MaxLeaseMonths = maxMonths
	return plot, nil
}

type CreateAgreementInput struct {
	LandID                string
	AgreementType         string
	RequestedExtent       float64
	LeaseMonths           int
	StartDate             string
	ProposedCrop          string
	Description           string
	ProfitSharePercentage float64
	FixedAmountLKR        float64
}

func NewLandAgreement(farmerID string, plot LandPlot, in CreateAgreementInput) (LandAgreement, time.Time, time.Time, error) {
	if !IsValidUUID(farmerID) {
		return LandAgreement{}, time.Time{}, time.Time{}, ErrUnauthenticated
	}
	if plot.OwnerID == farmerID {
		return LandAgreement{}, time.Time{}, time.Time{}, ConflictErrorf("You cannot request a lease on a plot you already own.")
	}
	if plot.VerificationStatus != "verified" || !plot.Availability {
		return LandAgreement{}, time.Time{}, time.Time{}, ConflictErrorf("Selected plot is not verified and published for leasing.")
	}
	if in.RequestedExtent <= 0 || in.RequestedExtent > plot.Extent {
		return LandAgreement{}, time.Time{}, time.Time{}, ValidationErrorf("Requested extent must be greater than 0 and not exceed plot extent (%.2f %s).", plot.Extent, plot.ExtentUnit)
	}
	if in.LeaseMonths < plot.MinLeaseMonths || in.LeaseMonths > plot.MaxLeaseMonths {
		return LandAgreement{}, time.Time{}, time.Time{}, ValidationErrorf("Lease duration must be between %d and %d months for this plot.", plot.MinLeaseMonths, plot.MaxLeaseMonths)
	}
	start, err := ParseISODate(in.StartDate)
	if err != nil {
		return LandAgreement{}, time.Time{}, time.Time{}, ValidationErrorf("Enter a valid lease start date (YYYY-MM-DD).")
	}
	end := start.AddDate(0, in.LeaseMonths, 0)

	agreementType := strings.ToLower(strings.TrimSpace(in.AgreementType))
	fixed := round2(in.FixedAmountLKR)
	share := round2(in.ProfitSharePercentage)
	switch agreementType {
	case "fixed_lease":
		if fixed <= 0 {
			return LandAgreement{}, time.Time{}, time.Time{}, ValidationErrorf("Fixed lease agreements require a positive fixed lease amount.")
		}
		if share != 0 {
			return LandAgreement{}, time.Time{}, time.Time{}, ValidationErrorf("Fixed lease agreements must not specify a profit share percentage.")
		}
	case "profit_share":
		if share <= 0 || share > 100 {
			return LandAgreement{}, time.Time{}, time.Time{}, ValidationErrorf("Profit share agreements require a percentage between 0.01 and 100.")
		}
		if fixed != 0 {
			return LandAgreement{}, time.Time{}, time.Time{}, ValidationErrorf("Profit share agreements must not specify a fixed lease amount.")
		}
	case "hybrid":
		if fixed <= 0 || share <= 0 || share > 100 {
			return LandAgreement{}, time.Time{}, time.Time{}, ValidationErrorf("Hybrid agreements require both a positive fixed amount and a profit share percentage (0.01–100).")
		}
	default:
		return LandAgreement{}, time.Time{}, time.Time{}, ValidationErrorf("Agreement type must be fixed_lease, profit_share, or hybrid.")
	}

	proposedCrop := cleanText(in.ProposedCrop)
	if len(proposedCrop) < 2 || len(proposedCrop) > 80 {
		return LandAgreement{}, time.Time{}, time.Time{}, ValidationErrorf("Enter the proposed crop (2–80 characters).")
	}
	description := cleanText(in.Description)
	if len(description) > 1000 {
		return LandAgreement{}, time.Time{}, time.Time{}, ValidationErrorf("Lease proposal notes must be 1,000 characters or fewer.")
	}

	return LandAgreement{
		LandID:                plot.ID,
		FarmerID:              farmerID,
		AgreementType:         agreementType,
		RequestedExtent:       round2(in.RequestedExtent),
		LeaseMonths:           in.LeaseMonths,
		StartDate:             FormatISODate(start),
		EndDate:               FormatISODate(end),
		ProposedCrop:          proposedCrop,
		Description:           description,
		Status:                "pending",
		ProfitSharePercentage: share,
		FixedAmountLKR:        fixed,
	}, start, end, nil
}

func ApplyAgreementDecision(plot LandPlot, agreement LandAgreement, ownerID, decision, notes string, activeOverlappingExtent float64, now time.Time) (LandAgreement, error) {
	if plot.OwnerID != ownerID {
		return LandAgreement{}, ForbiddenErrorf("Only the plot owner can decide on a lease request.")
	}
	if agreement.Status != "pending" {
		return LandAgreement{}, ConflictErrorf("Only pending lease requests can be accepted or rejected.")
	}
	action := strings.ToLower(strings.TrimSpace(decision))
	cleanedNotes := cleanText(notes)
	if len(cleanedNotes) > 1000 {
		return LandAgreement{}, ValidationErrorf("Decision notes must be 1,000 characters or fewer.")
	}
	decidedAt := now.UTC()
	switch action {
	case "accept":
		if plot.VerificationStatus != "verified" || !plot.Availability {
			return LandAgreement{}, ConflictErrorf("Plot must remain verified and available before accepting a lease.")
		}
		if activeOverlappingExtent+agreement.RequestedExtent > plot.Extent+1e-6 {
			return LandAgreement{}, ConflictErrorf("Insufficient unallocated plot area during %s to %s.", agreement.StartDate, agreement.EndDate)
		}
		agreement.Status = "active"
		agreement.AgreedDate = FormatISODate(decidedAt)
		agreement.OwnerNotes = cleanedNotes
		agreement.DecidedAt = &decidedAt
		return agreement, nil
	case "reject":
		if len(cleanedNotes) < 5 {
			return LandAgreement{}, ValidationErrorf("Provide a reason (at least 5 characters) when rejecting a lease request.")
		}
		agreement.Status = "rejected"
		agreement.OwnerNotes = cleanedNotes
		agreement.DecidedAt = &decidedAt
		return agreement, nil
	default:
		return LandAgreement{}, ValidationErrorf("Agreement decision must be accept or reject.")
	}
}

func ApplyAgreementWithdrawal(agreement LandAgreement, farmerID string, now time.Time) (LandAgreement, error) {
	if agreement.FarmerID != farmerID {
		return LandAgreement{}, ForbiddenErrorf("Only the requesting farmer can withdraw this lease request.")
	}
	if agreement.Status != "pending" {
		return LandAgreement{}, ConflictErrorf("Only pending lease requests can be withdrawn.")
	}
	decidedAt := now.UTC()
	agreement.Status = "withdrawn"
	agreement.DecidedAt = &decidedAt
	return agreement, nil
}

type CreatePlanInput struct {
	LandID            string
	AgreementID       string
	Title             string
	Season            string
	CropProfileID     string
	SelectedCropName  string
	SelectedVariety   string
	PlantingStartDate string
	PlantingEndDate   string
	CultivableExtent  float64
	IrrigationPlan    string
	FertilizerPlan    string
	FarmerNotes       string
	SubmitForReview   bool
}

func ValidatePlanFields(
	farmerID string,
	plot LandPlot,
	agreement *LandAgreement,
	in CreatePlanInput,
	aiSuggestedCrop string,
	aiScore float64,
	expectedYieldKg float64,
) (CultivationPlan, error) {
	if !IsValidUUID(farmerID) {
		return CultivationPlan{}, ErrUnauthenticated
	}
	if plot.VerificationStatus != "verified" {
		return CultivationPlan{}, ConflictErrorf("Cultivation plans require a fully verified land plot.")
	}

	maxExtent := plot.Extent
	agreementID := strings.TrimSpace(in.AgreementID)
	start, err := ParseISODate(in.PlantingStartDate)
	if err != nil {
		return CultivationPlan{}, ValidationErrorf("Enter a valid planting window start date (YYYY-MM-DD).")
	}
	end, err := ParseISODate(in.PlantingEndDate)
	if err != nil {
		return CultivationPlan{}, ValidationErrorf("Enter a valid planting window end date (YYYY-MM-DD).")
	}
	if end.Before(start) {
		return CultivationPlan{}, ValidationErrorf("Planting end date must be on or after the planting start date.")
	}

	if plot.OwnerID != farmerID {
		if agreement == nil || agreementID == "" {
			return CultivationPlan{}, ForbiddenErrorf("An active lease agreement is required to plan cultivation on land you do not own.")
		}
	}
	if agreement != nil {
		if agreement.FarmerID != farmerID || agreement.LandID != plot.ID {
			return CultivationPlan{}, ForbiddenErrorf("Lease agreement does not match your account or the selected land plot.")
		}
		if agreement.Status != "active" {
			return CultivationPlan{}, ConflictErrorf("Lease agreement must be active before creating a cultivation plan.")
		}
		leaseStart, err1 := ParseISODate(agreement.StartDate)
		leaseEnd, err2 := ParseISODate(agreement.EndDate)
		if err1 == nil && err2 == nil && (start.Before(leaseStart) || end.After(leaseEnd)) {
			return CultivationPlan{}, ValidationErrorf("Planting window (%s to %s) must fall within the active lease period (%s to %s).",
				FormatISODate(start), FormatISODate(end), agreement.StartDate, agreement.EndDate)
		}
		maxExtent = agreement.RequestedExtent
	}

	if in.CultivableExtent <= 0 || in.CultivableExtent > maxExtent+1e-6 {
		return CultivationPlan{}, ValidationErrorf("Cultivable extent must be greater than 0 and within your authorized extent (%.2f %s).", maxExtent, plot.ExtentUnit)
	}
	title := cleanText(in.Title)
	if len(title) < 3 || len(title) > 120 {
		return CultivationPlan{}, ValidationErrorf("Plan title must be between 3 and 120 characters.")
	}
	season := strings.TrimSpace(in.Season)
	if _, ok := validSeasons[season]; !ok {
		return CultivationPlan{}, ValidationErrorf("Season must be Maha, Yala, Inter-Season, or All-Year.")
	}
	cropName := cleanText(in.SelectedCropName)
	if len(cropName) < 2 || len(cropName) > 80 {
		return CultivationPlan{}, ValidationErrorf("Selected crop name must be between 2 and 80 characters.")
	}
	variety := cleanText(in.SelectedVariety)
	if len(variety) < 2 || len(variety) > 80 {
		return CultivationPlan{}, ValidationErrorf("Selected crop variety must be between 2 and 80 characters.")
	}
	cropProfileID := strings.TrimSpace(in.CropProfileID)
	if cropProfileID != "" && !IsValidUUID(cropProfileID) {
		return CultivationPlan{}, ValidationErrorf("Crop profile ID must be a valid UUID when provided.")
	}
	irrigationPlan := cleanText(in.IrrigationPlan)
	fertilizerPlan := cleanText(in.FertilizerPlan)
	farmerNotes := cleanText(in.FarmerNotes)
	if len(irrigationPlan) > 600 || len(fertilizerPlan) > 600 || len(farmerNotes) > 1000 {
		return CultivationPlan{}, ValidationErrorf("Irrigation plan, fertilizer plan, or notes exceed maximum length.")
	}

	status := "draft"
	if in.SubmitForReview {
		status = "submitted"
	}

	return CultivationPlan{
		LandID:                plot.ID,
		FarmerID:              farmerID,
		AgreementID:           agreementID,
		Title:                 title,
		Season:                season,
		CropProfileID:         cropProfileID,
		SelectedCropName:      cropName,
		SelectedVariety:       variety,
		AISuggestedCrop:       aiSuggestedCrop,
		AIRecommendationScore: round2(aiScore),
		PlantingStartDate:     FormatISODate(start),
		PlantingEndDate:       FormatISODate(end),
		CultivableExtent:      round2(in.CultivableExtent),
		ExpectedYieldKg:       round2(expectedYieldKg),
		IrrigationPlan:        irrigationPlan,
		FertilizerPlan:        fertilizerPlan,
		FarmerNotes:           farmerNotes,
		ApprovalStatus:        status,
		RevisionNumber:        1,
	}, nil
}

func ApplyPlanReview(plan CultivationPlan, officerID, decision, notes string, now time.Time) (CultivationPlan, error) {
	if !IsValidUUID(officerID) {
		return CultivationPlan{}, ErrUnauthenticated
	}
	if plan.FarmerID == officerID {
		return CultivationPlan{}, ForbiddenErrorf("Agriculture officers cannot review or approve their own cultivation plan.")
	}
	if plan.ApprovalStatus != "submitted" && plan.ApprovalStatus != "pending" {
		return CultivationPlan{}, ConflictErrorf("Only submitted cultivation plans can be reviewed by an Agriculture Officer.")
	}
	action := strings.ToLower(strings.TrimSpace(decision))
	cleanedNotes := cleanText(notes)
	if len(cleanedNotes) > 1000 {
		return CultivationPlan{}, ValidationErrorf("Officer review notes must be 1,000 characters or fewer.")
	}
	reviewedAt := now.UTC()
	switch action {
	case "approve":
		plan.ApprovalStatus = "approved"
		plan.ApprovedDate = FormatISODate(reviewedAt)
		plan.ReviewedBy = officerID
		plan.ReviewedAt = &reviewedAt
		plan.OfficerNotes = cleanedNotes
		return plan, nil
	case "request_revision":
		if len(cleanedNotes) < 5 {
			return CultivationPlan{}, ValidationErrorf("Provide revision instructions (at least 5 characters) when requesting changes.")
		}
		plan.ApprovalStatus = "revision_requested"
		plan.ReviewedBy = officerID
		plan.ReviewedAt = &reviewedAt
		plan.OfficerNotes = cleanedNotes
		return plan, nil
	case "reject":
		if len(cleanedNotes) < 5 {
			return CultivationPlan{}, ValidationErrorf("Provide a rejection reason (at least 5 characters) when rejecting a plan.")
		}
		plan.ApprovalStatus = "rejected"
		plan.ReviewedBy = officerID
		plan.ReviewedAt = &reviewedAt
		plan.OfficerNotes = cleanedNotes
		return plan, nil
	default:
		return CultivationPlan{}, ValidationErrorf("Review decision must be approve, request_revision, or reject.")
	}
}

type CreateCropInput struct {
	PlanID        string
	CropProfileID string
	CropName      string
	Variety       string
	PlantedExtent float64
	PlantedDate   string
	DaysToHarvest int
}

func NewCrop(actorID string, plan CultivationPlan, alreadyPlantedExtent float64, in CreateCropInput, now time.Time) (Crop, error) {
	if plan.FarmerID != actorID {
		return Crop{}, ForbiddenErrorf("Only the cultivation plan farmer can register planted crops.")
	}
	if plan.ApprovalStatus != "approved" {
		return Crop{}, ConflictErrorf("Crops can only be planted under an Agriculture Officer-approved cultivation plan.")
	}
	if in.PlantedExtent <= 0 || alreadyPlantedExtent+in.PlantedExtent > plan.CultivableExtent+1e-6 {
		return Crop{}, ValidationErrorf("Planted extent exceeds the approved cultivable extent (%.2f remaining).",
			maxFloat(0, plan.CultivableExtent-alreadyPlantedExtent))
	}
	planted, err := ParseISODate(in.PlantedDate)
	if err != nil {
		return Crop{}, ValidationErrorf("Enter a valid planted date (YYYY-MM-DD).")
	}
	days := in.DaysToHarvest
	if days < 14 || days > 730 {
		return Crop{}, ValidationErrorf("Days to harvest must be between 14 and 730 days.")
	}
	cropName := cleanText(in.CropName)
	if cropName == "" {
		cropName = plan.SelectedCropName
	}
	variety := cleanText(in.Variety)
	if variety == "" {
		variety = plan.SelectedVariety
	}
	if len(cropName) < 2 || len(cropName) > 80 || len(variety) < 2 || len(variety) > 80 {
		return Crop{}, ValidationErrorf("Crop name and variety must each be between 2 and 80 characters.")
	}
	cropProfileID := strings.TrimSpace(in.CropProfileID)
	if cropProfileID == "" {
		cropProfileID = plan.CropProfileID
	}
	if cropProfileID != "" && !IsValidUUID(cropProfileID) {
		return Crop{}, ValidationErrorf("Crop profile ID must be a valid UUID.")
	}

	ratio := 1.0
	if plan.CultivableExtent > 0 {
		ratio = in.PlantedExtent / plan.CultivableExtent
	}
	basePredicted := round2(plan.ExpectedYieldKg * ratio)
	expectedHarvest := planted.AddDate(0, 0, days)

	crop := Crop{
		PlanID:              plan.ID,
		CropProfileID:       cropProfileID,
		CropName:            cropName,
		Variety:             variety,
		PlantedExtent:       round2(in.PlantedExtent),
		PlantedDate:         FormatISODate(planted),
		DaysToHarvest:       days,
		ExpectedHarvestDate: FormatISODate(expectedHarvest),
		PredictedYieldKg:    basePredicted,
		GrowthStage:         "germination",
		HealthStatus:        "healthy",
	}
	crop = RefreshCropAlert(crop, nil, now)
	return crop, nil
}

type RecordHarvestInput struct {
	BatchReference string
	HarvestDate    string
	ActualQtyKg    float64
	LossQtyKg      float64
	SurplusQtyKg   *float64
	QualityGrade   string
	HarvestStatus  string
	Unit           string
	Notes          string
}

func NewHarvest(actorID string, crop Crop, in RecordHarvestInput, now time.Time) (Harvest, Crop, error) {
	if !IsValidUUID(actorID) {
		return Harvest{}, Crop{}, ErrUnauthenticated
	}
	if crop.GrowthStage == "harvested" {
		return Harvest{}, Crop{}, ConflictErrorf("This crop has already completed final harvest.")
	}
	batchRef := cleanText(in.BatchReference)
	if len(batchRef) < 3 || len(batchRef) > 64 {
		return Harvest{}, Crop{}, ValidationErrorf("Batch reference must be between 3 and 64 characters.")
	}
	harvestDate, err := ParseISODate(in.HarvestDate)
	if err != nil {
		return Harvest{}, Crop{}, ValidationErrorf("Enter a valid harvest date (YYYY-MM-DD).")
	}
	plantedDate, err := ParseISODate(crop.PlantedDate)
	if err == nil && harvestDate.Before(plantedDate) {
		return Harvest{}, Crop{}, ValidationErrorf("Harvest date (%s) cannot precede the crop planted date (%s).",
			FormatISODate(harvestDate), crop.PlantedDate)
	}
	if in.ActualQtyKg <= 0 || in.ActualQtyKg > 10_000_000 {
		return Harvest{}, Crop{}, ValidationErrorf("Actual harvested quantity must be greater than 0.")
	}
	if in.LossQtyKg < 0 || in.LossQtyKg > in.ActualQtyKg {
		return Harvest{}, Crop{}, ValidationErrorf("Post-harvest loss must be between 0 and the harvested quantity.")
	}
	grade := strings.ToUpper(strings.TrimSpace(in.QualityGrade))
	if grade != "A" && grade != "B" && grade != "C" && grade != "REJECTED" {
		return Harvest{}, Crop{}, ValidationErrorf("Quality grade must be A, B, C, or rejected.")
	}
	if grade == "REJECTED" {
		grade = "rejected"
	}
	status := strings.ToLower(strings.TrimSpace(in.HarvestStatus))
	if status != "partial" && status != "completed" {
		return Harvest{}, Crop{}, ValidationErrorf("Harvest status must be partial or completed.")
	}
	unit := strings.ToLower(strings.TrimSpace(in.Unit))
	if unit == "" {
		unit = "kg"
	}
	if unit != "kg" && unit != "mt" {
		return Harvest{}, Crop{}, ValidationErrorf("Harvest unit must be kg or mt.")
	}
	actualKg := in.ActualQtyKg
	lossKg := in.LossQtyKg
	if unit == "mt" {
		actualKg *= 1000
		lossKg *= 1000
	}
	var surplusKg float64
	if in.SurplusQtyKg != nil {
		s := *in.SurplusQtyKg
		if unit == "mt" {
			s *= 1000
		}
		if s < 0 || s > actualKg-lossKg+1e-6 {
			return Harvest{}, Crop{}, ValidationErrorf("Surplus quantity must be between 0 and net usable harvest.")
		}
		surplusKg = round2(s)
	} else {
		surplusKg = round2(maxFloat(0, (actualKg-lossKg)-crop.PredictedYieldKg))
	}
	notes := cleanText(in.Notes)
	if len(notes) > 1000 {
		return Harvest{}, Crop{}, ValidationErrorf("Harvest notes must be 1,000 characters or fewer.")
	}

	harvest := Harvest{
		CropID:         crop.ID,
		RecordedBy:     actorID,
		BatchReference: batchRef,
		PredictedQtyKg: round2(crop.PredictedYieldKg),
		ActualQtyKg:    round2(actualKg),
		LossQtyKg:      round2(lossKg),
		HarvestDate:    FormatISODate(harvestDate),
		QualityGrade:   grade,
		SurplusQtyKg:   surplusKg,
		HarvestStatus:  status,
		Unit:           "kg",
		Notes:          notes,
	}

	if status == "completed" {
		crop.GrowthStage = "harvested"
		crop.AlertLevel = "none"
		crop.AlertMessage = fmt.Sprintf("Harvest completed (%s · %.0f kg grade %s).", batchRef, round2(actualKg), grade)
	} else {
		crop.GrowthStage = "harvest_ready"
		crop = RefreshCropAlert(crop, nil, now)
	}

	return harvest, crop, nil
}

func ParseISODate(raw string) (time.Time, error) {
	trimmed := strings.TrimSpace(raw)
	if len(trimmed) != 10 {
		return time.Time{}, errors.New("invalid date length")
	}
	t, err := time.Parse("2006-01-02", trimmed)
	if err != nil || t.Format("2006-01-02") != trimmed {
		return time.Time{}, errors.New("invalid ISO date")
	}
	return t.UTC(), nil
}

func FormatISODate(t time.Time) string {
	return t.UTC().Format("2006-01-02")
}

func cleanText(raw string) string {
	return strings.Join(strings.Fields(strings.TrimSpace(raw)), " ")
}

func round2(v float64) float64 {
	return float64(int64(v*100+0.5)) / 100
}

func maxFloat(a, b float64) float64 {
	if a > b {
		return a
	}
	return b
}
