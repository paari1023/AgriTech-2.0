package ports

import (
	"context"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/domain"
)

type PlotFilter struct {
	AvailableOnly bool
}

type AgreementDecisionFunc func(
	plot domain.LandPlot,
	agreement domain.LandAgreement,
	activeOverlappingExtent float64,
) (domain.LandAgreement, error)

type HarvestPassportBundle struct {
	Harvest      domain.Harvest            `json:"harvest"`
	Crop         domain.Crop               `json:"crop"`
	Plan         domain.CultivationPlan    `json:"plan"`
	Plot         domain.LandPlot           `json:"plot"`
	SoilReadings []domain.SoilReading      `json:"soilReadings"`
	Inputs       []domain.InputApplication `json:"inputs"`
	Observations []domain.CropObservation  `json:"observations"`
}

type Repository interface {
	ListReferenceData(ctx context.Context, actorID string) ([]domain.RegionProfile, []domain.CropProfile, error)

	ListPlots(ctx context.Context, actorID string, filter PlotFilter) ([]domain.LandPlot, error)
	GetPlot(ctx context.Context, actorID, plotID string) (domain.LandPlot, error)
	CreatePlot(ctx context.Context, actorID string, plot domain.LandPlot) (domain.LandPlot, error)
	UpdatePlot(ctx context.Context, actorID string, plot domain.LandPlot) (domain.LandPlot, error)

	ListAgreements(ctx context.Context, actorID string) ([]domain.LandAgreement, error)
	GetAgreement(ctx context.Context, actorID, agreementID string) (domain.LandAgreement, error)
	HasPendingFarmerOverlap(ctx context.Context, actorID, landID, farmerID string, startDate, endDate time.Time) (bool, error)
	SumActiveOverlappingExtent(ctx context.Context, actorID, landID string, startDate, endDate time.Time, excludeAgreementID string) (float64, error)
	CreateAgreement(ctx context.Context, actorID string, agreement domain.LandAgreement) (domain.LandAgreement, error)
	DecideAgreementAtomic(ctx context.Context, actorID, agreementID string, decide AgreementDecisionFunc) (domain.LandAgreement, error)
	UpdateAgreementStatus(ctx context.Context, actorID string, agreement domain.LandAgreement) (domain.LandAgreement, error)

	ListPlans(ctx context.Context, actorID string) ([]domain.CultivationPlan, error)
	GetPlan(ctx context.Context, actorID, planID string) (domain.CultivationPlan, error)
	CreatePlan(ctx context.Context, actorID string, plan domain.CultivationPlan) (domain.CultivationPlan, error)
	UpdatePlan(ctx context.Context, actorID string, plan domain.CultivationPlan) (domain.CultivationPlan, error)

	ListCrops(ctx context.Context, actorID string) ([]domain.Crop, error)
	GetCrop(ctx context.Context, actorID, cropID string) (domain.Crop, error)
	SumPlanPlantedExtent(ctx context.Context, actorID, planID string) (float64, error)
	CreateCrop(ctx context.Context, actorID string, crop domain.Crop, milestoneTasks []domain.AgronomicTask) (domain.Crop, error)

	ListObservations(ctx context.Context, actorID, cropID string) ([]domain.CropObservation, error)
	RecordObservation(ctx context.Context, actorID string, observation domain.CropObservation, updatedCrop domain.Crop) (domain.CropObservation, domain.Crop, error)

	ListHarvests(ctx context.Context, actorID, cropID string) ([]domain.Harvest, error)
	RecordHarvest(ctx context.Context, actorID string, harvest domain.Harvest, updatedCrop domain.Crop) (domain.Harvest, domain.Crop, error)

	ListCropTasks(ctx context.Context, actorID, cropID string) ([]domain.AgronomicTask, error)
	GetTask(ctx context.Context, actorID, taskID string) (domain.AgronomicTask, error)
	CreateTask(ctx context.Context, actorID string, task domain.AgronomicTask) (domain.AgronomicTask, error)
	UpdateTaskStatus(ctx context.Context, actorID string, task domain.AgronomicTask) (domain.AgronomicTask, error)

	ListSoilReadings(ctx context.Context, actorID, landID string) ([]domain.SoilReading, error)
	CreateSoilReading(ctx context.Context, actorID string, reading domain.SoilReading) (domain.SoilReading, error)

	ListInputApplications(ctx context.Context, actorID, cropID string) ([]domain.InputApplication, error)
	CreateInputApplication(ctx context.Context, actorID string, app domain.InputApplication) (domain.InputApplication, error)

	GetHarvestPassportBundle(ctx context.Context, actorID, harvestID string) (HarvestPassportBundle, error)
}
