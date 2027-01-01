package application

import (
	"context"
	"strings"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/domain"
)

var croplandRoles = []string{
	domain.RoleFarmer,
	domain.RoleLandowner,
	domain.RoleAgricultureOfficer,
	domain.RoleLandRegistryOfficer,
	domain.RoleEnvironmentalOfficer,
}

var passportReaderRoles = []string{
	domain.RoleFarmer,
	domain.RoleLandowner,
	domain.RoleAgricultureOfficer,
	domain.RoleBuyer,
	domain.RoleExporter,
	domain.RoleWarehouseOperator,
	domain.RoleConsumerAffairsOfficer,
	domain.RoleAuditor,
}

type Service struct {
	repo ports.Repository
	now  func() time.Time
}

func NewService(repo ports.Repository) *Service {
	return &Service{
		repo: repo,
		now:  func() time.Time { return time.Now().UTC() },
	}
}

func (s *Service) WithClock(clock func() time.Time) *Service {
	if clock != nil {
		s.now = clock
	}
	return s
}

func requireRole(actor domain.Actor, allowed ...string) error {
	if !actor.IsAuthenticated() {
		return domain.ErrUnauthenticated
	}
	if !actor.HasAnyRole(allowed...) {
		return domain.ErrForbidden
	}
	return nil
}

func (s *Service) GetWorkspace(ctx context.Context, actor domain.Actor) (domain.WorkspaceSnapshot, error) {
	if err := requireRole(actor, croplandRoles...); err != nil {
		return domain.WorkspaceSnapshot{}, err
	}
	regions, cropProfiles, err := s.repo.ListReferenceData(ctx, actor.UserID)
	if err != nil {
		return domain.WorkspaceSnapshot{}, err
	}
	plots, err := s.repo.ListPlots(ctx, actor.UserID, ports.PlotFilter{})
	if err != nil {
		return domain.WorkspaceSnapshot{}, err
	}
	marketPlots := make([]domain.LandPlot, 0)
	for _, plot := range plots {
		if plot.VerificationStatus == "verified" && plot.Availability && plot.OwnerID != actor.UserID {
			marketPlots = append(marketPlots, plot)
		}
	}
	// Landowner-only callers should only see their own plots in snapshot.Plots
	if actor.HasAnyRole(domain.RoleLandowner) &&
		!actor.HasAnyRole(domain.RoleFarmer, domain.RoleLandRegistryOfficer, domain.RoleEnvironmentalOfficer, domain.RoleAgricultureOfficer) {
		ownOnly := make([]domain.LandPlot, 0, len(plots))
		for _, plot := range plots {
			if plot.OwnerID == actor.UserID {
				ownOnly = append(ownOnly, plot)
			}
		}
		plots = ownOnly
	}

	agreements := make([]domain.LandAgreement, 0)
	if actor.HasAnyRole(domain.RoleFarmer, domain.RoleLandowner, domain.RoleAgricultureOfficer, domain.RoleLandRegistryOfficer) {
		agreements, err = s.repo.ListAgreements(ctx, actor.UserID)
		if err != nil {
			return domain.WorkspaceSnapshot{}, err
		}
	}

	plans := make([]domain.CultivationPlan, 0)
	crops := make([]domain.Crop, 0)
	alerts := make([]domain.CroplandAlert, 0)
	if actor.HasAnyRole(domain.RoleFarmer, domain.RoleLandowner, domain.RoleAgricultureOfficer) {
		plans, err = s.repo.ListPlans(ctx, actor.UserID)
		if err != nil {
			return domain.WorkspaceSnapshot{}, err
		}
		crops, err = s.repo.ListCrops(ctx, actor.UserID)
		if err != nil {
			return domain.WorkspaceSnapshot{}, err
		}
		now := s.now()
		for i := range crops {
			crops[i] = domain.RefreshCropAlert(crops[i], nil, now)
			if alert, ok := domain.BuildAlertFromCrop(crops[i], now); ok {
				alerts = append(alerts, alert)
			}
		}
	}

	return domain.WorkspaceSnapshot{
		Regions:      nonNilSlice(regions),
		CropProfiles: nonNilSlice(cropProfiles),
		Plots:        nonNilSlice(plots),
		MarketPlots:  nonNilSlice(marketPlots),
		Agreements:   nonNilSlice(agreements),
		Plans:        nonNilSlice(plans),
		Crops:        nonNilSlice(crops),
		Alerts:       nonNilSlice(alerts),
	}, nil
}

func (s *Service) ListPlots(ctx context.Context, actor domain.Actor, availableOnly bool) ([]domain.LandPlot, error) {
	if err := requireRole(actor, croplandRoles...); err != nil {
		return nil, err
	}
	plots, err := s.repo.ListPlots(ctx, actor.UserID, ports.PlotFilter{AvailableOnly: availableOnly})
	if err != nil {
		return nil, err
	}
	return nonNilSlice(plots), nil
}

