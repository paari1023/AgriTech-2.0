package application

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/domain"
)

const (
	svcOwnerID       = "10000000-0000-4000-8000-000000000011"
	svcFarmerID      = "10000000-0000-4000-8000-000000000012"
	svcOtherFarmerID = "10000000-0000-4000-8000-000000000013"
	svcLROfficerID   = "10000000-0000-4000-8000-000000000014"
	svcEnvOfficerID  = "10000000-0000-4000-8000-000000000015"
	svcAgriOfficerID = "10000000-0000-4000-8000-000000000016"
	svcRegionID      = "11111111-1111-4111-8111-111111111101"
	svcCropProfileID = "22222222-2222-4222-8222-222222222201"
)

type memoryCroplandRepo struct {
	seq          int
	regions      []domain.RegionProfile
	cropProfiles []domain.CropProfile
	plots        map[string]domain.LandPlot
	agreements   map[string]domain.LandAgreement
	plans        map[string]domain.CultivationPlan
	crops        map[string]domain.Crop
	observations map[string][]domain.CropObservation
	harvests     map[string][]domain.Harvest
	tasks        map[string]domain.AgronomicTask
	soilReadings map[string][]domain.SoilReading
	inputs       map[string][]domain.InputApplication
}

func newMemoryCroplandRepo() *memoryCroplandRepo {
	return &memoryCroplandRepo{
		regions: []domain.RegionProfile{
			{
				ID:                 svcRegionID,
				RegionName:         "Anuradhapura",
				Season:             "Maha",
				PHLevel:            6.4,
				AvgYieldKgPerAcre:  2100,
				AgroEcologicalZone: "Low Country Dry Zone",
			},
		},
		cropProfiles: []domain.CropProfile{
			{
				ID:                     svcCropProfileID,
				RegionID:               svcRegionID,
				CropName:               "Paddy",
				RecommendedVarieties:   []string{"Bg 352", "Bg 300"},
				StandardDaysToHarvest:  105,
				ExpectedYieldPerAcreKg: 2200,
				OptimalSoilTypes:       []string{"clay", "alluvial"},
				WaterRequirement:       "high",
			},
		},
		plots:        make(map[string]domain.LandPlot),
		agreements:   make(map[string]domain.LandAgreement),
		plans:        make(map[string]domain.CultivationPlan),
		crops:        make(map[string]domain.Crop),
		observations: make(map[string][]domain.CropObservation),
		harvests:     make(map[string][]domain.Harvest),
		tasks:        make(map[string]domain.AgronomicTask),
		soilReadings: make(map[string][]domain.SoilReading),
		inputs:       make(map[string][]domain.InputApplication),
	}
}

func (m *memoryCroplandRepo) nextUUID() string {
	m.seq++
	return fmt.Sprintf("90000000-0000-4000-8000-%012d", m.seq)
}

func (m *memoryCroplandRepo) ListReferenceData(context.Context, string) ([]domain.RegionProfile, []domain.CropProfile, error) {
	return m.regions, m.cropProfiles, nil
}

func (m *memoryCroplandRepo) ListPlots(_ context.Context, _ string, filter ports.PlotFilter) ([]domain.LandPlot, error) {
	out := make([]domain.LandPlot, 0, len(m.plots))
	for _, p := range m.plots {
		if filter.AvailableOnly && (!p.Availability || p.VerificationStatus != "verified") {
			continue
		}
		out = append(out, p)
	}
	return out, nil
}

func (m *memoryCroplandRepo) GetPlot(_ context.Context, _ string, plotID string) (domain.LandPlot, error) {
	p, ok := m.plots[plotID]
	if !ok {
		return domain.LandPlot{}, domain.ErrNotFound
	}
	return p, nil
}

func (m *memoryCroplandRepo) CreatePlot(_ context.Context, _ string, plot domain.LandPlot) (domain.LandPlot, error) {
	for _, existing := range m.plots {
		if existing.OwnerID == plot.OwnerID && strings.EqualFold(existing.ParcelReference, plot.ParcelReference) {
			return domain.LandPlot{}, domain.ConflictErrorf("A plot with this parcel reference already exists in your account.")
		}
	}
	plot.ID = m.nextUUID()
	plot.RegionName = "Anuradhapura"
	m.plots[plot.ID] = plot
	return plot, nil
}

