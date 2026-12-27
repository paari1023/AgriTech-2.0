package domain

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"sort"
	"strings"
	"time"
)

const MaxPhotoBytes = 350 * 1024

func ExtentToAcres(extent float64, unit string) float64 {
	switch strings.ToLower(strings.TrimSpace(unit)) {
	case "hectares":
		return extent * 2.47105
	case "perches":
		return extent / 160.0
	default:
		return extent
	}
}

// RecommendCrops scores regional CropProfiles deterministically against a plot's
// soil, irrigation, environmental suitability, and target season.
func RecommendCrops(
	plot LandPlot,
	region RegionProfile,
	profiles []CropProfile,
	season string,
	cultivableExtent float64,
) []CropRecommendation {
	acres := ExtentToAcres(cultivableExtent, plot.ExtentUnit)
	if acres <= 0 {
		acres = ExtentToAcres(plot.Extent, plot.ExtentUnit)
	}
	targetSeason := strings.TrimSpace(season)
	if targetSeason == "" {
		targetSeason = region.Season
	}
	plotSoil := strings.ToLower(strings.TrimSpace(plot.SoilType))
	irrigation := strings.ToLower(strings.TrimSpace(plot.IrrigationSource))

	recommendations := make([]CropRecommendation, 0, len(profiles))
	for _, profile := range profiles {
		score := 0.0
		reasons := make([]string, 0, 4)

		// 1. Soil compatibility (up to 35 points)
		soilMatched := false
		for _, optimal := range profile.OptimalSoilTypes {
			if strings.EqualFold(optimal, plotSoil) {
				soilMatched = true
				break
			}
		}
		if soilMatched {
			score += 35
			reasons = append(reasons, fmt.Sprintf("%s soil matches optimal root profile", strings.ReplaceAll(plotSoil, "_", " ")))
		} else if plotSoil == "loamy" || plotSoil == "alluvial" {
			score += 22
			reasons = append(reasons, fmt.Sprintf("%s soil offers adaptable drainage", plotSoil))
		} else {
			score += 10
			reasons = append(reasons, "requires soil amendment monitoring")
		}

		// 2. Water & irrigation alignment (up to 25 points)
		switch profile.WaterRequirement {
		case "high":
			if irrigation == "canal" || irrigation == "reservoir" {
				score += 25
				reasons = append(reasons, fmt.Sprintf("%s supply supports high water demand", irrigation))
			} else if irrigation == "well" || irrigation == "drip" {
				score += 15
				reasons = append(reasons, "supplemental pumping required during peak tillering")
			} else {
				score += 6
				reasons = append(reasons, "rainfed supply carries drought risk for high-water crop")
			}
		case "moderate":
			if irrigation != "rainfed" {
				score += 25
				reasons = append(reasons, fmt.Sprintf("%s irrigation stabilizes moisture", irrigation))
			} else {
				score += 16
				reasons = append(reasons, "viable under seasonal rainfall with mulching")
			}
		default: // low
			score += 24
			reasons = append(reasons, "water-efficient crop resilient to dry spells")
		}

		// 3. Seasonal fit (up to 25 points)
		if strings.EqualFold(region.Season, "All-Year") || strings.EqualFold(region.Season, targetSeason) {
			score += 25
			reasons = append(reasons, fmt.Sprintf("aligned with %s regional season", region.RegionName))
		} else {
			score += 14
			reasons = append(reasons, fmt.Sprintf("off-peak season (%s) requires staggered scheduling", targetSeason))
		}

		// 4. Soil pH & environmental status (up to 15 points)
		if region.PHLevel >= 5.5 && region.PHLevel <= 7.2 {
			score += 15
		} else {
			score += 9
		}
		if plot.SuitabilityStatus == "restricted" {
			score -= 8
			reasons = append(reasons, "environmental buffer conditions apply")
		}
		if score < 5 {
			score = 5
		}
		if score > 100 {
			score = 100
		}

		yieldMultiplier := 0.72 + (score/100.0)*0.33
		expectedYield := round2(acres * profile.ExpectedYieldPerAcreKg * yieldMultiplier)

		varieties := append([]string(nil), profile.RecommendedVarieties...)
		recommendations = append(recommendations, CropRecommendation{
			CropProfileID:         profile.ID,
			CropName:              profile.CropName,
			RecommendedVarieties:  varieties,
			Score:                 round2(score),
			StandardDaysToHarvest: profile.StandardDaysToHarvest,
			ExpectedYieldKg:       expectedYield,
			WaterRequirement:      profile.WaterRequirement,
			Rationale:             strings.Join(reasons, "; ") + ".",
		})
	}

	sort.SliceStable(recommendations, func(i, j int) bool {
		if recommendations[i].Score == recommendations[j].Score {
			return recommendations[i].ExpectedYieldKg > recommendations[j].ExpectedYieldKg
		}
		return recommendations[i].Score > recommendations[j].Score
	})
	return recommendations
}

