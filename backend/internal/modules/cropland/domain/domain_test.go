package domain

import (
	"encoding/base64"
	"errors"
	"strings"
	"testing"
	"time"
)

const (
	testOwnerID   = "10000000-0000-4000-8000-000000000001"
	testFarmerID  = "10000000-0000-4000-8000-000000000002"
	testLROfficer = "10000000-0000-4000-8000-000000000003"
	testEnvOff    = "10000000-0000-4000-8000-000000000004"
	testAgriOff   = "10000000-0000-4000-8000-000000000005"
	testRegionID  = "11111111-1111-4111-8111-111111111101"
	testCropID    = "30000000-0000-4000-8000-000000000001"
)

func TestLandPlotDualVerificationAndAvailabilityGates(t *testing.T) {
	now := time.Date(2026, 12, 7, 10, 0, 0, 0, time.UTC)
	lat := 8.3114
	PlotRejectHalfCoord := CreatePlotInput{
		RegionID:         testRegionID,
		Title:            "Mihintale Paddy Block",
		ParcelReference:  "ANP-2026-10",
		DeedReference:    "LR-99881",
		LocationAddress:  "Mihintale, Anuradhapura",
		Extent:           5.0,
		ExtentUnit:       "acres",
		SoilType:         "clay",
		IrrigationSource: "canal",
		Latitude:         &lat,
	}
	if _, err := NewLandPlot(testOwnerID, PlotRejectHalfCoord); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected validation error for missing longitude, got %v", err)
	}

	lng := 80.4037
	PlotRejectHalfCoord.Longitude = &lng
	plot, err := NewLandPlot(testOwnerID, PlotRejectHalfCoord)
	if err != nil {
		t.Fatalf("NewLandPlot() error = %v", err)
	}
	plot.ID = "20000000-0000-4000-8000-000000000001"

	// Cannot publish unverified plot
	if _, err := ApplyPlotAvailability(plot, testOwnerID, SetPlotAvailabilityInput{Available: true}); !errors.Is(err, ErrConflict) {
		t.Fatalf("expected conflict publishing pending plot, got %v", err)
	}

	// Self-verification is blocked
	if _, err := ApplyOwnershipVerification(plot, testOwnerID, "verified", "own deed", now); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden self ownership verification, got %v", err)
	}

	// Step 1: Land Registry verifies ownership -> partially_verified
	plot, err = ApplyOwnershipVerification(plot, testLROfficer, "verified", "Deed matches extract 99881.", now)
	if err != nil {
		t.Fatalf("ApplyOwnershipVerification() error = %v", err)
	}
	if plot.VerificationStatus != "partially_verified" {
		t.Fatalf("VerificationStatus = %q; want partially_verified", plot.VerificationStatus)
	}
	if _, err := ApplyPlotAvailability(plot, testOwnerID, SetPlotAvailabilityInput{Available: true}); !errors.Is(err, ErrConflict) {
		t.Fatalf("expected conflict publishing partially verified plot, got %v", err)
	}

	// Step 2: Environmental Officer approves suitability -> verified
	plot, err = ApplySuitabilityVerification(plot, testEnvOff, "approved", "Canal buffer compliant.", now)
	if err != nil {
		t.Fatalf("ApplySuitabilityVerification() error = %v", err)
	}
	if plot.VerificationStatus != "verified" || plot.VerifiedDate == nil {
		t.Fatalf("expected verified plot with timestamp, got status=%q date=%v", plot.VerificationStatus, plot.VerifiedDate)
	}

	// Owner publishes plot
	plot, err = ApplyPlotAvailability(plot, testOwnerID, SetPlotAvailabilityInput{
		Available: true, LeaseRateLKR: 60000, MinLeaseMonths: 4, MaxLeaseMonths: 18,
	})
	if err != nil || !plot.Availability {
		t.Fatalf("ApplyPlotAvailability() err=%v available=%v", err, plot.Availability)
	}

	// Subsequent environmental rejection automatically revokes verified status and lease availability
	plot, err = ApplySuitabilityVerification(plot, testEnvOff, "rejected", "Floodplain contamination hazard.", now)
	if err != nil {
		t.Fatalf("ApplySuitabilityVerification(rejected) error = %v", err)
	}
	if plot.VerificationStatus != "rejected" || plot.Availability {
		t.Fatalf("expected rejected & unpublished plot, got status=%q availability=%v", plot.VerificationStatus, plot.Availability)
	}
}