func (m *memoryCroplandRepo) UpdatePlot(_ context.Context, _ string, plot domain.LandPlot) (domain.LandPlot, error) {
	m.plots[plot.ID] = plot
	return plot, nil
}

func (m *memoryCroplandRepo) ListAgreements(context.Context, string) ([]domain.LandAgreement, error) {
	out := make([]domain.LandAgreement, 0, len(m.agreements))
	for _, a := range m.agreements {
		out = append(out, a)
	}
	return out, nil
}

func (m *memoryCroplandRepo) GetAgreement(_ context.Context, _ string, id string) (domain.LandAgreement, error) {
	a, ok := m.agreements[id]
	if !ok {
		return domain.LandAgreement{}, domain.ErrNotFound
	}
	return a, nil
}

func (m *memoryCroplandRepo) HasPendingFarmerOverlap(_ context.Context, _, landID, farmerID string, start, end time.Time) (bool, error) {
	for _, a := range m.agreements {
		if a.LandID == landID && a.FarmerID == farmerID && a.Status == "pending" && overlapsDates(a.StartDate, a.EndDate, start, end) {
			return true, nil
		}
	}
	return false, nil
}

func (m *memoryCroplandRepo) SumActiveOverlappingExtent(_ context.Context, _, landID string, start, end time.Time, excludeID string) (float64, error) {
	var total float64
	for _, a := range m.agreements {
		if a.LandID == landID && a.ID != excludeID && a.Status == "active" && overlapsDates(a.StartDate, a.EndDate, start, end) {
			total += a.RequestedExtent
		}
	}
	return total, nil
}

func (m *memoryCroplandRepo) CreateAgreement(_ context.Context, _ string, agreement domain.LandAgreement) (domain.LandAgreement, error) {
	agreement.ID = m.nextUUID()
	if plot, ok := m.plots[agreement.LandID]; ok {
		agreement.PlotTitle = plot.Title
		agreement.ParcelReference = plot.ParcelReference
		agreement.PlotOwnerID = plot.OwnerID
		agreement.ExtentUnit = plot.ExtentUnit
	}
	m.agreements[agreement.ID] = agreement
	return agreement, nil
}

func (m *memoryCroplandRepo) DecideAgreementAtomic(ctx context.Context, actorID, agreementID string, decide ports.AgreementDecisionFunc) (domain.LandAgreement, error) {
	agreement, ok := m.agreements[agreementID]
	if !ok {
		return domain.LandAgreement{}, domain.ErrNotFound
	}
	plot, ok := m.plots[agreement.LandID]
	if !ok {
		return domain.LandAgreement{}, domain.ErrNotFound
	}
	start, _ := domain.ParseISODate(agreement.StartDate)
	end, _ := domain.ParseISODate(agreement.EndDate)
	overlap, _ := m.SumActiveOverlappingExtent(ctx, actorID, plot.ID, start, end, agreement.ID)
	updated, err := decide(plot, agreement, overlap)
	if err != nil {
		return domain.LandAgreement{}, err
	}
	m.agreements[updated.ID] = updated
	return updated, nil
}

func (m *memoryCroplandRepo) UpdateAgreementStatus(_ context.Context, _ string, agreement domain.LandAgreement) (domain.LandAgreement, error) {
	m.agreements[agreement.ID] = agreement
	return agreement, nil
}

func (m *memoryCroplandRepo) ListPlans(context.Context, string) ([]domain.CultivationPlan, error) {
	out := make([]domain.CultivationPlan, 0, len(m.plans))
	for _, p := range m.plans {
		out = append(out, p)
	}
	return out, nil
}

func (m *memoryCroplandRepo) GetPlan(_ context.Context, _, planID string) (domain.CultivationPlan, error) {
	p, ok := m.plans[planID]
	if !ok {
		return domain.CultivationPlan{}, domain.ErrNotFound
	}
	return p, nil
}