func (s *Service) RegisterPlot(ctx context.Context, actor domain.Actor, in domain.CreatePlotInput) (domain.LandPlot, error) {
	if err := requireRole(actor, domain.RoleLandowner, domain.RoleFarmer); err != nil {
		return domain.LandPlot{}, err
	}
	plot, err := domain.NewLandPlot(actor.UserID, in)
	if err != nil {
		return domain.LandPlot{}, err
	}
	regions, _, err := s.repo.ListReferenceData(ctx, actor.UserID)
	if err != nil {
		return domain.LandPlot{}, err
	}
	regionExists := false
	for _, region := range regions {
		if region.ID == plot.RegionID {
			regionExists = true
			break
		}
	}
	if !regionExists {
		return domain.LandPlot{}, domain.ValidationErrorf("Selected region profile does not exist.")
	}
	created, err := s.repo.CreatePlot(ctx, actor.UserID, plot)
	if err != nil {
		return domain.LandPlot{}, err
	}
	if created.LandRegistrationDocName != "" && created.LandOwnershipDocName != "" {
		verified := domain.ApplyAutoVerificationIfDocumentsComplete(created, actor.UserID, s.now())
		return s.repo.UpdatePlot(ctx, actor.UserID, verified)
	}
	return created, nil
}

func (s *Service) UpdatePlotDetails(ctx context.Context, actor domain.Actor, plotID string, in domain.UpdatePlotDetailsInput) (domain.LandPlot, error) {
	if err := requireRole(actor, domain.RoleLandowner, domain.RoleFarmer); err != nil {
		return domain.LandPlot{}, err
	}
	if !domain.IsValidUUID(plotID) {
		return domain.LandPlot{}, domain.ValidationErrorf("Plot ID must be a valid UUID.")
	}
	plot, err := s.repo.GetPlot(ctx, actor.UserID, plotID)
	if err != nil {
		return domain.LandPlot{}, err
	}
	regions, _, err := s.repo.ListReferenceData(ctx, actor.UserID)
	if err != nil {
		return domain.LandPlot{}, err
	}
	regionExists := false
	for _, region := range regions {
		if region.ID == in.RegionID {
			regionExists = true
			break
		}
	}
	if !regionExists {
		return domain.LandPlot{}, domain.ValidationErrorf("Selected region profile does not exist.")
	}
	updated, err := domain.ApplyPlotDetailsUpdate(plot, actor.UserID, in, s.now())
	if err != nil {
		return domain.LandPlot{}, err
	}
	return s.repo.UpdatePlot(ctx, actor.UserID, updated)
}

func (s *Service) VerifyPlotOwnership(ctx context.Context, actor domain.Actor, plotID, decision, notes string) (domain.LandPlot, error) {
	if err := requireRole(actor, domain.RoleLandRegistryOfficer); err != nil {
		return domain.LandPlot{}, err
	}
	if !domain.IsValidUUID(plotID) {
		return domain.LandPlot{}, domain.ValidationErrorf("Plot ID must be a valid UUID.")
	}
	plot, err := s.repo.GetPlot(ctx, actor.UserID, plotID)
	if err != nil {
		return domain.LandPlot{}, err
	}
	updated, err := domain.ApplyOwnershipVerification(plot, actor.UserID, decision, notes, s.now())
	if err != nil {
		return domain.LandPlot{}, err
	}
	return s.repo.UpdatePlot(ctx, actor.UserID, updated)
}

func (s *Service) VerifyPlotSuitability(ctx context.Context, actor domain.Actor, plotID, decision, notes string) (domain.LandPlot, error) {
	if err := requireRole(actor, domain.RoleEnvironmentalOfficer); err != nil {
		return domain.LandPlot{}, err
	}
	if !domain.IsValidUUID(plotID) {
		return domain.LandPlot{}, domain.ValidationErrorf("Plot ID must be a valid UUID.")
	}
	plot, err := s.repo.GetPlot(ctx, actor.UserID, plotID)
	if err != nil {
		return domain.LandPlot{}, err
	}
	updated, err := domain.ApplySuitabilityVerification(plot, actor.UserID, decision, notes, s.now())
	if err != nil {
		return domain.LandPlot{}, err
	}
	return s.repo.UpdatePlot(ctx, actor.UserID, updated)
}

func (s *Service) UploadPlotDocument(ctx context.Context, actor domain.Actor, plotID string, in domain.UploadPlotDocumentInput) (domain.LandPlot, error) {
	if err := requireRole(actor, domain.RoleLandowner); err != nil {
		return domain.LandPlot{}, err
	}
	if !domain.IsValidUUID(plotID) {
		return domain.LandPlot{}, domain.ValidationErrorf("Plot ID must be a valid UUID.")
	}
	plot, err := s.repo.GetPlot(ctx, actor.UserID, plotID)
	if err != nil {
		return domain.LandPlot{}, err
	}
	updated, err := domain.ApplyPlotDocumentVerification(plot, actor.UserID, in, s.now())
	if err != nil {
		return domain.LandPlot{}, err
	}
	return s.repo.UpdatePlot(ctx, actor.UserID, updated)
}

