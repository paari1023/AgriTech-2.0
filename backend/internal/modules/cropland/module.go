package cropland

import (
	"context"
	"log/slog"
	"net/http"
	"sort"
	"strings"

	croplandhttp "github.com/paari1023/AgriTech/backend/internal/modules/cropland/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/adapters/outbound/postgres"
	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/domain"
	"github.com/paari1023/AgriTech/backend/internal/shared/moduledeps"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type Module struct {
	HTTP    *croplandhttp.Handler
	service *application.Service
}

func NewModule(dependencies moduledeps.Dependencies) *Module {
	repo := postgres.New(dependencies.Database)
	service := application.NewService(repo)
	logger := dependencies.Logger
	if logger == nil {
		logger = slog.Default()
	}
	return &Module{
		HTTP:    croplandhttp.NewHandler(service, dependencies.Identity, logger),
		service: service,
	}
}

func (m *Module) Register(mux *http.ServeMux) {
	if m == nil || m.HTTP == nil {
		return
	}
	m.HTTP.Register(mux)
}

func (m *Module) GetCroplandVerificationSummary(
	ctx context.Context,
	principalID string,
	roles []string,
) (sharedports.CroplandOverviewSummary, error) {
	if m == nil || m.service == nil {
		return sharedports.CroplandOverviewSummary{}, nil
	}
	snapshot, err := m.service.GetWorkspace(ctx, domain.Actor{
		UserID: principalID,
		Roles:  roles,
	})
	if err != nil {
		return sharedports.CroplandOverviewSummary{}, err
	}

	summary := sharedports.CroplandOverviewSummary{
		TotalPlots: int64(len(snapshot.Plots)),
	}
	districtMap := make(map[string]*sharedports.DistrictCroplandStat)
	plotDistrict := make(map[string]string, len(snapshot.Plots))

	ensureDistrict := func(name string) *sharedports.DistrictCroplandStat {
		key := strings.TrimSpace(name)
		if key == "" {
			key = "Unassigned"
		}
		stat, ok := districtMap[key]
		if !ok {
			stat = &sharedports.DistrictCroplandStat{District: key}
			districtMap[key] = stat
		}
		return stat
	}

	for _, plot := range snapshot.Plots {
		district := strings.TrimSpace(plot.RegionName)
		if district == "" {
			district = "Unassigned"
		}
		plotDistrict[plot.ID] = district
		stat := ensureDistrict(district)
		stat.PlotCount++

		status := strings.ToLower(strings.TrimSpace(plot.OwnershipStatus))
		switch status {
		case "verified":
			summary.VerifiedLandPlots++
			stat.VerifiedPlots++
		case "rejected":
			summary.RejectedLandPlots++
		case "info_requested", "needs_revision":
			summary.InfoRequestedLandPlots++
		default:
			summary.PendingLandVerifications++
		}
	}

	for _, plan := range snapshot.Plans {
		status := strings.ToLower(strings.TrimSpace(plan.ApprovalStatus))
		if status == "pending" || status == "submitted" || status == "under_review" {
			summary.PendingPlanReviews++
		}
	}

	for _, crop := range snapshot.Crops {
		stage := strings.ToLower(strings.TrimSpace(crop.GrowthStage))
		if stage != "harvested" && stage != "closed" && stage != "failed" {
			summary.ActiveCultivations++
			if district, ok := plotDistrict[crop.LandID]; ok {
				ensureDistrict(district).ActiveCultivations++
			}
		}
		health := strings.ToLower(strings.TrimSpace(crop.HealthStatus))
		alert := strings.ToLower(strings.TrimSpace(crop.AlertLevel))
		if health == "diseased" || health == "pest_detected" || health == "at_risk" || health == "critical" || alert == "critical" || alert == "high" {
			summary.ReportedCropDiseases++
			if district, ok := plotDistrict[crop.LandID]; ok {
				ensureDistrict(district).ReportedDiseases++
			}
		}
	}

	summary.DistrictBreakdown = make([]sharedports.DistrictCroplandStat, 0, len(districtMap))
	for _, stat := range districtMap {
		summary.DistrictBreakdown = append(summary.DistrictBreakdown, *stat)
	}
	sort.Slice(summary.DistrictBreakdown, func(i, j int) bool {
		return summary.DistrictBreakdown[i].District < summary.DistrictBreakdown[j].District
	})

	return summary, nil
}