func (m *memoryCroplandRepo) CreatePlan(_ context.Context, _ string, plan domain.CultivationPlan) (domain.CultivationPlan, error) {
	plan.ID = m.nextUUID()
	m.plans[plan.ID] = plan
	return plan, nil
}

func (m *memoryCroplandRepo) UpdatePlan(_ context.Context, _ string, plan domain.CultivationPlan) (domain.CultivationPlan, error) {
	m.plans[plan.ID] = plan
	return plan, nil
}

func (m *memoryCroplandRepo) ListCrops(context.Context, string) ([]domain.Crop, error) {
	out := make([]domain.Crop, 0, len(m.crops))
	for _, c := range m.crops {
		out = append(out, c)
	}
	return out, nil
}

func (m *memoryCroplandRepo) GetCrop(_ context.Context, _, cropID string) (domain.Crop, error) {
	c, ok := m.crops[cropID]
	if !ok {
		return domain.Crop{}, domain.ErrNotFound
	}
	return c, nil
}

func (m *memoryCroplandRepo) SumPlanPlantedExtent(_ context.Context, _, planID string) (float64, error) {
	var sum float64
	for _, c := range m.crops {
		if c.PlanID == planID {
			sum += c.PlantedExtent
		}
	}
	return sum, nil
}

func (m *memoryCroplandRepo) CreateCrop(_ context.Context, _ string, crop domain.Crop, milestoneTasks []domain.AgronomicTask) (domain.Crop, error) {
	crop.ID = m.nextUUID()
	m.crops[crop.ID] = crop
	for _, task := range milestoneTasks {
		task.ID = m.nextUUID()
		task.CropID = crop.ID
		m.tasks[task.ID] = task
	}
	return crop, nil
}

func (m *memoryCroplandRepo) ListObservations(_ context.Context, _, cropID string) ([]domain.CropObservation, error) {
	return m.observations[cropID], nil
}

func (m *memoryCroplandRepo) RecordObservation(_ context.Context, _ string, obs domain.CropObservation, crop domain.Crop) (domain.CropObservation, domain.Crop, error) {
	obs.ID = m.nextUUID()
	m.observations[obs.CropID] = append(m.observations[obs.CropID], obs)
	m.crops[crop.ID] = crop
	return obs, crop, nil
}

func (m *memoryCroplandRepo) ListHarvests(_ context.Context, _, cropID string) ([]domain.Harvest, error) {
	return m.harvests[cropID], nil
}

func (m *memoryCroplandRepo) RecordHarvest(_ context.Context, _ string, harvest domain.Harvest, crop domain.Crop) (domain.Harvest, domain.Crop, error) {
	for _, existing := range m.harvests[harvest.CropID] {
		if strings.EqualFold(existing.BatchReference, harvest.BatchReference) {
			return domain.Harvest{}, domain.Crop{}, domain.ConflictErrorf("Harvest batch reference already exists for this crop.")
		}
	}
	harvest.ID = m.nextUUID()
	m.harvests[harvest.CropID] = append(m.harvests[harvest.CropID], harvest)
	m.crops[crop.ID] = crop
	return harvest, crop, nil
}

func (m *memoryCroplandRepo) ListCropTasks(_ context.Context, _, cropID string) ([]domain.AgronomicTask, error) {
	out := make([]domain.AgronomicTask, 0)
	for _, t := range m.tasks {
		if t.CropID == cropID {
			out = append(out, t)
		}
	}
	return out, nil
}

func (m *memoryCroplandRepo) GetTask(_ context.Context, _, taskID string) (domain.AgronomicTask, error) {
	t, ok := m.tasks[taskID]
	if !ok {
		return domain.AgronomicTask{}, domain.ErrNotFound
	}
	return t, nil
}

func (m *memoryCroplandRepo) CreateTask(_ context.Context, _ string, task domain.AgronomicTask) (domain.AgronomicTask, error) {
	task.ID = m.nextUUID()
	m.tasks[task.ID] = task
	return task, nil
}