func (s *Service) SetPlotAvailability(ctx context.Context, actor domain.Actor, plotID string, in domain.SetPlotAvailabilityInput) (domain.LandPlot, error) {
	if err := requireRole(actor, domain.RoleLandowner, domain.RoleFarmer); err != nil {
		return domain.LandPlot{}, err
	}
	if !domain.IsValidUUID(plotID) {
		return domain.LandPlot{}, domain.ValidationErrorf("Plot ID must be a valid UUID.")
	}
	plot, err := s.repo.GetPlot(ctx, actor.UserID, plotID)
	if err != nil {
		return domain.LandPlot{}, err
	}
	updated, err := domain.ApplyPlotAvailability(plot, actor.UserID, in)
	if err != nil {
		return domain.LandPlot{}, err
	}
	return s.repo.UpdatePlot(ctx, actor.UserID, updated)
}

func (s *Service) RecommendPlotCrops(ctx context.Context, actor domain.Actor, plotID, season string, extent float64) ([]domain.CropRecommendation, error) {
	if err := requireRole(actor, domain.RoleFarmer, domain.RoleLandowner, domain.RoleAgricultureOfficer); err != nil {
		return nil, err
	}
	if !domain.IsValidUUID(plotID) {
		return nil, domain.ValidationErrorf("Plot ID must be a valid UUID.")
	}
	plot, err := s.repo.GetPlot(ctx, actor.UserID, plotID)
	if err != nil {
		return nil, err
	}
	regions, profiles, err := s.repo.ListReferenceData(ctx, actor.UserID)
	if err != nil {
		return nil, err
	}
	region, regionProfiles := filterRegionProfiles(plot.RegionID, regions, profiles)
	return domain.RecommendCrops(plot, region, regionProfiles, season, extent), nil
}

func (s *Service) RequestLeaseAgreement(ctx context.Context, actor domain.Actor, in domain.CreateAgreementInput) (domain.LandAgreement, error) {
	if err := requireRole(actor, domain.RoleFarmer); err != nil {
		return domain.LandAgreement{}, err
	}
	if !domain.IsValidUUID(in.LandID) {
		return domain.LandAgreement{}, domain.ValidationErrorf("Select a valid published land plot.")
	}
	plot, err := s.repo.GetPlot(ctx, actor.UserID, in.LandID)
	if err != nil {
		return domain.LandAgreement{}, err
	}
	agreement, start, end, err := domain.NewLandAgreement(actor.UserID, plot, in)
	if err != nil {
		return domain.LandAgreement{}, err
	}
	hasOverlap, err := s.repo.HasPendingFarmerOverlap(ctx, actor.UserID, plot.ID, actor.UserID, start, end)
	if err != nil {
		return domain.LandAgreement{}, err
	}
	if hasOverlap {
		return domain.LandAgreement{}, domain.ConflictErrorf("You already have a pending lease request on this plot for overlapping dates.")
	}
	allocated, err := s.repo.SumActiveOverlappingExtent(ctx, actor.UserID, plot.ID, start, end, "")
	if err != nil {
		return domain.LandAgreement{}, err
	}
	if allocated+agreement.RequestedExtent > plot.Extent+1e-6 {
		return domain.LandAgreement{}, domain.ConflictErrorf("Insufficient available plot area for the requested dates (%.2f %s unallocated).",
			maxFloat64(0, plot.Extent-allocated), plot.ExtentUnit)
	}
	return s.repo.CreateAgreement(ctx, actor.UserID, agreement)
}

func (s *Service) DecideLeaseAgreement(ctx context.Context, actor domain.Actor, agreementID, decision, notes string) (domain.LandAgreement, error) {
	if err := requireRole(actor, domain.RoleLandowner, domain.RoleFarmer); err != nil {
		return domain.LandAgreement{}, err
	}
	if !domain.IsValidUUID(agreementID) {
		return domain.LandAgreement{}, domain.ValidationErrorf("Agreement ID must be a valid UUID.")
	}
	now := s.now()
	return s.repo.DecideAgreementAtomic(ctx, actor.UserID, agreementID, func(plot domain.LandPlot, agreement domain.LandAgreement, activeOverlap float64) (domain.LandAgreement, error) {
		return domain.ApplyAgreementDecision(plot, agreement, actor.UserID, decision, notes, activeOverlap, now)
	})
}

func (s *Service) WithdrawLeaseAgreement(ctx context.Context, actor domain.Actor, agreementID string) (domain.LandAgreement, error) {
	if err := requireRole(actor, domain.RoleFarmer); err != nil {
		return domain.LandAgreement{}, err
	}
	if !domain.IsValidUUID(agreementID) {
		return domain.LandAgreement{}, domain.ValidationErrorf("Agreement ID must be a valid UUID.")
	}
	agreement, err := s.repo.GetAgreement(ctx, actor.UserID, agreementID)
	if err != nil {
		return domain.LandAgreement{}, err
	}
	updated, err := domain.ApplyAgreementWithdrawal(agreement, actor.UserID, s.now())
	if err != nil {
		return domain.LandAgreement{}, err
	}
	return s.repo.UpdateAgreementStatus(ctx, actor.UserID, updated)
}

