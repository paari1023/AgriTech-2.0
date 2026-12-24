package domain

import (
	"fmt"
	"strings"
	"time"
)

// ============================================================================
// Environmental Officer Domain (AGR-20)
// ============================================================================

type EnvironmentalOverview struct {
	PendingInspections  int64   `json:"pendingInspections"`
	ComplianceRatePct   float64 `json:"complianceRatePct"`
	ReportedViolations  int64   `json:"reportedViolations"`
	PendingPermits      int64   `json:"pendingPermits"`
	ActiveComplaints    int64   `json:"activeComplaints"`
	ExceededMonitorLogs int64   `json:"exceededMonitorLogs"`
}

type EnvironmentalPermit struct {
	ID                string     `json:"id"`
	PlotID            string     `json:"plotId,omitempty"`
	ApplicantUserID   string     `json:"applicantUserId,omitempty"`
	ApplicantName     string     `json:"applicantName"`
	PlotLabel         string     `json:"plotLabel"`
	District          string     `json:"district"`
	PermitType        string     `json:"permitType"`
	PermitReference   string     `json:"permitReference"`
	PermitStatus      string     `json:"permitStatus"`
	ConditionsSummary string     `json:"conditionsSummary"`
	OfficerNotes      string     `json:"officerNotes"`
	ReviewedBy        string     `json:"reviewedBy,omitempty"`
	ReviewedByName    string     `json:"reviewedByName,omitempty"`
	ReviewedAt        *time.Time `json:"reviewedAt,omitempty"`
	ValidUntil        string     `json:"validUntil,omitempty"`
	CreatedAt         time.Time  `json:"createdAt"`
	UpdatedAt         time.Time  `json:"updatedAt"`
}

type UpdateEnvironmentalPermitInput struct {
	PermitStatus      string
	ConditionsSummary string
	OfficerNotes      string
	ValidUntil        string
}

func (in UpdateEnvironmentalPermitInput) Validate() (UpdateEnvironmentalPermitInput, error) {
	status := strings.ToLower(strings.TrimSpace(in.PermitStatus))
	switch status {
	case "pending", "approved", "rejected", "info_requested":
	default:
		return UpdateEnvironmentalPermitInput{}, fmt.Errorf("%w: permitStatus must be pending, approved, rejected, or info_requested", ErrGovernanceInvalidInput)
	}
	notes := strings.TrimSpace(in.OfficerNotes)
	if (status == "rejected" || status == "info_requested") && len(notes) < 5 {
		return UpdateEnvironmentalPermitInput{}, fmt.Errorf("%w: officerNotes (at least 5 characters) are required when rejecting or requesting info", ErrGovernanceInvalidInput)
	}
	validUntil := strings.TrimSpace(in.ValidUntil)
	if validUntil != "" {
		if _, err := time.Parse("2006-01-02", validUntil); err != nil {
			return UpdateEnvironmentalPermitInput{}, fmt.Errorf("%w: validUntil must be YYYY-MM-DD", ErrGovernanceInvalidInput)
		}
	}
	return UpdateEnvironmentalPermitInput{
		PermitStatus:      status,
		ConditionsSummary: strings.TrimSpace(in.ConditionsSummary),
		OfficerNotes:      notes,
		ValidUntil:        validUntil,
	}, nil
}

type EnvironmentalInspection struct {
	ID                string     `json:"id"`
	PlotID            string     `json:"plotId,omitempty"`
	PlotLabel         string     `json:"plotLabel"`
	District          string     `json:"district"`
	InspectionScope   string     `json:"inspectionScope"`
	ScheduledDate     string     `json:"scheduledDate"`
	CompletedAt       *time.Time `json:"completedAt,omitempty"`
	InspectionStatus  string     `json:"inspectionStatus"`
	ComplianceOutcome string     `json:"complianceOutcome"`
	Findings          string     `json:"findings"`
	InspectorID       string     `json:"inspectorId"`
	InspectorName     string     `json:"inspectorName,omitempty"`
	CreatedAt         time.Time  `json:"createdAt"`
	UpdatedAt         time.Time  `json:"updatedAt"`
}

type CreateEnvironmentalInspectionInput struct {
	PlotID          string
	PlotLabel       string
	District        string
	InspectionScope string
	ScheduledDate   string
	Findings        string
}