func (m *memoryCroplandRepo) UpdateTaskStatus(_ context.Context, _ string, task domain.AgronomicTask) (domain.AgronomicTask, error) {
	m.tasks[task.ID] = task
	return task, nil
}

func (m *memoryCroplandRepo) ListSoilReadings(_ context.Context, _, landID string) ([]domain.SoilReading, error) {
	return m.soilReadings[landID], nil
}

func (m *memoryCroplandRepo) CreateSoilReading(_ context.Context, _ string, reading domain.SoilReading) (domain.SoilReading, error) {
	reading.ID = m.nextUUID()
	m.soilReadings[reading.LandID] = append(m.soilReadings[reading.LandID], reading)
	return reading, nil
}

func (m *memoryCroplandRepo) ListInputApplications(_ context.Context, _, cropID string) ([]domain.InputApplication, error) {
	return m.inputs[cropID], nil
}

func (m *memoryCroplandRepo) CreateInputApplication(_ context.Context, _ string, app domain.InputApplication) (domain.InputApplication, error) {
	app.ID = m.nextUUID()
	m.inputs[app.CropID] = append(m.inputs[app.CropID], app)
	return app, nil
}

func (m *memoryCroplandRepo) GetHarvestPassportBundle(_ context.Context, _, harvestID string) (ports.HarvestPassportBundle, error) {
	for cropID, list := range m.harvests {
		for _, h := range list {
			if h.ID == harvestID {
				crop := m.crops[cropID]
				plan := m.plans[crop.PlanID]
				plot := m.plots[plan.LandID]
				return ports.HarvestPassportBundle{
					Harvest:      h,
					Crop:         crop,
					Plan:         plan,
					Plot:         plot,
					SoilReadings: m.soilReadings[plot.ID],
					Inputs:       m.inputs[crop.ID],
					Observations: m.observations[crop.ID],
				}, nil
			}
		}
	}
	return ports.HarvestPassportBundle{}, domain.ErrNotFound
}

func overlapsDates(aStartRaw, aEndRaw string, bStart, bEnd time.Time) bool {
	aStart, err1 := domain.ParseISODate(aStartRaw)
	aEnd, err2 := domain.ParseISODate(aEndRaw)
	if err1 != nil || err2 != nil {
		return false
	}
	return !aStart.After(bEnd) && !aEnd.Before(bStart)
}

