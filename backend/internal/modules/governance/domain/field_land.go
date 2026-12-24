package domain

import (
	"fmt"
	"regexp"
	"strings"
	"time"
)

var fieldLandUUIDPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

func IsValidUUID(raw string) bool {
	return fieldLandUUIDPattern.MatchString(strings.TrimSpace(raw))
}

type AgricultureOfficerOverview struct {
	AssignedFarmers      int64 `json:"assignedFarmers"`
	AwaitingVerification int64 `json:"awaitingVerification"`
	ActiveCultivations   int64 `json:"activeCultivations"`
	UpcomingInspections  int64 `json:"upcomingInspections"`
	ReportedCropDiseases int64 `json:"reportedCropDiseases"`
	PendingRequests      int64 `json:"pendingRequests"`
	PendingPlanReviews   int64 `json:"pendingPlanReviews"`
}

type FarmerVerification struct {
	ID                 string     `json:"id"`
	FarmerUserID       string     `json:"farmerUserId"`
	FarmerName         string     `json:"farmerName"`
	NICOrRegNo         string     `json:"nicOrRegNo"`
	District           string     `json:"district"`
	Division           string     `json:"division"`
	AssignedArea       string     `json:"assignedArea"`
	DocumentType       string     `json:"documentType"`
	DocumentRef        string     `json:"documentRef"`
	VerificationStatus string     `json:"verificationStatus"`
	OfficerNotes       string     `json:"officerNotes"`
	ReviewedBy         string     `json:"reviewedBy,omitempty"`
	ReviewedByName     string     `json:"reviewedByName,omitempty"`
	ReviewedAt         *time.Time `json:"reviewedAt,omitempty"`
	CreatedAt          time.Time  `json:"createdAt"`
	UpdatedAt          time.Time  `json:"updatedAt"`
}

type UpdateFarmerVerificationInput struct {
	VerificationStatus string
	District           string
	Division           string
	AssignedArea       string
	OfficerNotes       string
}

func (in UpdateFarmerVerificationInput) Validate() (UpdateFarmerVerificationInput, error) {
	status := strings.ToLower(strings.TrimSpace(in.VerificationStatus))
	switch status {
	case "pending", "verified", "rejected", "info_requested":
	default:
		return UpdateFarmerVerificationInput{}, fmt.Errorf("%w: verificationStatus must be pending, verified, rejected, or info_requested", ErrGovernanceInvalidInput)
	}
	notes := strings.TrimSpace(in.OfficerNotes)
	if (status == "rejected" || status == "info_requested") && len(notes) < 5 {
		return UpdateFarmerVerificationInput{}, fmt.Errorf("%w: officerNotes (at least 5 characters) are required when rejecting or requesting info", ErrGovernanceInvalidInput)
	}
	if len(notes) > 1000 {
		return UpdateFarmerVerificationInput{}, fmt.Errorf("%w: officerNotes must be 1000 characters or fewer", ErrGovernanceInvalidInput)
	}
	return UpdateFarmerVerificationInput{
		VerificationStatus: status,
		District:           strings.TrimSpace(in.District),
		Division:           strings.TrimSpace(in.Division),
		AssignedArea:       strings.TrimSpace(in.AssignedArea),
		OfficerNotes:       notes,
	}, nil
}

type FieldInspection struct {
	ID                string     `json:"id"`
	PlotID            string     `json:"plotId,omitempty"`
	CultivationPlanID string     `json:"cultivationPlanId,omitempty"`
	FarmerUserID      string     `json:"farmerUserId,omitempty"`
	PlotLabel         string     `json:"plotLabel"`
	District          string     `json:"district"`
	InspectionType    string     `json:"inspectionType"`
	ScheduledDate     string     `json:"scheduledDate"`
	CompletedAt       *time.Time `json:"completedAt,omitempty"`
	InspectionStatus  string     `json:"inspectionStatus"`
	Findings          string     `json:"findings"`
	EvidenceRefs      []string   `json:"evidenceRefs"`
	InspectorID       string     `json:"inspectorId"`
	InspectorName     string     `json:"inspectorName,omitempty"`
	CreatedAt         time.Time  `json:"createdAt"`
	UpdatedAt         time.Time  `json:"updatedAt"`
}

type CreateFieldInspectionInput struct {
	PlotID            string
	CultivationPlanID string
	FarmerUserID      string
	PlotLabel         string
	District          string
	InspectionType    string
	ScheduledDate     string
	Findings          string
	EvidenceRefs      []string
}