func (in CreateEnvironmentalInspectionInput) Validate() (CreateEnvironmentalInspectionInput, error) {
	if strings.TrimSpace(in.PlotLabel) == "" || strings.TrimSpace(in.District) == "" {
		return CreateEnvironmentalInspectionInput{}, fmt.Errorf("%w: plotLabel and district are required", ErrGovernanceInvalidInput)
	}
	if strings.TrimSpace(in.PlotID) != "" && !IsValidUUID(in.PlotID) {
		return CreateEnvironmentalInspectionInput{}, fmt.Errorf("%w: plotId must be a valid UUID", ErrGovernanceInvalidInput)
	}
	scope := strings.ToLower(strings.TrimSpace(in.InspectionScope))
	switch scope {
	case "chemical_compliance", "water_quality", "soil_health", "protected_buffer", "waste_audit":
	default:
		return CreateEnvironmentalInspectionInput{}, fmt.Errorf("%w: invalid inspectionScope", ErrGovernanceInvalidInput)
	}
	sched := strings.TrimSpace(in.ScheduledDate)
	if _, err := time.Parse("2006-01-02", sched); err != nil {
		return CreateEnvironmentalInspectionInput{}, fmt.Errorf("%w: scheduledDate must be YYYY-MM-DD", ErrGovernanceInvalidInput)
	}
	return CreateEnvironmentalInspectionInput{
		PlotID:          strings.TrimSpace(in.PlotID),
		PlotLabel:       strings.TrimSpace(in.PlotLabel),
		District:        strings.TrimSpace(in.District),
		InspectionScope: scope,
		ScheduledDate:   sched,
		Findings:        strings.TrimSpace(in.Findings),
	}, nil
}

type UpdateEnvironmentalInspectionInput struct {
	InspectionStatus  string
	ComplianceOutcome string
	Findings          string
}

func (in UpdateEnvironmentalInspectionInput) Validate() (UpdateEnvironmentalInspectionInput, error) {
	status := strings.ToLower(strings.TrimSpace(in.InspectionStatus))
	switch status {
	case "scheduled", "completed", "cancelled":
	default:
		return UpdateEnvironmentalInspectionInput{}, fmt.Errorf("%w: invalid inspectionStatus", ErrGovernanceInvalidInput)
	}
	outcome := strings.ToLower(strings.TrimSpace(in.ComplianceOutcome))
	switch outcome {
	case "pending", "compliant", "action_required", "non_compliant":
	default:
		return UpdateEnvironmentalInspectionInput{}, fmt.Errorf("%w: invalid complianceOutcome", ErrGovernanceInvalidInput)
	}
	findings := strings.TrimSpace(in.Findings)
	if status == "completed" && len(findings) < 5 {
		return UpdateEnvironmentalInspectionInput{}, fmt.Errorf("%w: findings (at least 5 characters) are required to complete inspection", ErrGovernanceInvalidInput)
	}
	return UpdateEnvironmentalInspectionInput{
		InspectionStatus:  status,
		ComplianceOutcome: outcome,
		Findings:          findings,
	}, nil
}

type EnvironmentalMonitoringLog struct {
	ID               string    `json:"id"`
	PlotID           string    `json:"plotId,omitempty"`
	PlotLabel        string    `json:"plotLabel"`
	District         string    `json:"district"`
	MetricCategory   string    `json:"metricCategory"`
	ParameterName    string    `json:"parameterName"`
	MeasuredValue    float64   `json:"measuredValue"`
	Unit             string    `json:"unit"`
	ThresholdLimit   float64   `json:"thresholdLimit"`
	ComplianceStatus string    `json:"complianceStatus"`
	Notes            string    `json:"notes"`
	RecordedBy       string    `json:"recordedBy"`
	RecordedByName   string    `json:"recordedByName,omitempty"`
	RecordedAt       time.Time `json:"recordedAt"`
}

type CreateEnvironmentalMonitoringInput struct {
	PlotID           string
	PlotLabel        string
	District         string
	MetricCategory   string
	ParameterName    string
	MeasuredValue    float64
	Unit             string
	ThresholdLimit   float64
	ComplianceStatus string
	Notes            string
}