func (s *Service) CreateCultivationPlan(ctx context.Context, actor domain.Actor, in domain.CreatePlanInput) (domain.CultivationPlan, error) {
	if err := requireRole(actor, domain.RoleFarmer); err != nil {
		return domain.CultivationPlan{}, err
	}
	if !domain.IsValidUUID(in.LandID) {
		return domain.CultivationPlan{}, domain.ValidationErrorf("Select a valid verified land plot.")
	}
	plot, err := s.repo.GetPlot(ctx, actor.UserID, in.LandID)
	if err != nil {
		return domain.CultivationPlan{}, err
	}
	var agreement *domain.LandAgreement
	if strings.TrimSpace(in.AgreementID) != "" {
		if !domain.IsValidUUID(in.AgreementID) {
			return domain.CultivationPlan{}, domain.ValidationErrorf("Agreement ID must be a valid UUID.")
		}
		loaded, err := s.repo.GetAgreement(ctx, actor.UserID, in.AgreementID)
		if err != nil {
			return domain.CultivationPlan{}, err
		}
		agreement = &loaded
	}
	aiCrop, aiScore, expectedYield, resolvedProfileID, err := s.computePlanRecommendation(ctx, actor.UserID, plot, in)
	if err != nil {
		return domain.CultivationPlan{}, err
	}
	if in.CropProfileID == "" {
		in.CropProfileID = resolvedProfileID
	}
	plan, err := domain.ValidatePlanFields(actor.UserID, plot, agreement, in, aiCrop, aiScore, expectedYield)
	if err != nil {
		return domain.CultivationPlan{}, err
	}
	return s.repo.CreatePlan(ctx, actor.UserID, plan)
}

func (s *Service) UpdateOrResubmitPlan(ctx context.Context, actor domain.Actor, planID string, in domain.CreatePlanInput) (domain.CultivationPlan, error) {
	if err := requireRole(actor, domain.RoleFarmer); err != nil {
		return domain.CultivationPlan{}, err
	}
	if !domain.IsValidUUID(planID) {
		return domain.CultivationPlan{}, domain.ValidationErrorf("Plan ID must be a valid UUID.")
	}
	existing, err := s.repo.GetPlan(ctx, actor.UserID, planID)
	if err != nil {
		return domain.CultivationPlan{}, err
	}
	if existing.FarmerID != actor.UserID {
		return domain.CultivationPlan{}, domain.ForbiddenErrorf("Only the plan owner can revise this cultivation plan.")
	}
	if existing.ApprovalStatus != "draft" && existing.ApprovalStatus != "revision_requested" {
		return domain.CultivationPlan{}, domain.ConflictErrorf("Only draft or revision-requested cultivation plans can be edited.")
	}
	in.LandID = existing.LandID
	in.AgreementID = existing.AgreementID

	plot, err := s.repo.GetPlot(ctx, actor.UserID, existing.LandID)
	if err != nil {
		return domain.CultivationPlan{}, err
	}
	var agreement *domain.LandAgreement
	if existing.AgreementID != "" {
		loaded, err := s.repo.GetAgreement(ctx, actor.UserID, existing.AgreementID)
		if err != nil {
			return domain.CultivationPlan{}, err
		}
		agreement = &loaded
	}
	aiCrop, aiScore, expectedYield, resolvedProfileID, err := s.computePlanRecommendation(ctx, actor.UserID, plot, in)
	if err != nil {
		return domain.CultivationPlan{}, err
	}
	if in.CropProfileID == "" {
		in.CropProfileID = resolvedProfileID
	}
	validated, err := domain.ValidatePlanFields(actor.UserID, plot, agreement, in, aiCrop, aiScore, expectedYield)
	if err != nil {
		return domain.CultivationPlan{}, err
	}
	validated.ID = existing.ID
	validated.OfficerNotes = existing.OfficerNotes
	validated.ReviewedBy = existing.ReviewedBy
	validated.ReviewedAt = existing.ReviewedAt
	validated.RevisionNumber = existing.RevisionNumber
	if existing.ApprovalStatus == "revision_requested" && validated.ApprovalStatus == "submitted" {
		validated.RevisionNumber = existing.RevisionNumber + 1
	}
	return s.repo.UpdatePlan(ctx, actor.UserID, validated)
}

func (s *Service) ReviewCultivationPlan(ctx context.Context, actor domain.Actor, planID, decision, notes string) (domain.CultivationPlan, error) {
	if err := requireRole(actor, domain.RoleAgricultureOfficer); err != nil {
		return domain.CultivationPlan{}, err
	}
	if !domain.IsValidUUID(planID) {
		return domain.CultivationPlan{}, domain.ValidationErrorf("Plan ID must be a valid UUID.")
	}
	plan, err := s.repo.GetPlan(ctx, actor.UserID, planID)
	if err != nil {
		return domain.CultivationPlan{}, err
	}
	reviewed, err := domain.ApplyPlanReview(plan, actor.UserID, decision, notes, s.now())
	if err != nil {
		return domain.CultivationPlan{}, err
	}
	return s.repo.UpdatePlan(ctx, actor.UserID, reviewed)
}