func TestPhotoInspectionValidatesMagicBytesAndDiagnosesDisease(t *testing.T) {
	now := time.Date(2026, 12, 7, 10, 0, 0, 0, time.UTC)
	crop := Crop{
		ID:                  testCropID,
		PlanID:              "40000000-0000-4000-8000-000000000001",
		CropName:            "Paddy",
		Variety:             "Bg 352",
		PlantedExtent:       2.0,
		PlantedDate:         "2026-11-01",
		DaysToHarvest:       105,
		ExpectedHarvestDate: "2027-02-14",
		PredictedYieldKg:    4400,
		GrowthStage:         "vegetative",
		HealthStatus:        "healthy",
	}

	// Spoofed JPEG header should be rejected
	fakeJPEG := "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString([]byte("not-a-real-jpeg-file-payload"))
	if _, _, err := DiagnoseAndBuildObservation(testFarmerID, crop, 4400, RecordObservationInput{
		StageObserved:  "flowering",
		PhotoDataURL:   fakeJPEG,
		CanopyVigorPct: 90,
	}, now); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected validation error for spoofed JPEG magic bytes, got %v", err)
	}

	// Real JPEG header bytes + brown_spots & lesion coverage -> fungal_blight diagnosis + disease_alert
	validJPEGBytes := append([]byte{0xFF, 0xD8, 0xFF, 0xE0}, bytesRepeatPattern(48)...)
	validJPEG := "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(validJPEGBytes)

	obs, updatedCrop, err := DiagnoseAndBuildObservation(testFarmerID, crop, 4400, RecordObservationInput{
		StageObserved:     "flowering",
		PhotoDataURL:      validJPEG,
		LeafDiscoloration: "brown_spots",
		LesionCoveragePct: 30,
		CanopyVigorPct:    70,
		Notes:             "Brown lesions spreading along lower blades.",
	}, now)
	if err != nil {
		t.Fatalf("DiagnoseAndBuildObservation() error = %v", err)
	}
	if obs.IssueType != "fungal_blight" || (obs.Severity != "high" && obs.Severity != "critical") {
		t.Fatalf("unexpected diagnosis issue=%q severity=%q", obs.IssueType, obs.Severity)
	}
	if !strings.HasPrefix(obs.ImagePath, "observations/"+testCropID+"/") || obs.PhotoSHA256 == "" {
		t.Fatalf("expected computed image path and sha256, got path=%q sha=%q", obs.ImagePath, obs.PhotoSHA256)
	}
	if updatedCrop.AlertLevel != "disease_alert" || updatedCrop.PredictedYieldKg >= 4400 {
		t.Fatalf("expected disease_alert and reduced yield forecast, got alert=%q yield=%.2f", updatedCrop.AlertLevel, updatedCrop.PredictedYieldKg)
	}

	// Cannot regress growth stage backward
	if _, _, err := DiagnoseAndBuildObservation(testFarmerID, updatedCrop, 4400, RecordObservationInput{
		StageObserved:  "germination",
		CanopyVigorPct: 95,
	}, now); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected stage regression error, got %v", err)
	}
}