func (in CreateEnvironmentalMonitoringInput) Validate() (CreateEnvironmentalMonitoringInput, error) {
	if strings.TrimSpace(in.PlotLabel) == "" || strings.TrimSpace(in.District) == "" || strings.TrimSpace(in.ParameterName) == "" {
		return CreateEnvironmentalMonitoringInput{}, fmt.Errorf("%w: plotLabel, district, and parameterName are required", ErrGovernanceInvalidInput)
	}
	if strings.TrimSpace(in.PlotID) != "" && !IsValidUUID(in.PlotID) {
		return CreateEnvironmentalMonitoringInput{}, fmt.Errorf("%w: plotId must be a valid UUID", ErrGovernanceInvalidInput)
	}
	cat := strings.ToLower(strings.TrimSpace(in.MetricCategory))
	switch cat {
	case "water", "soil", "chemical":
	default:
		return CreateEnvironmentalMonitoringInput{}, fmt.Errorf("%w: metricCategory must be water, soil, or chemical", ErrGovernanceInvalidInput)
	}
	status := strings.ToLower(strings.TrimSpace(in.ComplianceStatus))
	switch status {
	case "compliant", "warning", "exceeded":
	default:
		return CreateEnvironmentalMonitoringInput{}, fmt.Errorf("%w: complianceStatus must be compliant, warning, or exceeded", ErrGovernanceInvalidInput)
	}
	return CreateEnvironmentalMonitoringInput{
		PlotID:           strings.TrimSpace(in.PlotID),
		PlotLabel:        strings.TrimSpace(in.PlotLabel),
		District:         strings.TrimSpace(in.District),
		MetricCategory:   cat,
		ParameterName:    strings.TrimSpace(in.ParameterName),
		MeasuredValue:    in.MeasuredValue,
		Unit:             strings.TrimSpace(in.Unit),
		ThresholdLimit:   in.ThresholdLimit,
		ComplianceStatus: status,
		Notes:            strings.TrimSpace(in.Notes),
	}, nil
}

type EnvironmentalViolation struct {
	ID                  string    `json:"id"`
	PlotID              string    `json:"plotId,omitempty"`
	PlotLabel           string    `json:"plotLabel"`
	District            string    `json:"district"`
	ViolationCategory   string    `json:"violationCategory"`
	IsComplaint         bool      `json:"isComplaint"`
	Severity            string    `json:"severity"`
	InvestigationStatus string    `json:"investigationStatus"`
	Summary             string    `json:"summary"`
	ResolutionNotes     string    `json:"resolutionNotes"`
	AssignedOfficerID   string    `json:"assignedOfficerId,omitempty"`
	AssignedOfficerName string    `json:"assignedOfficerName,omitempty"`
	ReportedAt          time.Time `json:"reportedAt"`
	UpdatedAt           time.Time `json:"updatedAt"`
}

type UpdateEnvironmentalViolationInput struct {
	Severity            string
	InvestigationStatus string
	ResolutionNotes     string
}

func (in UpdateEnvironmentalViolationInput) Validate() (UpdateEnvironmentalViolationInput, error) {
	sev := strings.ToLower(strings.TrimSpace(in.Severity))
	switch sev {
	case "low", "medium", "high", "critical":
	default:
		return UpdateEnvironmentalViolationInput{}, fmt.Errorf("%w: invalid severity", ErrGovernanceInvalidInput)
	}
	status := strings.ToLower(strings.TrimSpace(in.InvestigationStatus))
	switch status {
	case "open", "investigating", "remediation_ordered", "resolved", "dismissed":
	default:
		return UpdateEnvironmentalViolationInput{}, fmt.Errorf("%w: invalid investigationStatus", ErrGovernanceInvalidInput)
	}
	notes := strings.TrimSpace(in.ResolutionNotes)
	if (status == "resolved" || status == "dismissed" || status == "remediation_ordered") && len(notes) < 5 {
		return UpdateEnvironmentalViolationInput{}, fmt.Errorf("%w: resolutionNotes (at least 5 characters) are required", ErrGovernanceInvalidInput)
	}
	return UpdateEnvironmentalViolationInput{
		Severity:            sev,
		InvestigationStatus: status,
		ResolutionNotes:     notes,
	}, nil
}

type EnvironmentalReportRow struct {
	District             string `json:"district"`
	ApprovedPermits      int64  `json:"approvedPermits"`
	PendingPermits       int64  `json:"pendingPermits"`
	CompletedInspections int64  `json:"completedInspections"`
	CompliantChecks      int64  `json:"compliantChecks"`
	ExceededReadings     int64  `json:"exceededReadings"`
	OpenViolations       int64  `json:"openViolations"`
}