type RecordObservationInput struct {
	StageObserved     string
	PhotoDataURL      string
	LeafDiscoloration string
	LesionCoveragePct float64
	CanopyVigorPct    float64
	Notes             string
}

type PhotoInspection struct {
	DataURL       string
	MimeType      string
	SHA256        string
	StoragePath   string
	ByteLength    int
	VisualEntropy float64
}

func InspectPhotoDataURL(cropID, rawDataURL string) (PhotoInspection, error) {
	trimmed := strings.TrimSpace(rawDataURL)
	if trimmed == "" {
		return PhotoInspection{}, nil
	}
	comma := strings.IndexByte(trimmed, ',')
	if comma < 0 || !strings.HasPrefix(trimmed[:comma], "data:") || !strings.HasSuffix(trimmed[:comma], ";base64") {
		return PhotoInspection{}, ValidationErrorf("Photo must be a base64 data URL (JPEG, PNG, or WebP).")
	}
	mimeType := strings.TrimSuffix(strings.TrimPrefix(trimmed[:comma], "data:"), ";base64")
	var ext string
	switch mimeType {
	case "image/jpeg":
		ext = "jpg"
	case "image/png":
		ext = "png"
	case "image/webp":
		ext = "webp"
	default:
		return PhotoInspection{}, ValidationErrorf("Unsupported photo format %q; upload JPEG, PNG, or WebP.", mimeType)
	}

	decoded, err := base64.StdEncoding.DecodeString(trimmed[comma+1:])
	if err != nil {
		return PhotoInspection{}, ValidationErrorf("Photo base64 payload is malformed.")
	}
	if len(decoded) < 16 {
		return PhotoInspection{}, ValidationErrorf("Uploaded photo is too small to be a valid image.")
	}
	if len(decoded) > MaxPhotoBytes {
		return PhotoInspection{}, ValidationErrorf("Photo must be 350 KB or smaller.")
	}

	switch mimeType {
	case "image/jpeg":
		if !bytes.HasPrefix(decoded, []byte{0xFF, 0xD8, 0xFF}) {
			return PhotoInspection{}, ValidationErrorf("Photo content does not match a valid JPEG header.")
		}
	case "image/png":
		if !bytes.HasPrefix(decoded, []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}) {
			return PhotoInspection{}, ValidationErrorf("Photo content does not match a valid PNG header.")
		}
	case "image/webp":
		if len(decoded) < 16 || !bytes.Equal(decoded[:4], []byte("RIFF")) || !bytes.Equal(decoded[8:12], []byte("WEBP")) {
			return PhotoInspection{}, ValidationErrorf("Photo content does not match a valid WebP header.")
		}
	}

	sum := sha256.Sum256(decoded)
	digest := hex.EncodeToString(sum[:])

	// Measure byte dispersion in the image body as a deterministic visual contrast signal.
	var transitions int
	sampleLimit := len(decoded)
	if sampleLimit > 4096 {
		sampleLimit = 4096
	}
	for i := 1; i < sampleLimit; i++ {
		diff := int(decoded[i]) - int(decoded[i-1])
		if diff > 28 || diff < -28 {
			transitions++
		}
	}
	contrast := float64(transitions) / float64(sampleLimit)

	return PhotoInspection{
		DataURL:       trimmed,
		MimeType:      mimeType,
		SHA256:        digest,
		StoragePath:   fmt.Sprintf("observations/%s/%s.%s", cropID, digest[:16], ext),
		ByteLength:    len(decoded),
		VisualEntropy: contrast,
	}, nil
}