func TestFullCroplandVerticalWorkflowAndEdgeCases(t *testing.T) {
	ctx := context.Background()
	repo := newMemoryCroplandRepo()
	fixedNow := time.Date(2026, 12, 7, 9, 0, 0, 0, time.UTC)
	svc := NewService(repo).WithClock(func() time.Time { return fixedNow })

	owner := domain.Actor{UserID: svcOwnerID, Roles: []string{domain.RoleLandowner}}
	farmer := domain.Actor{UserID: svcFarmerID, Roles: []string{domain.RoleFarmer}}
	otherFarmer := domain.Actor{UserID: svcOtherFarmerID, Roles: []string{domain.RoleFarmer}}
	lrOfficer := domain.Actor{UserID: svcLROfficerID, Roles: []string{domain.RoleLandRegistryOfficer}}
	envOfficer := domain.Actor{UserID: svcEnvOfficerID, Roles: []string{domain.RoleEnvironmentalOfficer}}
	agriOfficer := domain.Actor{UserID: svcAgriOfficerID, Roles: []string{domain.RoleAgricultureOfficer}}
	buyerOnly := domain.Actor{UserID: "10000000-0000-4000-8000-000000000099", Roles: []string{"buyer"}}

	// Unauthorized role denied
	if _, err := svc.GetWorkspace(ctx, buyerOnly); !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("expected buyer role forbidden on cropland workspace, got %v", err)
	}

	// 1. Landowner registers plot, dual verification, publish availability
	plot, err := svc.RegisterPlot(ctx, owner, domain.CreatePlotInput{
		RegionID:         svcRegionID,
		Title:            "Kalawewa Canal Block 4",
		ParcelReference:  "ANP-KW-04",
		DeedReference:    "LR-ANP-4412",
		LocationAddress:  "Kalawewa, Anuradhapura",
		Extent:           4.0,
		ExtentUnit:       "acres",
		SoilType:         "clay",
		IrrigationSource: "canal",
		LeaseRateLKR:     80000,
		MinLeaseMonths:   4,
		MaxLeaseMonths:   12,
	})
	if err != nil {
		t.Fatalf("RegisterPlot() error = %v", err)
	}

	plot, err = svc.VerifyPlotOwnership(ctx, lrOfficer, plot.ID, "verified", "Verified against title folio 4412.")
	if err != nil {
		t.Fatalf("VerifyPlotOwnership() error = %v", err)
	}
	plot, err = svc.VerifyPlotSuitability(ctx, envOfficer, plot.ID, "approved", "Irrigated lowland suitable for paddy.")
	if err != nil {
		t.Fatalf("VerifyPlotSuitability() error = %v", err)
	}
	plot, err = svc.SetPlotAvailability(ctx, owner, plot.ID, domain.SetPlotAvailabilityInput{
		Available: true, LeaseRateLKR: 85000, MinLeaseMonths: 4, MaxLeaseMonths: 12,
	})
	if err != nil {
		t.Fatalf("SetPlotAvailability() error = %v", err)
	}

	// 2. Lease request, duplicate overlap prevention, capacity limit, and acceptance
	agreement, err := svc.RequestLeaseAgreement(ctx, farmer, domain.CreateAgreementInput{
		LandID:          plot.ID,
		AgreementType:   "fixed_lease",
		RequestedExtent: 3.0,
		LeaseMonths:     6,
		StartDate:       "2026-12-10",
		ProposedCrop:    "Paddy",
		FixedAmountLKR:  85000,
	})
	if err != nil {
		t.Fatalf("RequestLeaseAgreement() error = %v", err)
	}

	// Duplicate overlapping pending request by same farmer rejected
	if _, err := svc.RequestLeaseAgreement(ctx, farmer, domain.CreateAgreementInput{
		LandID:          plot.ID,
		AgreementType:   "fixed_lease",
		RequestedExtent: 1.0,
		LeaseMonths:     6,
		StartDate:       "2026-12-15",
		ProposedCrop:    "Paddy",
		FixedAmountLKR:  30000,
	}); !errors.Is(err, domain.ErrConflict) {
		t.Fatalf("expected conflict on duplicate overlapping pending request, got %v", err)
	}

	// Second farmer requests 2.0 acres overlapping (only 1.0 acre remains after first is accepted)
	secondReq, err := svc.RequestLeaseAgreement(ctx, otherFarmer, domain.CreateAgreementInput{
		LandID:                plot.ID,
		AgreementType:         "profit_share",
		RequestedExtent:       2.0,
		LeaseMonths:           6,
		StartDate:             "2026-12-12",
		ProposedCrop:          "Paddy",
		ProfitSharePercentage: 30,
	})
	if err != nil {
		t.Fatalf("second RequestLeaseAgreement() error = %v", err)
	}

	agreement, err = svc.DecideLeaseAgreement(ctx, owner, agreement.ID, "accept", "Approved for Maha cycle.")
	if err != nil || agreement.Status != "active" {
		t.Fatalf("DecideLeaseAgreement(accept) err=%v status=%q", err, agreement.Status)
	}

	// Accepting second overlapping request must fail because 3.0 + 2.0 > 4.0 acres
	if _, err := svc.DecideLeaseAgreement(ctx, owner, secondReq.ID, "accept", "Try over-allocate"); !errors.Is(err, domain.ErrConflict) {
		t.Fatalf("expected capacity conflict when over-allocating plot extent, got %v", err)
	}

	// 3. Cultivation plan -> Agri Officer revision request -> farmer resubmit -> approval
	plan, err := svc.CreateCultivationPlan(ctx, farmer, domain.CreatePlanInput{
		LandID:            plot.ID,
		AgreementID:       agreement.ID,
		Title:             "Maha 2026/27 Bg 352 Plan",
		Season:            "Maha",
		SelectedCropName:  "Paddy",
		SelectedVariety:   "Bg 352",
		PlantingStartDate: "2026-12-12",
		PlantingEndDate:   "2026-12-20",
		CultivableExtent:  3.0,
		IrrigationPlan:    "Canal rotation every 4 days.",
		SubmitForReview:   true,
	})
	if err != nil {
		t.Fatalf("CreateCultivationPlan() error = %v", err)
	}
	if plan.AISuggestedCrop != "Paddy" || plan.ExpectedYieldKg <= 0 {
		t.Fatalf("expected deterministic AI crop recommendation and yield, got crop=%q yield=%.2f", plan.AISuggestedCrop, plan.ExpectedYieldKg)
	}

	// Cannot plant crop before plan approval
	if _, err := svc.RegisterCrop(ctx, farmer, domain.CreateCropInput{
		PlanID:        plan.ID,
		PlantedExtent: 3.0,
		PlantedDate:   "2026-12-15",
	}); !errors.Is(err, domain.ErrConflict) {
		t.Fatalf("expected conflict planting crop before plan approval, got %v", err)
	}

	// Agri Officer requests revision
	plan, err = svc.ReviewCultivationPlan(ctx, agriOfficer, plan.ID, "request_revision", "Specify basal and top-dressing fertilizer schedule.")
	if err != nil || plan.ApprovalStatus != "revision_requested" {
		t.Fatalf("ReviewCultivationPlan(request_revision) err=%v status=%q", err, plan.ApprovalStatus)
	}

	// Farmer updates & resubmits -> revision_number increments to 2
	plan, err = svc.UpdateOrResubmitPlan(ctx, farmer, plan.ID, domain.CreatePlanInput{
		Title:             "Maha 2026/27 Bg 352 Plan",
		Season:            "Maha",
		SelectedCropName:  "Paddy",
		SelectedVariety:   "Bg 352",
		PlantingStartDate: "2026-12-12",
		PlantingEndDate:   "2026-12-20",
		CultivableExtent:  3.0,
		IrrigationPlan:    "Canal rotation every 4 days.",
		FertilizerPlan:    "Basal TSP/MOP + split Urea at 2, 5, and 7 weeks.",
		SubmitForReview:   true,
	})
	if err != nil || plan.RevisionNumber != 2 || plan.ApprovalStatus != "submitted" {
		t.Fatalf("UpdateOrResubmitPlan() err=%v rev=%d status=%q", err, plan.RevisionNumber, plan.ApprovalStatus)
	}

	plan, err = svc.ReviewCultivationPlan(ctx, agriOfficer, plan.ID, "approve", "Approved with balanced NPK schedule.")
	if err != nil || plan.ApprovalStatus != "approved" {
		t.Fatalf("ReviewCultivationPlan(approve) err=%v status=%q", err, plan.ApprovalStatus)
	}

	// 4. Crop planting, auto-tasks, soil/inputs, PHI guard, timeline, harvest, and batch passport
	crop, err := svc.RegisterCrop(ctx, farmer, domain.CreateCropInput{
		PlanID:        plan.ID,
		PlantedExtent: 3.0,
		PlantedDate:   "2026-12-15",
	})
	if err != nil || crop.DaysToHarvest != 105 {
		t.Fatalf("RegisterCrop() err=%v days=%d", err, crop.DaysToHarvest)
	}

	autoTasks, err := svc.ListCropTasks(ctx, farmer, crop.ID)
	if err != nil || len(autoTasks) != 6 {
		t.Fatalf("expected 6 auto-generated seasonal tasks on crop registration, err=%v count=%d", err, len(autoTasks))
	}
	customTask, err := svc.CreateCropTask(ctx, farmer, crop.ID, domain.CreateTaskInput{
		TaskType: "custom",
		Title:    "Check Bird Netting & Bunds",
		DueDate:  "2027-01-10",
	})
	if err != nil {
		t.Fatalf("CreateCropTask() err=%v", err)
	}
	if updatedTask, err := svc.UpdateTaskStatus(ctx, farmer, customTask.ID, "completed"); err != nil || updatedTask.Status != "completed" {
		t.Fatalf("UpdateTaskStatus() err=%v task=%+v", err, updatedTask)
	}

	// Soil reading by active tenant farmer succeeds; unrelated farmer forbidden
	if _, err := svc.RecordPlotSoilReading(ctx, otherFarmer, plot.ID, domain.CreateSoilReadingInput{
		PHLevel: 6.4, MoisturePct: 40,
	}); !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("expected unrelated farmer forbidden from recording plot soil reading, got %v", err)
	}
	if _, err := svc.RecordPlotSoilReading(ctx, farmer, plot.ID, domain.CreateSoilReadingInput{
		PHLevel: 6.4, MoisturePct: 48, NPKNotes: "Good puddled soil moisture.",
	}); err != nil {
		t.Fatalf("RecordPlotSoilReading() err=%v", err)
	}

	// Record pesticide input with 21-day PHI on 2027-03-15 -> safe on 2027-04-05
	if _, _, err := svc.RecordCropInput(ctx, farmer, crop.ID, domain.CreateInputApplicationInput{
		InputType:              "pesticide",
		ProductName:            "Tricyclazole 75WP",
		Quantity:               0.9,
		Unit:                   "kg",
		AppliedDate:            "2027-03-15",
		PreHarvestIntervalDays: 21,
		Notes:                  "Panicle blast protection.",
	}); err != nil {
		t.Fatalf("RecordCropInput() err=%v", err)
	}

	obs, crop, err := svc.RecordCropObservation(ctx, farmer, crop.ID, domain.RecordObservationInput{
		StageObserved:     "vegetative",
		LeafDiscoloration: "yellowing",
		LesionCoveragePct: 5,
		CanopyVigorPct:    82,
		Notes:             "Mild nitrogen yellowing in corner bund.",
	})
	if err != nil || obs.IssueType != "nutrient_deficiency" {
		t.Fatalf("RecordCropObservation() err=%v issue=%q", err, obs.IssueType)
	}

	timeline, err := svc.GetCropTimeline(ctx, farmer, crop.ID)
	if err != nil || len(timeline.Milestones) != 4 || len(timeline.Trends) != 1 {
		t.Fatalf("GetCropTimeline() err=%v milestones=%d trends=%d", err, len(timeline.Milestones), len(timeline.Trends))
	}

	// Harvest on 2027-03-30 MUST fail due to active PHI until 2027-04-05
	if _, _, err := svc.RecordHarvest(ctx, farmer, crop.ID, domain.RecordHarvestInput{
		BatchReference: "ANP-M26-EARLY",
		HarvestDate:    "2027-03-30",
		ActualQtyKg:    6800,
		QualityGrade:   "A",
		HarvestStatus:  "completed",
	}); !errors.Is(err, domain.ErrConflict) {
		t.Fatalf("expected active PHI conflict blocking harvest on 2027-03-30, got %v", err)
	}

	// Harvest on 2027-04-06 (after PHI elapsed) succeeds
	harvest, crop, err := svc.RecordHarvest(ctx, farmer, crop.ID, domain.RecordHarvestInput{
		BatchReference: "ANP-M26-001",
		HarvestDate:    "2027-04-06",
		ActualQtyKg:    6800,
		LossQtyKg:      120,
		QualityGrade:   "A",
		HarvestStatus:  "completed",
	})
	if err != nil || crop.GrowthStage != "harvested" || harvest.ActualQtyKg != 6800 {
		t.Fatalf("RecordHarvest() err=%v stage=%q qty=%.2f", err, crop.GrowthStage, harvest.ActualQtyKg)
	}

	// Downstream buyer can inspect the Harvest Batch Passport, while unrelated farmer is denied
	if _, err := svc.GetHarvestPassport(ctx, otherFarmer, harvest.ID); !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("expected unrelated farmer denied harvest passport, got %v", err)
	}
	passport, err := svc.GetHarvestPassport(ctx, buyerOnly, harvest.ID)
	if err != nil || passport.Harvest.BatchReference != "ANP-M26-001" || !passport.InputCompliance.PHICompliantAtHarvest {
		t.Fatalf("GetHarvestPassport(buyer) err=%v passport=%+v", err, passport)
	}
}