// ============================================================================
// Bank Officer Domain (AGR-20)
// ============================================================================

type BankOfficerOverview struct {
	TotalLoans          int64   `json:"totalLoans"`
	PendingLoans        int64   `json:"pendingLoans"`
	ApprovedLoans       int64   `json:"approvedLoans"`
	RejectedLoans       int64   `json:"rejectedLoans"`
	AwaitingDocs        int64   `json:"awaitingDocs"`
	TotalFinancingValue float64 `json:"totalFinancingValue"`
	RepayingCount       int64   `json:"repayingCount"`
	OverdueCount        int64   `json:"overdueCount"`
	RepaidCount         int64   `json:"repaidCount"`
}

type FinancialProduct struct {
	ID                  string    `json:"id"`
	ProviderID          string    `json:"providerId,omitempty"`
	PlanName            string    `json:"planName"`
	PlanType            string    `json:"planType"`
	InterestRate        float64   `json:"interestRate"`
	MaxAmount           float64   `json:"maxAmount"`
	TenureMonths        int       `json:"tenureMonths"`
	Description         string    `json:"description"`
	EligibilityCriteria string    `json:"eligibilityCriteria"`
	IsActive            bool      `json:"isActive"`
	CreatedAt           time.Time `json:"createdAt"`
	UpdatedAt           time.Time `json:"updatedAt"`
}

type CreateFinancialProductInput struct {
	PlanName            string
	PlanType            string
	InterestRate        float64
	MaxAmount           float64
	TenureMonths        int
	Description         string
	EligibilityCriteria string
	IsActive            bool
}

func (in CreateFinancialProductInput) Validate() (CreateFinancialProductInput, error) {
	if len(strings.TrimSpace(in.PlanName)) < 3 {
		return CreateFinancialProductInput{}, fmt.Errorf("%w: planName (at least 3 characters) is required", ErrGovernanceInvalidInput)
	}
	if strings.TrimSpace(in.PlanType) == "" {
		return CreateFinancialProductInput{}, fmt.Errorf("%w: planType is required", ErrGovernanceInvalidInput)
	}
	if in.InterestRate < 0 || in.InterestRate > 100 {
		return CreateFinancialProductInput{}, fmt.Errorf("%w: interestRate must be between 0 and 100", ErrGovernanceInvalidInput)
	}
	if in.MaxAmount <= 0 {
		return CreateFinancialProductInput{}, fmt.Errorf("%w: maxAmount must be greater than 0", ErrGovernanceInvalidInput)
	}
	if in.TenureMonths <= 0 || in.TenureMonths > 360 {
		return CreateFinancialProductInput{}, fmt.Errorf("%w: tenureMonths must be between 1 and 360", ErrGovernanceInvalidInput)
	}
	return CreateFinancialProductInput{
		PlanName:            strings.TrimSpace(in.PlanName),
		PlanType:            strings.TrimSpace(in.PlanType),
		InterestRate:        in.InterestRate,
		MaxAmount:           in.MaxAmount,
		TenureMonths:        in.TenureMonths,
		Description:         strings.TrimSpace(in.Description),
		EligibilityCriteria: strings.TrimSpace(in.EligibilityCriteria),
		IsActive:            in.IsActive,
	}, nil
}

type LoanApplication struct {
	ID                string     `json:"id"`
	UserID            string     `json:"userId"`
	ApplicantName     string     `json:"applicantName"`
	PlanID            string     `json:"planId"`
	PlanName          string     `json:"planName"`
	PlanMaxAmount     float64    `json:"planMaxAmount"`
	PlanTenureMonths  int        `json:"planTenureMonths"`
	AssessmentID      string     `json:"assessmentId,omitempty"`
	CreditScore       *float64   `json:"creditScore,omitempty"`
	CreditBand        string     `json:"creditBand,omitempty"`
	CreditBasis       string     `json:"creditBasis,omitempty"`
	District          string     `json:"district"`
	Purpose           string     `json:"purpose"`
	Amount            float64    `json:"amount"`
	Status            string     `json:"status"`
	DocumentsVerified bool       `json:"documentsVerified"`
	DisbursedAmount   float64    `json:"disbursedAmount"`
	DisbursedAt       *time.Time `json:"disbursedAt,omitempty"`
	RepaymentStatus   string     `json:"repaymentStatus"`
	RepaidAmount      float64    `json:"repaidAmount"`
	OfficerNotes      string     `json:"officerNotes"`
	ReviewedBy        string     `json:"reviewedBy,omitempty"`
	ReviewedByName    string     `json:"reviewedByName,omitempty"`
	HasActiveConsent  bool       `json:"hasActiveConsent"`
	CreatedAt         time.Time  `json:"createdAt"`
	UpdatedAt         time.Time  `json:"updatedAt"`
}