func (s *Service) RegisterCrop(ctx context.Context, actor domain.Actor, in domain.CreateCropInput) (domain.Crop, error) {
	if err := requireRole(actor, domain.RoleFarmer); err != nil {
		return domain.Crop{}, err
	}
	if !domain.IsValidUUID(in.PlanID) {
		return domain.Crop{}, domain.ValidationErrorf("Select a valid approved cultivation plan.")
	}
	plan, err := s.repo.GetPlan(ctx, actor.UserID, in.PlanID)
	if err != nil {
		return domain.Crop{}, err
	}
	if in.DaysToHarvest == 0 {
		in.DaysToHarvest = s.lookupStandardDaysToHarvest(ctx, actor.UserID, plan)
	}
	plantedExtent, err := s.repo.SumPlanPlantedExtent(ctx, actor.UserID, plan.ID)
	if err != nil {
		return domain.Crop{}, err
	}
	now := s.now()
	crop, err := domain.NewCrop(actor.UserID, plan, plantedExtent, in, now)
	if err != nil {
		return domain.Crop{}, err
	}
	milestoneTasks := domain.GenerateSeasonalMilestoneTasks(actor.UserID, crop, now)
	return s.repo.CreateCrop(ctx, actor.UserID, crop, milestoneTasks)
}

func (s *Service) ListCropObservations(ctx context.Context, actor domain.Actor, cropID string) ([]domain.CropObservation, error) {
	if err := requireRole(actor, domain.RoleFarmer, domain.RoleLandowner, domain.RoleAgricultureOfficer); err != nil {
		return nil, err
	}
	if !domain.IsValidUUID(cropID) {
		return nil, domain.ValidationErrorf("Crop ID must be a valid UUID.")
	}
	if _, err := s.repo.GetCrop(ctx, actor.UserID, cropID); err != nil {
		return nil, err
	}
	obs, err := s.repo.ListObservations(ctx, actor.UserID, cropID)
	if err != nil {
		return nil, err
	}
	return nonNilSlice(obs), nil
}

func (s *Service) RecordCropObservation(ctx context.Context, actor domain.Actor, cropID string, in domain.RecordObservationInput) (domain.CropObservation, domain.Crop, error) {
	if err := requireRole(actor, domain.RoleFarmer, domain.RoleAgricultureOfficer); err != nil {
		return domain.CropObservation{}, domain.Crop{}, err
	}
	if !domain.IsValidUUID(cropID) {
		return domain.CropObservation{}, domain.Crop{}, domain.ValidationErrorf("Crop ID must be a valid UUID.")
	}
	crop, err := s.repo.GetCrop(ctx, actor.UserID, cropID)
	if err != nil {
		return domain.CropObservation{}, domain.Crop{}, err
	}
	plan, err := s.repo.GetPlan(ctx, actor.UserID, crop.PlanID)
	if err != nil {
		return domain.CropObservation{}, domain.Crop{}, err
	}
	if !actor.HasAnyRole(domain.RoleAgricultureOfficer) && plan.FarmerID != actor.UserID {
		return domain.CropObservation{}, domain.Crop{}, domain.ForbiddenErrorf("Only the crop farmer or an Agriculture Officer can record crop observations.")
	}
	baseYield := crop.PredictedYieldKg
	if plan.CultivableExtent > 0 && plan.ExpectedYieldKg > 0 {
		baseYield = plan.ExpectedYieldKg * (crop.PlantedExtent / plan.CultivableExtent)
	}
	obs, updatedCrop, err := domain.DiagnoseAndBuildObservation(actor.UserID, crop, baseYield, in, s.now())
	if err != nil {
		return domain.CropObservation{}, domain.Crop{}, err
	}
	return s.repo.RecordObservation(ctx, actor.UserID, obs, updatedCrop)
}

func (s *Service) ListCropHarvests(ctx context.Context, actor domain.Actor, cropID string) ([]domain.Harvest, error) {
	if err := requireRole(actor, domain.RoleFarmer, domain.RoleLandowner, domain.RoleAgricultureOfficer); err != nil {
		return nil, err
	}
	if !domain.IsValidUUID(cropID) {
		return nil, domain.ValidationErrorf("Crop ID must be a valid UUID.")
	}
	if _, err := s.repo.GetCrop(ctx, actor.UserID, cropID); err != nil {
		return nil, err
	}
	harvests, err := s.repo.ListHarvests(ctx, actor.UserID, cropID)
	if err != nil {
		return nil, err
	}
	return nonNilSlice(harvests), nil
}

func (s *Service) RecordHarvest(ctx context.Context, actor domain.Actor, cropID string, in domain.RecordHarvestInput) (domain.Harvest, domain.Crop, error) {
	if err := requireRole(actor, domain.RoleFarmer); err != nil {
		return domain.Harvest{}, domain.Crop{}, err
	}
	if !domain.IsValidUUID(cropID) {
		return domain.Harvest{}, domain.Crop{}, domain.ValidationErrorf("Crop ID must be a valid UUID.")
	}
	crop, err := s.repo.GetCrop(ctx, actor.UserID, cropID)
	if err != nil {
		return domain.Harvest{}, domain.Crop{}, err
	}
	plan, err := s.repo.GetPlan(ctx, actor.UserID, crop.PlanID)
	if err != nil {
		return domain.Harvest{}, domain.Crop{}, err
	}
	if plan.FarmerID != actor.UserID {
		return domain.Harvest{}, domain.Crop{}, domain.ForbiddenErrorf("Only the crop farmer can record harvests.")
	}
	inputs, err := s.repo.ListInputApplications(ctx, actor.UserID, crop.ID)
	if err != nil {
		return domain.Harvest{}, domain.Crop{}, err
	}
	if err := domain.CheckHarvestPHICompliance(inputs, in.HarvestDate); err != nil {
		return domain.Harvest{}, domain.Crop{}, err
	}
	harvest, updatedCrop, err := domain.NewHarvest(actor.UserID, crop, in, s.now())
	if err != nil {
		return domain.Harvest{}, domain.Crop{}, err
	}
	return s.repo.RecordHarvest(ctx, actor.UserID, harvest, updatedCrop)
}