// DiagnoseAndBuildObservation validates field observations + optional leaf/canopy photo,
// classifies crop disease/defects, and updates the crop's growth stage, health, yield forecast, and alerts.
func DiagnoseAndBuildObservation(
	actorID string,
	crop Crop,
	baseExpectedYieldKg float64,
	in RecordObservationInput,
	now time.Time,
) (CropObservation, Crop, error) {
	if !IsValidUUID(actorID) {
		return CropObservation{}, Crop{}, ErrUnauthenticated
	}
	if crop.GrowthStage == "harvested" {
		return CropObservation{}, Crop{}, ConflictErrorf("Cannot record growth observations after final harvest is completed.")
	}

	stage := strings.ToLower(strings.TrimSpace(in.StageObserved))
	nextOrder, ok := growthStageOrder[stage]
	if !ok || stage == "harvested" {
		return CropObservation{}, Crop{}, ValidationErrorf("Stage observed must be germination, vegetative, flowering, fruiting, maturation, or harvest_ready.")
	}
	currentOrder := growthStageOrder[crop.GrowthStage]
	if nextOrder < currentOrder {
		return CropObservation{}, Crop{}, ValidationErrorf("Observed stage (%s) cannot regress earlier than current crop stage (%s).", stage, crop.GrowthStage)
	}

	discoloration := strings.ToLower(strings.TrimSpace(in.LeafDiscoloration))
	if discoloration == "" {
		discoloration = "none"
	}
	validDiscolorations := map[string]struct{}{
		"none": {}, "yellowing": {}, "brown_spots": {}, "black_lesions": {}, "white_powder": {}, "mosaic": {},
	}
	if _, ok := validDiscolorations[discoloration]; !ok {
		return CropObservation{}, Crop{}, ValidationErrorf("Select a valid leaf discoloration indicator.")
	}
	if in.LesionCoveragePct < 0 || in.LesionCoveragePct > 100 {
		return CropObservation{}, Crop{}, ValidationErrorf("Lesion coverage percentage must be between 0 and 100.")
	}
	if in.CanopyVigorPct < 0 || in.CanopyVigorPct > 100 {
		return CropObservation{}, Crop{}, ValidationErrorf("Canopy vigor percentage must be between 0 and 100.")
	}
	notes := cleanText(in.Notes)
	if len(notes) > 1000 {
		return CropObservation{}, Crop{}, ValidationErrorf("Observation notes must be 1,000 characters or fewer.")
	}

	photo, err := InspectPhotoDataURL(crop.ID, in.PhotoDataURL)
	if err != nil {
		return CropObservation{}, Crop{}, err
	}

	issueType, severity, confidence, action := classifyCropHealth(stage, discoloration, in.LesionCoveragePct, in.CanopyVigorPct, photo)

	obs := CropObservation{
		CropID:            crop.ID,
		RecordedBy:        actorID,
		ObservedDate:      now.UTC(),
		StageObserved:     stage,
		ImagePath:         photo.StoragePath,
		PhotoDataURL:      photo.DataURL,
		PhotoMimeType:     photo.MimeType,
		PhotoSHA256:       photo.SHA256,
		LeafDiscoloration: discoloration,
		LesionCoveragePct: round2(in.LesionCoveragePct),
		CanopyVigorPct:    round2(in.CanopyVigorPct),
		IssueType:         issueType,
		Severity:          severity,
		AIDetectionScore:  confidence,
		RecommendedAction: action,
		Notes:             notes,
	}

	crop.GrowthStage = stage
	switch severity {
	case "critical":
		crop.HealthStatus = "critical"
	case "high", "moderate":
		crop.HealthStatus = "diseased"
	case "low":
		crop.HealthStatus = "watch"
	default:
		crop.HealthStatus = "healthy"
	}

	// Recalculate yield forecast from baseline yield, canopy vigor, and disease severity loss factor.
	baseline := baseExpectedYieldKg
	if baseline <= 0 {
		baseline = crop.PredictedYieldKg
	}
	severityFactor := map[string]float64{
		"none":     1.00,
		"low":      0.96,
		"moderate": 0.88,
		"high":     0.74,
		"critical": 0.52,
	}[severity]
	vigorFactor := 0.65 + (in.CanopyVigorPct/100.0)*0.38
	crop.PredictedYieldKg = round2(maxFloat(0, baseline*severityFactor*vigorFactor))

	// If crop reached harvest_ready earlier than originally projected, bring expected harvest window forward.
	if stage == "harvest_ready" {
		if expected, err := ParseISODate(crop.ExpectedHarvestDate); err == nil && expected.After(now.UTC().AddDate(0, 0, 5)) {
			crop.ExpectedHarvestDate = FormatISODate(now.UTC().AddDate(0, 0, 3))
		}
	}

	crop = RefreshCropAlert(crop, &obs, now)
	return obs, crop, nil
}