func (in CreateFieldInspectionInput) Validate() (CreateFieldInspectionInput, error) {
	plotLabel := strings.TrimSpace(in.PlotLabel)
	district := strings.TrimSpace(in.District)
	if plotLabel == "" {
		return CreateFieldInspectionInput{}, fmt.Errorf("%w: plotLabel is required", ErrGovernanceInvalidInput)
	}
	if district == "" {
		return CreateFieldInspectionInput{}, fmt.Errorf("%w: district is required", ErrGovernanceInvalidInput)
	}
	inspType := strings.ToLower(strings.TrimSpace(in.InspectionType))
	if inspType == "" {
		inspType = "cultivation_check"
	}
	switch inspType {
	case "land_verification", "cultivation_check", "disease_followup", "phi_compliance":
	default:
		return CreateFieldInspectionInput{}, fmt.Errorf("%w: invalid inspectionType", ErrGovernanceInvalidInput)
	}
	sched := strings.TrimSpace(in.ScheduledDate)
	if _, err := time.Parse("2006-01-02", sched); err != nil {
		return CreateFieldInspectionInput{}, fmt.Errorf("%w: scheduledDate must be YYYY-MM-DD", ErrGovernanceInvalidInput)
	}
	if strings.TrimSpace(in.PlotID) != "" && !IsValidUUID(in.PlotID) {
		return CreateFieldInspectionInput{}, fmt.Errorf("%w: plotId must be a valid UUID", ErrGovernanceInvalidInput)
	}
	if strings.TrimSpace(in.CultivationPlanID) != "" && !IsValidUUID(in.CultivationPlanID) {
		return CreateFieldInspectionInput{}, fmt.Errorf("%w: cultivationPlanId must be a valid UUID", ErrGovernanceInvalidInput)
	}
	if strings.TrimSpace(in.FarmerUserID) != "" && !IsValidUUID(in.FarmerUserID) {
		return CreateFieldInspectionInput{}, fmt.Errorf("%w: farmerUserId must be a valid UUID", ErrGovernanceInvalidInput)
	}
	cleanedEvidence := make([]string, 0, len(in.EvidenceRefs))
	for _, ref := range in.EvidenceRefs {
		trimmed := strings.TrimSpace(ref)
		if trimmed != "" {
			cleanedEvidence = append(cleanedEvidence, trimmed)
		}
	}
	return CreateFieldInspectionInput{
		PlotID:            strings.TrimSpace(in.PlotID),
		CultivationPlanID: strings.TrimSpace(in.CultivationPlanID),
		FarmerUserID:      strings.TrimSpace(in.FarmerUserID),
		PlotLabel:         plotLabel,
		District:          district,
		InspectionType:    inspType,
		ScheduledDate:     sched,
		Findings:          strings.TrimSpace(in.Findings),
		EvidenceRefs:      cleanedEvidence,
	}, nil
}

type UpdateFieldInspectionInput struct {
	InspectionStatus string
	ScheduledDate    string
	Findings         string
	EvidenceRefs     []string
}

func (in UpdateFieldInspectionInput) Validate() (UpdateFieldInspectionInput, error) {
	status := strings.ToLower(strings.TrimSpace(in.InspectionStatus))
	switch status {
	case "scheduled", "completed", "cancelled":
	default:
		return UpdateFieldInspectionInput{}, fmt.Errorf("%w: inspectionStatus must be scheduled, completed, or cancelled", ErrGovernanceInvalidInput)
	}
	sched := strings.TrimSpace(in.ScheduledDate)
	if sched != "" {
		if _, err := time.Parse("2006-01-02", sched); err != nil {
			return UpdateFieldInspectionInput{}, fmt.Errorf("%w: scheduledDate must be YYYY-MM-DD", ErrGovernanceInvalidInput)
		}
	}
	findings := strings.TrimSpace(in.Findings)
	if status == "completed" && len(findings) < 5 {
		return UpdateFieldInspectionInput{}, fmt.Errorf("%w: findings (at least 5 characters) are required to complete an inspection", ErrGovernanceInvalidInput)
	}
	cleanedEvidence := make([]string, 0, len(in.EvidenceRefs))
	for _, ref := range in.EvidenceRefs {
		trimmed := strings.TrimSpace(ref)
		if trimmed != "" {
			cleanedEvidence = append(cleanedEvidence, trimmed)
		}
	}
	return UpdateFieldInspectionInput{
		InspectionStatus: status,
		ScheduledDate:    sched,
		Findings:         findings,
		EvidenceRefs:     cleanedEvidence,
	}, nil
}