func (s *Service) ListCropTasks(ctx context.Context, actor domain.Actor, cropID string) ([]domain.AgronomicTask, error) {
	if err := requireRole(actor, domain.RoleFarmer, domain.RoleLandowner, domain.RoleAgricultureOfficer); err != nil {
		return nil, err
	}
	if !domain.IsValidUUID(cropID) {
		return nil, domain.ValidationErrorf("Crop ID must be a valid UUID.")
	}
	if _, err := s.repo.GetCrop(ctx, actor.UserID, cropID); err != nil {
		return nil, err
	}
	tasks, err := s.repo.ListCropTasks(ctx, actor.UserID, cropID)
	if err != nil {
		return nil, err
	}
	now := s.now()
	for i := range tasks {
		tasks[i] = domain.NormalizeTaskOverdue(tasks[i], now)
	}
	return nonNilSlice(tasks), nil
}

func (s *Service) CreateCropTask(ctx context.Context, actor domain.Actor, cropID string, in domain.CreateTaskInput) (domain.AgronomicTask, error) {
	if err := requireRole(actor, domain.RoleFarmer); err != nil {
		return domain.AgronomicTask{}, err
	}
	if !domain.IsValidUUID(cropID) {
		return domain.AgronomicTask{}, domain.ValidationErrorf("Crop ID must be a valid UUID.")
	}
	crop, err := s.repo.GetCrop(ctx, actor.UserID, cropID)
	if err != nil {
		return domain.AgronomicTask{}, err
	}
	plan, err := s.repo.GetPlan(ctx, actor.UserID, crop.PlanID)
	if err != nil {
		return domain.AgronomicTask{}, err
	}
	if plan.FarmerID != actor.UserID {
		return domain.AgronomicTask{}, domain.ForbiddenErrorf("Only the crop farmer can add cultivation tasks.")
	}
	task, err := domain.NewCustomAgronomicTask(actor.UserID, crop, in, s.now())
	if err != nil {
		return domain.AgronomicTask{}, err
	}
	return s.repo.CreateTask(ctx, actor.UserID, task)
}

func (s *Service) UpdateTaskStatus(ctx context.Context, actor domain.Actor, taskID, nextStatus string) (domain.AgronomicTask, error) {
	if err := requireRole(actor, domain.RoleFarmer); err != nil {
		return domain.AgronomicTask{}, err
	}
	if !domain.IsValidUUID(taskID) {
		return domain.AgronomicTask{}, domain.ValidationErrorf("Task ID must be a valid UUID.")
	}
	task, err := s.repo.GetTask(ctx, actor.UserID, taskID)
	if err != nil {
		return domain.AgronomicTask{}, err
	}
	crop, err := s.repo.GetCrop(ctx, actor.UserID, task.CropID)
	if err != nil {
		return domain.AgronomicTask{}, err
	}
	plan, err := s.repo.GetPlan(ctx, actor.UserID, crop.PlanID)
	if err != nil {
		return domain.AgronomicTask{}, err
	}
	if plan.FarmerID != actor.UserID {
		return domain.AgronomicTask{}, domain.ForbiddenErrorf("Only the crop farmer can update cultivation task status.")
	}
	updated, err := domain.ApplyTaskStatusTransition(task, nextStatus, s.now())
	if err != nil {
		return domain.AgronomicTask{}, err
	}
	return s.repo.UpdateTaskStatus(ctx, actor.UserID, updated)
}

func (s *Service) ListPlotSoilReadings(ctx context.Context, actor domain.Actor, plotID string) ([]domain.SoilReading, error) {
	if err := requireRole(actor, domain.RoleFarmer, domain.RoleLandowner, domain.RoleAgricultureOfficer, domain.RoleEnvironmentalOfficer); err != nil {
		return nil, err
	}
	if !domain.IsValidUUID(plotID) {
		return nil, domain.ValidationErrorf("Plot ID must be a valid UUID.")
	}
	if _, err := s.repo.GetPlot(ctx, actor.UserID, plotID); err != nil {
		return nil, err
	}
	readings, err := s.repo.ListSoilReadings(ctx, actor.UserID, plotID)
	if err != nil {
		return nil, err
	}
	return nonNilSlice(readings), nil
}

