package ports

import (
	"context"

	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
)

type FarmerVerificationFilter struct {
	Status   string
	District string
	Search   string
	Limit    int
	Offset   int
	SortBy   string
	SortDir  string
}

type FieldInspectionFilter struct {
	Status         string
	InspectionType string
	District       string
	Search         string
	Limit          int
	Offset         int
	SortBy         string
	SortDir        string
}

type AssistanceRequestFilter struct {
	Status         string
	AssistanceType string
	District       string
	Search         string
	Limit          int
	Offset         int
	SortBy         string
	SortDir        string
}

type LandVerificationFilter struct {
	Status   string
	District string
	PlotID   string
	Search   string
	Limit    int
	Offset   int
	SortBy   string
	SortDir  string
}

type LandTransferFilter struct {
	Status      string
	District    string
	DisputeOnly bool
	Search      string
	Limit       int
	Offset      int
	SortBy      string
	SortDir     string
}

type AgriGovernanceCounts struct {
	AssignedFarmers      int64
	AwaitingVerification int64
	UpcomingInspections  int64
	PendingRequests      int64
}

type LandGovernanceCounts struct {
	PendingVerifications       int64
	VerifiedLands              int64
	RejectedLands              int64
	InfoRequestedVerifications int64
	PendingTransfers           int64
	ActiveDisputes             int64
}

type DistrictGovernanceAgg struct {
	District              string
	VerifiedFarmers       int64
	PendingFarmers        int64
	CompletedInspections  int64
	ApprovedAssistanceLKR float64
}

type FieldLandRepository interface {
	GetAgriGovernanceCounts(ctx context.Context, actorID string) (AgriGovernanceCounts, error)
	ListFarmerVerifications(ctx context.Context, actorID string, filter FarmerVerificationFilter) ([]domain.FarmerVerification, int64, error)
	UpdateFarmerVerification(ctx context.Context, actorID, verificationID string, in domain.UpdateFarmerVerificationInput) (domain.FarmerVerification, error)

	ListFieldInspections(ctx context.Context, actorID string, filter FieldInspectionFilter) ([]domain.FieldInspection, int64, error)
	CreateFieldInspection(ctx context.Context, actorID string, in domain.CreateFieldInspectionInput) (domain.FieldInspection, error)
	UpdateFieldInspection(ctx context.Context, actorID, inspectionID string, in domain.UpdateFieldInspectionInput) (domain.FieldInspection, error)

	ListAssistanceRequests(ctx context.Context, actorID string, filter AssistanceRequestFilter) ([]domain.AssistanceRequest, int64, error)
	UpdateAssistanceRequest(ctx context.Context, actorID, requestID string, in domain.UpdateAssistanceRequestInput) (domain.AssistanceRequest, error)

	ListDistrictGovernanceStats(ctx context.Context, actorID string) ([]DistrictGovernanceAgg, error)

	GetLandGovernanceCounts(ctx context.Context, actorID string) (LandGovernanceCounts, error)
	ListLandVerifications(ctx context.Context, actorID string, filter LandVerificationFilter) ([]domain.LandVerificationRecord, int64, error)
	RecordLandVerification(ctx context.Context, actorID, registryRef string, in domain.RecordLandVerificationInput) (domain.LandVerificationRecord, error)

	ListLandTransfers(ctx context.Context, actorID string, filter LandTransferFilter) ([]domain.LandOwnershipTransfer, int64, error)
	UpdateLandTransfer(ctx context.Context, actorID, transferID string, in domain.UpdateLandTransferInput) (domain.LandOwnershipTransfer, error)
}