type AssistanceRequest struct {
	ID                string     `json:"id"`
	FarmerUserID      string     `json:"farmerUserId"`
	FarmerName        string     `json:"farmerName"`
	District          string     `json:"district"`
	AssistanceType    string     `json:"assistanceType"`
	CropType          string     `json:"cropType"`
	RequestedQty      float64    `json:"requestedQty"`
	Unit              string     `json:"unit"`
	EstimatedValueLKR float64    `json:"estimatedValueLkr"`
	RequestStatus     string     `json:"requestStatus"`
	Justification     string     `json:"justification"`
	DecisionNotes     string     `json:"decisionNotes"`
	ReviewedBy        string     `json:"reviewedBy,omitempty"`
	ReviewedByName    string     `json:"reviewedByName,omitempty"`
	ReviewedAt        *time.Time `json:"reviewedAt,omitempty"`
	CreatedAt         time.Time  `json:"createdAt"`
	UpdatedAt         time.Time  `json:"updatedAt"`
}

type UpdateAssistanceRequestInput struct {
	RequestStatus string
	DecisionNotes string
}

func (in UpdateAssistanceRequestInput) Validate() (UpdateAssistanceRequestInput, error) {
	status := strings.ToLower(strings.TrimSpace(in.RequestStatus))
	switch status {
	case "pending", "approved", "disbursed", "rejected":
	default:
		return UpdateAssistanceRequestInput{}, fmt.Errorf("%w: requestStatus must be pending, approved, disbursed, or rejected", ErrGovernanceInvalidInput)
	}
	notes := strings.TrimSpace(in.DecisionNotes)
	if status == "rejected" && len(notes) < 5 {
		return UpdateAssistanceRequestInput{}, fmt.Errorf("%w: decisionNotes (at least 5 characters) are required when rejecting assistance", ErrGovernanceInvalidInput)
	}
	if len(notes) > 1000 {
		return UpdateAssistanceRequestInput{}, fmt.Errorf("%w: decisionNotes must be 1000 characters or fewer", ErrGovernanceInvalidInput)
	}
	return UpdateAssistanceRequestInput{
		RequestStatus: status,
		DecisionNotes: notes,
	}, nil
}

type DistrictReportRow struct {
	District              string  `json:"district"`
	VerifiedFarmers       int64   `json:"verifiedFarmers"`
	PendingFarmers        int64   `json:"pendingFarmers"`
	RegisteredPlots       int64   `json:"registeredPlots"`
	VerifiedPlots         int64   `json:"verifiedPlots"`
	ActiveCultivations    int64   `json:"activeCultivations"`
	ReportedDiseases      int64   `json:"reportedDiseases"`
	CompletedInspections  int64   `json:"completedInspections"`
	ApprovedAssistanceLKR float64 `json:"approvedAssistanceLkr"`
}

type LandRegistryOverview struct {
	PendingVerifications       int64 `json:"pendingVerifications"`
	VerifiedLands              int64 `json:"verifiedLands"`
	RejectedLands              int64 `json:"rejectedLands"`
	InfoRequestedVerifications int64 `json:"infoRequestedVerifications"`
	PendingTransfers           int64 `json:"pendingTransfers"`
	ActiveDisputes             int64 `json:"activeDisputes"`
}

type LandVerificationRecord struct {
	ID                string    `json:"id"`
	PlotID            string    `json:"plotId"`
	PlotLabel         string    `json:"plotLabel"`
	OwnerUserID       string    `json:"ownerUserId,omitempty"`
	OwnerName         string    `json:"ownerName"`
	District          string    `json:"district"`
	DeedNumber        string    `json:"deedNumber"`
	ExtentAcres       float64   `json:"extentAcres"`
	BoundaryVerified  bool      `json:"boundaryVerified"`
	DecisionStatus    string    `json:"decisionStatus"`
	RegistryReference string    `json:"registryReference"`
	OfficerNotes      string    `json:"officerNotes"`
	VerifiedBy        string    `json:"verifiedBy,omitempty"`
	VerifiedByName    string    `json:"verifiedByName,omitempty"`
	VerifiedAt        time.Time `json:"verifiedAt"`
}

type RecordLandVerificationInput struct {
	PlotID           string
	PlotLabel        string
	OwnerUserID      string
	OwnerName        string
	District         string
	DeedNumber       string
	ExtentAcres      float64
	BoundaryVerified bool
	DecisionStatus   string
	OfficerNotes     string
}