func (s *Service) RecordPlotSoilReading(ctx context.Context, actor domain.Actor, plotID string, in domain.CreateSoilReadingInput) (domain.SoilReading, error) {
	if err := requireRole(actor, domain.RoleFarmer, domain.RoleLandowner, domain.RoleAgricultureOfficer, domain.RoleEnvironmentalOfficer); err != nil {
		return domain.SoilReading{}, err
	}
	if !domain.IsValidUUID(plotID) {
		return domain.SoilReading{}, domain.ValidationErrorf("Plot ID must be a valid UUID.")
	}
	plot, err := s.repo.GetPlot(ctx, actor.UserID, plotID)
	if err != nil {
		return domain.SoilReading{}, err
	}
	isOfficer := actor.HasAnyRole(domain.RoleAgricultureOfficer, domain.RoleEnvironmentalOfficer)
	if !isOfficer && plot.OwnerID != actor.UserID {
		authorizedTenant := false
		agreements, err := s.repo.ListAgreements(ctx, actor.UserID)
		if err != nil {
			return domain.SoilReading{}, err
		}
		for _, ag := range agreements {
			if ag.LandID == plot.ID && ag.FarmerID == actor.UserID && ag.Status == "active" {
				authorizedTenant = true
				break
			}
		}
		if !authorizedTenant {
			return domain.SoilReading{}, domain.ForbiddenErrorf("Only the plot owner, active tenant farmer, or inspecting officer can record soil readings.")
		}
	}
	reading, err := domain.NewSoilReading(actor.UserID, plot.ID, in, s.now())
	if err != nil {
		return domain.SoilReading{}, err
	}
	return s.repo.CreateSoilReading(ctx, actor.UserID, reading)
}

func (s *Service) ListCropInputs(ctx context.Context, actor domain.Actor, cropID string) ([]domain.InputApplication, domain.PHIStatus, error) {
	if err := requireRole(actor, domain.RoleFarmer, domain.RoleLandowner, domain.RoleAgricultureOfficer); err != nil {
		return nil, domain.PHIStatus{}, err
	}
	if !domain.IsValidUUID(cropID) {
		return nil, domain.PHIStatus{}, domain.ValidationErrorf("Crop ID must be a valid UUID.")
	}
	if _, err := s.repo.GetCrop(ctx, actor.UserID, cropID); err != nil {
		return nil, domain.PHIStatus{}, err
	}
	apps, err := s.repo.ListInputApplications(ctx, actor.UserID, cropID)
	if err != nil {
		return nil, domain.PHIStatus{}, err
	}
	now := s.now()
	decorated := make([]domain.InputApplication, 0, len(apps))
	for _, app := range apps {
		decorated = append(decorated, domain.DecorateInputPHI(app, now))
	}
	return decorated, domain.EvaluatePHISafety(decorated, now), nil
}

func (s *Service) RecordCropInput(ctx context.Context, actor domain.Actor, cropID string, in domain.CreateInputApplicationInput) (domain.InputApplication, domain.PHIStatus, error) {
	if err := requireRole(actor, domain.RoleFarmer); err != nil {
		return domain.InputApplication{}, domain.PHIStatus{}, err
	}
	if !domain.IsValidUUID(cropID) {
		return domain.InputApplication{}, domain.PHIStatus{}, domain.ValidationErrorf("Crop ID must be a valid UUID.")
	}
	crop, err := s.repo.GetCrop(ctx, actor.UserID, cropID)
	if err != nil {
		return domain.InputApplication{}, domain.PHIStatus{}, err
	}
	plan, err := s.repo.GetPlan(ctx, actor.UserID, crop.PlanID)
	if err != nil {
		return domain.InputApplication{}, domain.PHIStatus{}, err
	}
	if plan.FarmerID != actor.UserID {
		return domain.InputApplication{}, domain.PHIStatus{}, domain.ForbiddenErrorf("Only the crop farmer can record input applications.")
	}
	now := s.now()
	app, err := domain.NewInputApplication(actor.UserID, crop, in, now)
	if err != nil {
		return domain.InputApplication{}, domain.PHIStatus{}, err
	}
	saved, err := s.repo.CreateInputApplication(ctx, actor.UserID, app)
	if err != nil {
		return domain.InputApplication{}, domain.PHIStatus{}, err
	}
	saved = domain.DecorateInputPHI(saved, now)
	allApps, err := s.repo.ListInputApplications(ctx, actor.UserID, crop.ID)
	if err != nil {
		return saved, domain.EvaluatePHISafety([]domain.InputApplication{saved}, now), nil
	}
	return saved, domain.EvaluatePHISafety(allApps, now), nil
}