func classifyCropHealth(
	stage, discoloration string,
	lesionPct, vigorPct float64,
	photo PhotoInspection,
) (issueType, severity string, confidence float64, action string) {
	photoBonus := 0.0
	if photo.ByteLength > 0 {
		photoBonus = 0.14 + minFloat(0.08, photo.VisualEntropy*0.10)
	}

	switch {
	case discoloration == "black_lesions" || (discoloration == "brown_spots" && lesionPct >= 25):
		issueType = "fungal_blight"
		action = "Isolate heavily infected foliage, improve field drainage, and apply copper/mancozeb fungicide per Department of Agriculture guidelines."
	case discoloration == "white_powder":
		issueType = "fungal_blight"
		action = "Powdery mildew pattern detected; reduce overhead wetting, prune dense lower leaves, and apply wettable sulfur spray."
	case discoloration == "mosaic" || (lesionPct >= 15 && vigorPct < 50):
		issueType = "bacterial_wilt"
		action = "Rogue symptomatic plants immediately to prevent vector spread, sanitize tools, and request Agriculture Officer field inspection."
	case lesionPct > 0 && discoloration == "none":
		if stage == "fruiting" || stage == "maturation" {
			issueType = "fruit_defect"
			action = "Cull damaged pods/fruits, check calcium/boron balance, and deploy pheromone or sticky traps against boring pests."
		} else {
			issueType = "pest_infestation"
			action = "Inspect leaf undersides for larvae/sucking pests and apply neem-based IPM spray at dusk."
		}
	case discoloration == "brown_spots":
		issueType = "fungal_blight"
		action = "Early leaf-spot symptoms detected; clear wet crop debris and apply preventative bio-fungicide."
	case discoloration == "yellowing":
		issueType = "nutrient_deficiency"
		action = "Chlorosis indicates nitrogen/potassium depletion; apply split top-dressing and verify soil pH moisture availability."
	case vigorPct < 70:
		issueType = "water_stress"
		action = "Canopy turgor drop detected; inspect irrigation channels/emitters and irrigate during early morning hours."
	default:
		return "none", "none", round2(minFloat(0.99, 0.80+photoBonus)), "Crop canopy is healthy. Maintain scheduled irrigation and weekly scouting."
	}

	stressIndex := lesionPct*1.35 + maxFloat(0, 85-vigorPct)*0.85
	if discoloration == "black_lesions" || discoloration == "mosaic" {
		stressIndex += 22
	}
	switch {
	case stressIndex >= 65:
		severity = "critical"
	case stressIndex >= 40:
		severity = "high"
	case stressIndex >= 18:
		severity = "moderate"
	default:
		severity = "low"
	}

	baseConfidence := 0.71 + minFloat(0.15, stressIndex/400.0) + photoBonus
	return issueType, severity, round2(minFloat(0.99, baseConfidence)), action
}