func TestRecommendCropsAndHarvestDateRules(t *testing.T) {
	plot := LandPlot{
		Extent:            3.0,
		ExtentUnit:        "acres",
		SoilType:          "clay",
		IrrigationSource:  "canal",
		SuitabilityStatus: "approved",
	}
	region := RegionProfile{
		ID:         testRegionID,
		RegionName: "Anuradhapura",
		Season:     "Maha",
		PHLevel:    6.4,
	}
	profiles := []CropProfile{
		{
			ID:                     "22222222-2222-4222-8222-222222222201",
			RegionID:               testRegionID,
			CropName:               "Paddy",
			RecommendedVarieties:   []string{"Bg 352"},
			StandardDaysToHarvest:  105,
			ExpectedYieldPerAcreKg: 2200,
			OptimalSoilTypes:       []string{"clay", "alluvial"},
			WaterRequirement:       "high",
		},
		{
			ID:                     "22222222-2222-4222-8222-222222222203",
			RegionID:               testRegionID,
			CropName:               "Green Gram",
			RecommendedVarieties:   []string{"MI 6"},
			StandardDaysToHarvest:  65,
			ExpectedYieldPerAcreKg: 540,
			OptimalSoilTypes:       []string{"sandy_loam"},
			WaterRequirement:       "low",
		},
	}

	recs := RecommendCrops(plot, region, profiles, "Maha", 3.0)
	if len(recs) != 2 || recs[0].CropName != "Paddy" || recs[0].Score <= recs[1].Score {
		t.Fatalf("expected Paddy ranked first with higher score, got %+v", recs)
	}

	crop := Crop{
		ID:                  testCropID,
		CropName:            "Paddy",
		Variety:             "Bg 352",
		PlantedDate:         "2026-10-15",
		ExpectedHarvestDate: "2027-01-28",
		PredictedYieldKg:    6000,
		GrowthStage:         "maturation",
	}
	now := time.Date(2027, 1, 29, 8, 0, 0, 0, time.UTC)

	// Harvest date before planted date is rejected
	if _, _, err := NewHarvest(testFarmerID, crop, RecordHarvestInput{
		BatchReference: "BATCH-01",
		HarvestDate:    "2026-10-10",
		ActualQtyKg:    5800,
		QualityGrade:   "A",
		HarvestStatus:  "completed",
	}, now); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected validation error for harvest preceding planting, got %v", err)
	}

	harvest, harvestedCrop, err := NewHarvest(testFarmerID, crop, RecordHarvestInput{
		BatchReference: "BATCH-01",
		HarvestDate:    "2027-01-29",
		ActualQtyKg:    6450,
		LossQtyKg:      100,
		QualityGrade:   "A",
		HarvestStatus:  "completed",
	}, now)
	if err != nil {
		t.Fatalf("NewHarvest() error = %v", err)
	}
	if harvest.SurplusQtyKg != 350 || harvestedCrop.GrowthStage != "harvested" {
		t.Fatalf("expected surplus 350 kg and harvested stage, got surplus=%.2f stage=%q", harvest.SurplusQtyKg, harvestedCrop.GrowthStage)
	}
}

func bytesRepeatPattern(length int) []byte {
	out := make([]byte, length)
	for i := range out {
		out[i] = byte((i * 37) % 251)
	}
	return out
}

