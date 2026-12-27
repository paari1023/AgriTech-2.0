package domain

import (
	"errors"
	"strings"
	"time"
)

var (
	ErrGovernanceInvalidInput = errors.New("invalid governance parameters")
	ErrGovernanceNotFound     = errors.New("governance record not found")
	ErrGovernanceForbidden    = errors.New("governance operation is not permitted")
	ErrGovernanceUnavailable  = errors.New("governance sub-admin service is unavailable")
)

type ConsumerAffairsOverview struct {
	OpenDisputes           int64 `json:"openDisputes"`
	UnderReviewDisputes    int64 `json:"underReviewDisputes"`
	ResolvedDisputes       int64 `json:"resolvedDisputes"`
	ActiveDemandThresholds int64 `json:"activeDemandThresholds"`
	MonitoredPriceRecords  int64 `json:"monitoredPriceRecords"`
	ActivePriceOverrides   int64 `json:"activePriceOverrides"`
}

type DemandThresholdRecord struct {
	ID            string    `json:"id"`
	CropType      string    `json:"cropType"`
	Region        string    `json:"region"`
	ThresholdQty  float64   `json:"thresholdQty"`
	EffectiveFrom time.Time `json:"effectiveFrom"`
	SetBy         string    `json:"setBy"`
	SetByName     string    `json:"setByName,omitempty"`
}

type CreateDemandThresholdInput struct {
	CropType      string
	Region        string
	ThresholdQty  float64
	EffectiveFrom *time.Time
}

type GovernanceDisputeRecord struct {
	ID               string    `json:"id"`
	RaisedBy         string    `json:"raisedBy"`
	RaisedByName     string    `json:"raisedByName,omitempty"`
	AssignedTo       string    `json:"assignedTo,omitempty"`
	AssignedToName   string    `json:"assignedToName,omitempty"`
	SubjectRef       string    `json:"subjectRef"`
	RaisedDate       time.Time `json:"raisedDate"`
	ResolutionStatus string    `json:"resolutionStatus"`
	DisputeType      string    `json:"disputeType"`
	Description      string    `json:"description"`
	EvidenceCount    int64     `json:"evidenceCount"`
}

type ResolveDisputeInput struct {
	ID               string
	ResolutionStatus string
	ResolutionNote   string
}

type AuditorOverview struct {
	TotalAuditEvents   int64   `json:"totalAuditEvents"`
	AuditEvents24h     int64   `json:"auditEvents24h"`
	OpenAnomalies      int64   `json:"openAnomalies"`
	PublishedReports   int64   `json:"publishedReports"`
	OpenDisputes       int64   `json:"openDisputes"`
	TotalTransactions  int64   `json:"totalTransactions"`
	SettledVolumeLKR   float64 `json:"settledVolumeLkr"`
	HeldEscrowCount    int64   `json:"heldEscrowCount"`
	PendingRefundCount int64   `json:"pendingRefundCount"`
}

type GovernanceAuditEvent struct {
	ID              string         `json:"id"`
	ActorID         string         `json:"actorId,omitempty"`
	ActorName       string         `json:"actorName"`
	ActorEmail      string         `json:"actorEmail,omitempty"`
	ActionType      string         `json:"actionType"`
	EntityReference string         `json:"entityReference"`
	ActionTime      time.Time      `json:"actionTime"`
	OldValue        map[string]any `json:"oldValue,omitempty"`
	NewValue        map[string]any `json:"newValue,omitempty"`
}

type ComplianceAssuranceReport struct {
	ID            string         `json:"id"`
	RequestedBy   string         `json:"requestedBy,omitempty"`
	RequesterName string         `json:"requesterName,omitempty"`
	ReportType    string         `json:"reportType"`
	SubjectRef    string         `json:"subjectRef"`
	Period        string         `json:"period,omitempty"`
	GeneratedDate time.Time      `json:"generatedDate"`
	Findings      map[string]any `json:"findings,omitempty"`
	ReportStatus  string         `json:"reportStatus"`
}

type GovernanceAnomaly struct {
	ID               string    `json:"id"`
	ReviewerID       string    `json:"reviewerId,omitempty"`
	ReviewerName     string    `json:"reviewerName,omitempty"`
	AnomalyType      string    `json:"anomalyType"`
	SubjectRef       string    `json:"subjectRef"`
	Severity         string    `json:"severity"`
	DetectedDate     time.Time `json:"detectedDate"`
	ResolutionStatus string    `json:"resolutionStatus"`
}

func ValidateCreateDemandThreshold(input CreateDemandThresholdInput) (CreateDemandThresholdInput, error) {
	input.CropType = strings.TrimSpace(input.CropType)
	input.Region = strings.TrimSpace(input.Region)
	if len(input.CropType) < 2 || len(input.CropType) > 80 || len(input.Region) > 80 {
		return CreateDemandThresholdInput{}, ErrGovernanceInvalidInput
	}
	if input.ThresholdQty <= 0 || input.ThresholdQty > 100_000_000 {
		return CreateDemandThresholdInput{}, ErrGovernanceInvalidInput
	}
	return input, nil
}

func ValidateResolveDispute(input ResolveDisputeInput) (ResolveDisputeInput, error) {
	input.ID = strings.TrimSpace(input.ID)
	input.ResolutionStatus = strings.ToLower(strings.TrimSpace(input.ResolutionStatus))
	input.ResolutionNote = strings.TrimSpace(input.ResolutionNote)
	if input.ID == "" {
		return ResolveDisputeInput{}, ErrGovernanceInvalidInput
	}
	switch input.ResolutionStatus {
	case "open", "under_review", "resolved", "dismissed", "escalated":
	default:
		return ResolveDisputeInput{}, ErrGovernanceInvalidInput
	}
	if (input.ResolutionStatus == "resolved" || input.ResolutionStatus == "dismissed") && len(input.ResolutionNote) < 4 {
		return ResolveDisputeInput{}, ErrGovernanceInvalidInput
	}
	if len(input.ResolutionNote) > 600 {
		return ResolveDisputeInput{}, ErrGovernanceInvalidInput
	}
	return input, nil
}