func (s *Service) GetCropTimeline(ctx context.Context, actor domain.Actor, cropID string) (domain.CropTimeline, error) {
	if err := requireRole(actor, domain.RoleFarmer, domain.RoleLandowner, domain.RoleAgricultureOfficer); err != nil {
		return domain.CropTimeline{}, err
	}
	if !domain.IsValidUUID(cropID) {
		return domain.CropTimeline{}, domain.ValidationErrorf("Crop ID must be a valid UUID.")
	}
	crop, err := s.repo.GetCrop(ctx, actor.UserID, cropID)
	if err != nil {
		return domain.CropTimeline{}, err
	}
	plan, err := s.repo.GetPlan(ctx, actor.UserID, crop.PlanID)
	if err != nil {
		return domain.CropTimeline{}, err
	}
	observations, err := s.repo.ListObservations(ctx, actor.UserID, crop.ID)
	if err != nil {
		return domain.CropTimeline{}, err
	}
	inputs, err := s.repo.ListInputApplications(ctx, actor.UserID, crop.ID)
	if err != nil {
		return domain.CropTimeline{}, err
	}
	baseYield := crop.PredictedYieldKg
	if plan.CultivableExtent > 0 && plan.ExpectedYieldKg > 0 {
		baseYield = plan.ExpectedYieldKg * (crop.PlantedExtent / plan.CultivableExtent)
	}
	return domain.BuildCropTimeline(crop, baseYield, nonNilSlice(observations), nonNilSlice(inputs), s.now()), nil
}

func (s *Service) GetHarvestPassport(ctx context.Context, actor domain.Actor, harvestID string) (domain.HarvestPassport, error) {
	if err := requireRole(actor, passportReaderRoles...); err != nil {
		return domain.HarvestPassport{}, err
	}
	if !domain.IsValidUUID(harvestID) {
		return domain.HarvestPassport{}, domain.ValidationErrorf("Harvest ID must be a valid UUID.")
	}
	bundle, err := s.repo.GetHarvestPassportBundle(ctx, actor.UserID, harvestID)
	if err != nil {
		return domain.HarvestPassport{}, err
	}
	crossStakeholderReader := actor.HasAnyRole(
		domain.RoleAgricultureOfficer,
		domain.RoleBuyer,
		domain.RoleExporter,
		domain.RoleWarehouseOperator,
		domain.RoleConsumerAffairsOfficer,
		domain.RoleAuditor,
	)
	if !crossStakeholderReader && bundle.Plan.FarmerID != actor.UserID && bundle.Plot.OwnerID != actor.UserID {
		return domain.HarvestPassport{}, domain.ErrForbidden
	}
	return domain.BuildHarvestPassport(
		bundle.Harvest,
		bundle.Crop,
		bundle.Plan,
		bundle.Plot,
		nonNilSlice(bundle.SoilReadings),
		nonNilSlice(bundle.Inputs),
		nonNilSlice(bundle.Observations),
		s.now(),
	), nil
}

func (s *Service) computePlanRecommendation(
	ctx context.Context,
	actorID string,
	plot domain.LandPlot,
	in domain.CreatePlanInput,
) (suggestedCrop string, score float64, expectedYieldKg float64, resolvedProfileID string, err error) {
	regions, profiles, err := s.repo.ListReferenceData(ctx, actorID)
	if err != nil {
		return "", 0, 0, "", err
	}
	region, regionProfiles := filterRegionProfiles(plot.RegionID, regions, profiles)
	recommendations := domain.RecommendCrops(plot, region, regionProfiles, in.Season, in.CultivableExtent)

	acres := domain.ExtentToAcres(in.CultivableExtent, plot.ExtentUnit)
	if len(recommendations) > 0 {
		top := recommendations[0]
		suggestedCrop = top.CropName
		score = top.Score
		expectedYieldKg = top.ExpectedYieldKg
	} else {
		suggestedCrop = strings.TrimSpace(in.SelectedCropName)
		score = 72
		expectedYieldKg = acres * maxFloat64(1200, region.AvgYieldKgPerAcre)
	}

	for _, rec := range recommendations {
		if (in.CropProfileID != "" && rec.CropProfileID == in.CropProfileID) ||
			strings.EqualFold(rec.CropName, strings.TrimSpace(in.SelectedCropName)) {
			expectedYieldKg = rec.ExpectedYieldKg
			resolvedProfileID = rec.CropProfileID
			score = rec.Score
			break
		}
	}
	return suggestedCrop, score, expectedYieldKg, resolvedProfileID, nil
}

func (s *Service) lookupStandardDaysToHarvest(ctx context.Context, actorID string, plan domain.CultivationPlan) int {
	_, profiles, err := s.repo.ListReferenceData(ctx, actorID)
	if err == nil {
		for _, p := range profiles {
			if (plan.CropProfileID != "" && p.ID == plan.CropProfileID) || strings.EqualFold(p.CropName, plan.SelectedCropName) {
				if p.StandardDaysToHarvest >= 14 {
					return p.StandardDaysToHarvest
				}
			}
		}
	}
	return 90
}

func filterRegionProfiles(regionID string, regions []domain.RegionProfile, profiles []domain.CropProfile) (domain.RegionProfile, []domain.CropProfile) {
	var selected domain.RegionProfile
	for _, r := range regions {
		if r.ID == regionID {
			selected = r
			break
		}
	}
	filtered := make([]domain.CropProfile, 0)
	for _, p := range profiles {
		if p.RegionID == regionID {
			filtered = append(filtered, p)
		}
	}
	return selected, filtered
}

func nonNilSlice[T any](items []T) []T {
	if items == nil {
		return []T{}
	}
	return items
}

func maxFloat64(a, b float64) float64 {
	if a > b {
		return a
	}
	return b
}