func TestSeasonalTasksSoilInputsPHIGuardTimelineAndBatchPassport(t *testing.T) {
	now := time.Date(2026, 12, 20, 9, 0, 0, 0, time.UTC)
	crop := Crop{
		ID:                  testCropID,
		PlanID:              "40000000-0000-4000-8000-000000000001",
		CropName:            "Paddy",
		Variety:             "Bg 352",
		PlantedExtent:       3.0,
		PlantedDate:         "2026-12-15",
		DaysToHarvest:       105,
		ExpectedHarvestDate: "2027-03-30",
		PredictedYieldKg:    6600,
		GrowthStage:         "flowering",
		HealthStatus:        "healthy",
	}

	// 1. Auto-generated milestone tasks
	tasks := GenerateSeasonalMilestoneTasks(testFarmerID, crop, now)
	if len(tasks) != 6 {
		t.Fatalf("expected 6 seasonal milestone tasks, got %d", len(tasks))
	}
	if tasks[0].TaskType != "land_prep" || tasks[0].Status != "completed" || !tasks[0].AutoGenerated {
		t.Fatalf("unexpected land_prep task: %+v", tasks[0])
	}

	// Past due pending custom task normalizes to overdue
	overdueTask, err := NewCustomAgronomicTask(testFarmerID, crop, CreateTaskInput{
		TaskType: "custom",
		Title:    "Clear South Bund Drain",
		DueDate:  "2026-12-18",
	}, now)
	if err != nil || overdueTask.Status != "overdue" {
		t.Fatalf("expected overdue status for past-due custom task, err=%v status=%q", err, overdueTask.Status)
	}
	completedTask, err := ApplyTaskStatusTransition(overdueTask, "completed", now)
	if err != nil || completedTask.Status != "completed" || completedTask.CompletedAt == nil {
		t.Fatalf("expected completed task with timestamp, err=%v task=%+v", err, completedTask)
	}

	// 2. Soil reading bounds
	if _, err := NewSoilReading(testFarmerID, "20000000-0000-4000-8000-000000000001", CreateSoilReadingInput{
		PHLevel:     15.2,
		MoisturePct: 40,
	}, now); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected validation error for out-of-range soil pH, got %v", err)
	}
	soil, err := NewSoilReading(testFarmerID, "20000000-0000-4000-8000-000000000001", CreateSoilReadingInput{
		PHLevel:     6.3,
		MoisturePct: 46.5,
		NPKNotes:    "Optimal root moisture",
	}, now)
	if err != nil || soil.PHLevel != 6.3 {
		t.Fatalf("NewSoilReading() err=%v soil=%+v", err, soil)
	}

	// 3. Pesticide requires PHI >= 1 day and blocks early harvest
	if _, err := NewInputApplication(testFarmerID, crop, CreateInputApplicationInput{
		InputType:              "pesticide",
		ProductName:            "Copper Fungicide",
		Quantity:               1.2,
		Unit:                   "kg",
		AppliedDate:            "2026-12-18",
		PreHarvestIntervalDays: 0,
	}, now); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected validation error for zero-PHI pesticide, got %v", err)
	}

	pesticide, err := NewInputApplication(testFarmerID, crop, CreateInputApplicationInput{
		InputType:              "pesticide",
		ProductName:            "Mancozeb 80WP",
		Quantity:               1.5,
		Unit:                   "kg",
		AppliedDate:            "2026-12-18",
		PreHarvestIntervalDays: 14,
	}, now)
	if err != nil || pesticide.SafeHarvestDate != "2027-01-01" || !pesticide.PHIActive || pesticide.PHIRemainingDays != 12 {
		t.Fatalf("unexpected PHI calculation: err=%v app=%+v", err, pesticide)
	}

	if err := CheckHarvestPHICompliance([]InputApplication{pesticide}, "2026-12-28"); !errors.Is(err, ErrConflict) {
		t.Fatalf("expected PHI conflict on early harvest date, got %v", err)
	}
	if err := CheckHarvestPHICompliance([]InputApplication{pesticide}, "2027-01-02"); err != nil {
		t.Fatalf("expected PHI compliance after safe harvest date, got %v", err)
	}

	// 4. Multi-stage timeline & Harvest Batch Passport
	obs := []CropObservation{
		{
			ID:                "obs-1",
			CropID:            crop.ID,
			ObservedDate:      time.Date(2026, 12, 17, 8, 0, 0, 0, time.UTC),
			StageObserved:     "vegetative",
			CanopyVigorPct:    88,
			LesionCoveragePct: 4,
			IssueType:         "none",
			Severity:          "none",
		},
		{
			ID:                "obs-2",
			CropID:            crop.ID,
			ObservedDate:      time.Date(2026, 12, 19, 8, 0, 0, 0, time.UTC),
			StageObserved:     "flowering",
			CanopyVigorPct:    84,
			LesionCoveragePct: 12,
			IssueType:         "fungal_blight",
			Severity:          "moderate",
		},
	}
	timeline := BuildCropTimeline(crop, 6600, obs, []InputApplication{pesticide}, now)
	if len(timeline.Milestones) != 4 || timeline.Milestones[2].Stage != "flowering" || timeline.Milestones[2].Status != "current" {
		t.Fatalf("unexpected timeline milestones: %+v", timeline.Milestones)
	}
	if len(timeline.Trends) != 2 || timeline.PHIStatus.Clear {
		t.Fatalf("expected 2 trend points and active PHI on timeline: %+v", timeline)
	}

	passport := BuildHarvestPassport(
		Harvest{
			ID:             "harv-1",
			CropID:         crop.ID,
			BatchReference: "ANP-PASS-01",
			PredictedQtyKg: 6600,
			ActualQtyKg:    6720,
			HarvestDate:    "2027-03-30",
			QualityGrade:   "A",
			HarvestStatus:  "completed",
			Unit:           "kg",
		},
		crop,
		CultivationPlan{
			ID:                    crop.PlanID,
			Title:                 "Maha Plan",
			Season:                "Maha",
			ApprovalStatus:        "approved",
			ApprovedDate:          "2026-12-10",
			AISuggestedCrop:       "Paddy",
			AIRecommendationScore: 95,
			RevisionNumber:        1,
		},
		LandPlot{
			ID:                 "20000000-0000-4000-8000-000000000001",
			Title:              "Mihintale Block",
			ParcelReference:    "ANP-01",
			DeedReference:      "LR-01",
			ExtentUnit:         "acres",
			OwnershipStatus:    "verified",
			SuitabilityStatus:  "approved",
			VerificationStatus: "verified",
		},
		[]SoilReading{soil},
		[]InputApplication{pesticide},
		obs,
		now,
	)
	if !passport.InputCompliance.PHICompliantAtHarvest || !passport.HealthHistory.ReadyForDownstream || passport.Plot.LatestSoilReading == nil {
		t.Fatalf("unexpected batch passport compliance state: %+v", passport)
	}
}