type UpdateLoanApplicationInput struct {
	Status            string
	DocumentsVerified bool
	DisbursedAmount   float64
	RepaymentStatus   string
	RepaidAmount      float64
	OfficerNotes      string
}

func (in UpdateLoanApplicationInput) Validate() (UpdateLoanApplicationInput, error) {
	status := strings.ToLower(strings.TrimSpace(in.Status))
	switch status {
	case "pending", "docs_requested", "under_review", "approved", "rejected", "disbursed", "repaid":
	default:
		return UpdateLoanApplicationInput{}, fmt.Errorf("%w: invalid loan status", ErrGovernanceInvalidInput)
	}
	repay := strings.ToLower(strings.TrimSpace(in.RepaymentStatus))
	if repay == "" {
		repay = "not_started"
	}
	switch repay {
	case "not_started", "current", "overdue", "repaid", "defaulted":
	default:
		return UpdateLoanApplicationInput{}, fmt.Errorf("%w: invalid repaymentStatus", ErrGovernanceInvalidInput)
	}
	if in.DisbursedAmount < 0 || in.RepaidAmount < 0 {
		return UpdateLoanApplicationInput{}, fmt.Errorf("%w: disbursedAmount and repaidAmount must be non-negative", ErrGovernanceInvalidInput)
	}
	notes := strings.TrimSpace(in.OfficerNotes)
	if (status == "rejected" || status == "docs_requested") && len(notes) < 5 {
		return UpdateLoanApplicationInput{}, fmt.Errorf("%w: officerNotes (at least 5 characters) are required when rejecting or requesting documents", ErrGovernanceInvalidInput)
	}
	if (status == "approved" || status == "disbursed") && !in.DocumentsVerified {
		return UpdateLoanApplicationInput{}, fmt.Errorf("%w: documents must be verified before approving or disbursing a loan", ErrGovernanceInvalidInput)
	}
	return UpdateLoanApplicationInput{
		Status:            status,
		DocumentsVerified: in.DocumentsVerified,
		DisbursedAmount:   in.DisbursedAmount,
		RepaymentStatus:   repay,
		RepaidAmount:      in.RepaidAmount,
		OfficerNotes:      notes,
	}, nil
}

type ConsentGatedDossier struct {
	ApplicationID     string                   `json:"applicationId"`
	ApplicantName     string                   `json:"applicantName"`
	ConsentGranted    bool                     `json:"consentGranted"`
	ConsentScope      string                   `json:"consentScope,omitempty"`
	GrantedAt         *time.Time               `json:"grantedAt,omitempty"`
	VerifiedLandCount int                      `json:"verifiedLandCount"`
	LandVerifications []LandVerificationRecord `json:"landVerifications"`
	Notice            string                   `json:"notice"`
}

type CreditAssessmentResult struct {
	AssessmentID      string    `json:"assessmentId"`
	ApplicationID     string    `json:"applicationId"`
	ScoreValue        float64   `json:"scoreValue"`
	ScoreBand         string    `json:"scoreBand"`
	RecommendedAction string    `json:"recommendedAction"`
	BasisSummary      string    `json:"basisSummary"`
	ModelVersion      string    `json:"modelVersion"`
	HumanDecisionNote string    `json:"humanDecisionNote"`
	ComputedDate      time.Time `json:"computedDate"`
}

type DistrictFinancingReportRow struct {
	District            string  `json:"district"`
	TotalApplications   int64   `json:"totalApplications"`
	ApprovedOrDisbursed int64   `json:"approvedOrDisbursed"`
	TotalRequestedLKR   float64 `json:"totalRequestedLkr"`
	TotalDisbursedLKR   float64 `json:"totalDisbursedLkr"`
	TotalRepaidLKR      float64 `json:"totalRepaidLkr"`
	OverdueLoans        int64   `json:"overdueLoans"`
}