func (in RecordLandVerificationInput) Validate() (RecordLandVerificationInput, error) {
	if !IsValidUUID(in.PlotID) {
		return RecordLandVerificationInput{}, fmt.Errorf("%w: plotId must be a valid UUID", ErrGovernanceInvalidInput)
	}
	if strings.TrimSpace(in.OwnerUserID) != "" && !IsValidUUID(in.OwnerUserID) {
		return RecordLandVerificationInput{}, fmt.Errorf("%w: ownerUserId must be a valid UUID", ErrGovernanceInvalidInput)
	}
	deed := strings.TrimSpace(in.DeedNumber)
	if deed == "" {
		return RecordLandVerificationInput{}, fmt.Errorf("%w: deedNumber is required", ErrGovernanceInvalidInput)
	}
	if in.ExtentAcres < 0 {
		return RecordLandVerificationInput{}, fmt.Errorf("%w: extentAcres must be zero or positive", ErrGovernanceInvalidInput)
	}
	status := strings.ToLower(strings.TrimSpace(in.DecisionStatus))
	switch status {
	case "verified", "rejected", "info_requested":
	default:
		return RecordLandVerificationInput{}, fmt.Errorf("%w: decisionStatus must be verified, rejected, or info_requested", ErrGovernanceInvalidInput)
	}
	notes := strings.TrimSpace(in.OfficerNotes)
	if (status == "rejected" || status == "info_requested") && len(notes) < 5 {
		return RecordLandVerificationInput{}, fmt.Errorf("%w: officerNotes (at least 5 characters) are required when rejecting or requesting info", ErrGovernanceInvalidInput)
	}
	if status == "verified" && !in.BoundaryVerified {
		return RecordLandVerificationInput{}, fmt.Errorf("%w: boundaryVerified must be confirmed before marking a deed verified", ErrGovernanceInvalidInput)
	}
	return RecordLandVerificationInput{
		PlotID:           strings.TrimSpace(in.PlotID),
		PlotLabel:        strings.TrimSpace(in.PlotLabel),
		OwnerUserID:      strings.TrimSpace(in.OwnerUserID),
		OwnerName:        strings.TrimSpace(in.OwnerName),
		District:         strings.TrimSpace(in.District),
		DeedNumber:       deed,
		ExtentAcres:      in.ExtentAcres,
		BoundaryVerified: in.BoundaryVerified,
		DecisionStatus:   status,
		OfficerNotes:     notes,
	}, nil
}

type LandOwnershipTransfer struct {
	ID             string     `json:"id"`
	PlotID         string     `json:"plotId"`
	PlotLabel      string     `json:"plotLabel"`
	DeedNumber     string     `json:"deedNumber"`
	District       string     `json:"district"`
	FromOwnerName  string     `json:"fromOwnerName"`
	ToOwnerName    string     `json:"toOwnerName"`
	TransferType   string     `json:"transferType"`
	TransferStatus string     `json:"transferStatus"`
	DisputeFlag    bool       `json:"disputeFlag"`
	DisputeSummary string     `json:"disputeSummary"`
	OfficerNotes   string     `json:"officerNotes"`
	ReviewedBy     string     `json:"reviewedBy,omitempty"`
	ReviewedByName string     `json:"reviewedByName,omitempty"`
	ReviewedAt     *time.Time `json:"reviewedAt,omitempty"`
	CreatedAt      time.Time  `json:"createdAt"`
	UpdatedAt      time.Time  `json:"updatedAt"`
}

type UpdateLandTransferInput struct {
	TransferStatus string
	DisputeFlag    bool
	DisputeSummary string
	OfficerNotes   string
}

func (in UpdateLandTransferInput) Validate() (UpdateLandTransferInput, error) {
	status := strings.ToLower(strings.TrimSpace(in.TransferStatus))
	switch status {
	case "pending", "approved", "rejected", "info_requested":
	default:
		return UpdateLandTransferInput{}, fmt.Errorf("%w: transferStatus must be pending, approved, rejected, or info_requested", ErrGovernanceInvalidInput)
	}
	notes := strings.TrimSpace(in.OfficerNotes)
	if (status == "rejected" || status == "info_requested") && len(notes) < 5 {
		return UpdateLandTransferInput{}, fmt.Errorf("%w: officerNotes (at least 5 characters) are required when rejecting or requesting info", ErrGovernanceInvalidInput)
	}
	disputeSummary := strings.TrimSpace(in.DisputeSummary)
	if in.DisputeFlag && len(disputeSummary) < 5 {
		return UpdateLandTransferInput{}, fmt.Errorf("%w: disputeSummary is required when flagging a dispute", ErrGovernanceInvalidInput)
	}
	if status == "approved" && in.DisputeFlag {
		return UpdateLandTransferInput{}, fmt.Errorf("%w: cannot approve an ownership transfer while an active dispute is flagged", ErrGovernanceInvalidInput)
	}
	return UpdateLandTransferInput{
		TransferStatus: status,
		DisputeFlag:    in.DisputeFlag,
		DisputeSummary: disputeSummary,
		OfficerNotes:   notes,
	}, nil
}