func RefreshCropAlert(crop Crop, latest *CropObservation, now time.Time) Crop {
	if crop.GrowthStage == "harvested" {
		crop.AlertLevel = "none"
		return crop
	}
	today, _ := ParseISODate(FormatISODate(now.UTC()))
	daysRemaining := crop.DaysToHarvest
	if expected, err := ParseISODate(crop.ExpectedHarvestDate); err == nil {
		daysRemaining = int(expected.Sub(today).Hours() / 24)
	}

	if crop.HealthStatus == "critical" || crop.HealthStatus == "diseased" {
		crop.AlertLevel = "disease_alert"
		if latest != nil && latest.IssueType != "none" {
			crop.AlertMessage = fmt.Sprintf("Health alert (%s · %s): %s",
				strings.ReplaceAll(latest.IssueType, "_", " "), latest.Severity, latest.RecommendedAction)
		} else if strings.TrimSpace(crop.AlertMessage) == "" {
			crop.AlertMessage = fmt.Sprintf("Active %s condition requires treatment and scouting.", crop.HealthStatus)
		}
		return crop
	}

	if crop.HealthStatus == "watch" && latest != nil && latest.IssueType != "none" {
		crop.AlertLevel = "disease_alert"
		crop.AlertMessage = fmt.Sprintf("Health watch (%s · %s): %s",
			strings.ReplaceAll(latest.IssueType, "_", " "), latest.Severity, latest.RecommendedAction)
		return crop
	}
	if crop.HealthStatus == "watch" && crop.AlertLevel == "disease_alert" && strings.TrimSpace(crop.AlertMessage) != "" {
		return crop
	}

	switch {
	case daysRemaining < 0:
		crop.AlertLevel = "overdue_harvest"
		crop.AlertMessage = fmt.Sprintf("Harvest is overdue by %d day(s); record harvest promptly to prevent field loss.", -daysRemaining)
	case daysRemaining <= 3:
		crop.AlertLevel = "harvest_due"
		crop.AlertMessage = fmt.Sprintf("Harvest window is due in %d day(s) (projected %.0f kg).", maxInt(0, daysRemaining), crop.PredictedYieldKg)
	case daysRemaining <= 10 || crop.GrowthStage == "harvest_ready":
		crop.AlertLevel = "upcoming_harvest"
		crop.AlertMessage = fmt.Sprintf("Upcoming harvest in %d day(s); prepare crates, labor, and buyer/storage logistics (projected %.0f kg).", maxInt(0, daysRemaining), crop.PredictedYieldKg)
	default:
		crop.AlertLevel = "none"
		crop.AlertMessage = fmt.Sprintf("On track for harvest on %s (%d days remaining · projected %.0f kg).", crop.ExpectedHarvestDate, daysRemaining, crop.PredictedYieldKg)
	}
	return crop
}

func BuildAlertFromCrop(crop Crop, now time.Time) (CroplandAlert, bool) {
	refreshed := RefreshCropAlert(crop, nil, now)
	if refreshed.AlertLevel == "none" && refreshed.HealthStatus == "healthy" {
		return CroplandAlert{}, false
	}
	today, _ := ParseISODate(FormatISODate(now.UTC()))
	daysRemaining := 0
	if expected, err := ParseISODate(refreshed.ExpectedHarvestDate); err == nil {
		daysRemaining = int(expected.Sub(today).Hours() / 24)
	}
	return CroplandAlert{
		CropID:              refreshed.ID,
		CropName:            refreshed.CropName,
		Variety:             refreshed.Variety,
		PlotTitle:           refreshed.PlotTitle,
		GrowthStage:         refreshed.GrowthStage,
		HealthStatus:        refreshed.HealthStatus,
		AlertLevel:          refreshed.AlertLevel,
		AlertMessage:        refreshed.AlertMessage,
		ExpectedHarvestDate: refreshed.ExpectedHarvestDate,
		PredictedYieldKg:    refreshed.PredictedYieldKg,
		DaysRemaining:       daysRemaining,
	}, true
}

func minFloat(a, b float64) float64 {
	if a < b {
		return a
	}
	return b
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