func TestRefreshCropAlertPreservesDiagnosticMessageWithoutLatestObservation(t *testing.T) {
	now := time.Date(2026, 12, 20, 9, 0, 0, 0, time.UTC)

	diseasedCrop := Crop{
		ID:                  testCropID,
		CropName:            "Paddy",
		ExpectedHarvestDate: "2027-02-20",
		GrowthStage:         "flowering",
		HealthStatus:        "diseased",
		AlertLevel:          "disease_alert",
		AlertMessage:        "Fungal blight detected on lower leaves — apply copper fungicide.",
	}
	refreshedDiseased := RefreshCropAlert(diseasedCrop, nil, now)
	if refreshedDiseased.AlertLevel != "disease_alert" {
		t.Fatalf("AlertLevel = %q; want disease_alert", refreshedDiseased.AlertLevel)
	}
	if refreshedDiseased.AlertMessage != diseasedCrop.AlertMessage {
		t.Fatalf("AlertMessage = %q; want preserved diagnostic %q", refreshedDiseased.AlertMessage, diseasedCrop.AlertMessage)
	}

	watchCrop := Crop{
		ID:                  testCropID,
		CropName:            "Paddy",
		ExpectedHarvestDate: "2027-02-20",
		GrowthStage:         "vegetative",
		HealthStatus:        "watch",
		AlertLevel:          "disease_alert",
		AlertMessage:        "Mild leaf yellowing observed; verify urea top-dressing.",
	}
	refreshedWatch := RefreshCropAlert(watchCrop, nil, now)
	if refreshedWatch.AlertLevel != "disease_alert" {
		t.Fatalf("AlertLevel = %q; want disease_alert", refreshedWatch.AlertLevel)
	}
	if refreshedWatch.AlertMessage != watchCrop.AlertMessage {
		t.Fatalf("AlertMessage = %q; want preserved watch message %q", refreshedWatch.AlertMessage, watchCrop.AlertMessage)
	}
}
