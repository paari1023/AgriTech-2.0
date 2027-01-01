package croplandhttp

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/domain"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
)

const (
	MaxPhotoRequestBodyBytes    = 512 << 10
	MaxDocumentRequestBodyBytes = 7 << 20  // Allows up to 5 MB file encoded as base64 JSON payload
	MaxMultiDocRequestBodyBytes = 14 << 20 // Allows two 5 MB documents encoded as base64 JSON payload
)

type SecurityBoundary interface {
	Authenticate(http.Handler) http.Handler
	RequireSameOrigin(http.Handler) http.Handler
}

type Handler struct {
	service  *application.Service
	security SecurityBoundary
	logger   *slog.Logger
}

func NewHandler(service *application.Service, security SecurityBoundary, logger *slog.Logger) *Handler {
	if logger == nil {
		logger = slog.Default()
	}
	return &Handler{
		service:  service,
		security: security,
		logger:   logger,
	}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.Handle("GET /api/cropland/workspace", h.read(h.getWorkspace))

	mux.Handle("GET /api/cropland/plots", h.read(h.listPlots))
	mux.Handle("POST /api/cropland/plots", h.mutate(h.registerPlot, domain.RoleLandowner, domain.RoleFarmer))
	mux.Handle("PATCH /api/cropland/plots/{plotId}", h.mutate(h.updatePlotDetails, domain.RoleLandowner, domain.RoleFarmer))
	mux.Handle("POST /api/cropland/plots/{plotId}/verify-ownership", h.mutate(h.verifyOwnership, domain.RoleLandRegistryOfficer))
	mux.Handle("POST /api/cropland/plots/{plotId}/verify-suitability", h.mutate(h.verifySuitability, domain.RoleEnvironmentalOfficer))
	mux.Handle("POST /api/cropland/plots/{plotId}/documents", h.mutate(h.uploadPlotDocument, domain.RoleLandowner))
	mux.Handle("POST /api/cropland/plots/{plotId}/availability", h.mutate(h.setPlotAvailability, domain.RoleLandowner, domain.RoleFarmer))
	mux.Handle("GET /api/cropland/plots/{plotId}/recommendations", h.read(h.recommendPlotCrops))
	mux.Handle("GET /api/cropland/plots/{plotId}/soil-readings", h.read(h.listPlotSoilReadings))
	mux.Handle("POST /api/cropland/plots/{plotId}/soil-readings", h.mutate(
		h.recordPlotSoilReading,
		domain.RoleFarmer,
		domain.RoleLandowner,
		domain.RoleAgricultureOfficer,
		domain.RoleEnvironmentalOfficer,
	))

	mux.Handle("POST /api/cropland/agreements", h.mutate(h.requestLeaseAgreement, domain.RoleFarmer))
	mux.Handle("POST /api/cropland/agreements/{agreementId}/decision", h.mutate(h.decideLeaseAgreement, domain.RoleLandowner, domain.RoleFarmer))
	mux.Handle("POST /api/cropland/agreements/{agreementId}/withdraw", h.mutate(h.withdrawLeaseAgreement, domain.RoleFarmer))

	mux.Handle("POST /api/cropland/plans", h.mutate(h.createCultivationPlan, domain.RoleFarmer))
	mux.Handle("PATCH /api/cropland/plans/{planId}", h.mutate(h.updateCultivationPlan, domain.RoleFarmer))
	mux.Handle("POST /api/cropland/plans/{planId}/review", h.mutate(h.reviewCultivationPlan, domain.RoleAgricultureOfficer))

	mux.Handle("POST /api/cropland/crops", h.mutate(h.registerCrop, domain.RoleFarmer))
	mux.Handle("GET /api/cropland/crops/{cropId}/observations", h.read(h.listCropObservations))
	mux.Handle("POST /api/cropland/crops/{cropId}/observations", h.mutate(h.recordCropObservation, domain.RoleFarmer, domain.RoleAgricultureOfficer))
	mux.Handle("GET /api/cropland/crops/{cropId}/harvests", h.read(h.listCropHarvests))
	mux.Handle("POST /api/cropland/crops/{cropId}/harvests", h.mutate(h.recordHarvest, domain.RoleFarmer))
	mux.Handle("GET /api/cropland/crops/{cropId}/tasks", h.read(h.listCropTasks))
	mux.Handle("POST /api/cropland/crops/{cropId}/tasks", h.mutate(h.createCropTask, domain.RoleFarmer))
	mux.Handle("PATCH /api/cropland/tasks/{taskId}/status", h.mutate(h.updateTaskStatus, domain.RoleFarmer))
	mux.Handle("GET /api/cropland/crops/{cropId}/inputs", h.read(h.listCropInputs))
	mux.Handle("POST /api/cropland/crops/{cropId}/inputs", h.mutate(h.recordCropInput, domain.RoleFarmer))
	mux.Handle("GET /api/cropland/crops/{cropId}/timeline", h.read(h.getCropTimeline))
	mux.Handle("GET /api/cropland/harvests/{harvestId}/passport", h.read(h.getHarvestPassport))
	mux.HandleFunc("/api/cropland/", h.unmatchedRoute)
}

func (h *Handler) unmatchedRoute(w http.ResponseWriter, r *http.Request) {
	if allow := allowedMethodsForPath(r.URL.Path); allow != "" {
		w.Header().Set("Allow", allow)
		httpx.Error(w, http.StatusMethodNotAllowed, "Method not allowed.")
		return
	}
	httpx.Error(w, http.StatusNotFound, "Cropland endpoint not found.")
}

func allowedMethodsForPath(path string) string {
	trimmed := strings.TrimPrefix(path, "/api/cropland/")
	if trimmed == "" || strings.HasSuffix(trimmed, "/") {
		return ""
	}
	parts := strings.Split(trimmed, "/")
	switch len(parts) {
	case 1:
		switch parts[0] {
		case "workspace":
			return "GET"
		case "plots":
			return "GET, POST"
		case "agreements", "plans", "crops":
			return "POST"
		}
	case 2:
		if (parts[0] == "plans" || parts[0] == "plots") && parts[1] != "" {
			return "PATCH"
		}
	case 3:
		switch parts[0] {
		case "plots":
			switch parts[2] {
			case "verify-ownership", "verify-suitability", "documents", "availability":
				return "POST"
			case "recommendations":
				return "GET"
			case "soil-readings":
				return "GET, POST"
			}
		case "agreements":
			switch parts[2] {
			case "decision", "withdraw":
				return "POST"
			}
		case "plans":
			if parts[2] == "review" {
				return "POST"
			}
		case "crops":
			switch parts[2] {
			case "observations", "harvests", "tasks", "inputs":
				return "GET, POST"
			case "timeline":
				return "GET"
			}
		case "tasks":
			if parts[2] == "status" {
				return "PATCH"
			}
		case "harvests":
			if parts[2] == "passport" {
				return "GET"
			}
		}
	}
	return ""
}

func (h *Handler) read(fn http.HandlerFunc) http.Handler {
	return h.security.Authenticate(fn)
}

func (h *Handler) mutate(fn http.HandlerFunc, roles ...string) http.Handler {
	var handler http.Handler = fn
	if len(roles) == 1 {
		handler = identityhttp.RequireRole(roles[0], handler)
	} else if len(roles) > 1 {
		handler = requireAnyRole(roles, handler)
	}
	return h.security.RequireSameOrigin(h.security.Authenticate(handler))
}

func requireAnyRole(roles []string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		principal, ok := identityhttp.CurrentPrincipal(r.Context())
		if !ok {
			httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
			return
		}
		for _, assigned := range principal.Roles {
			for _, candidate := range roles {
				if assigned == candidate {
					next.ServeHTTP(w, r)
					return
				}
			}
		}
		httpx.Error(w, http.StatusForbidden, "This operation is not permitted.")
	})
}

func actorFromRequest(r *http.Request) (domain.Actor, bool) {
	principal, ok := identityhttp.CurrentPrincipal(r.Context())
	if !ok {
		return domain.Actor{}, false
	}
	return domain.Actor{
		UserID: principal.UserID,
		Roles:  principal.Roles,
	}, true
}

func (h *Handler) getWorkspace(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	snapshot, err := h.service.GetWorkspace(r.Context(), actor)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, snapshot)
}

func (h *Handler) listPlots(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	availableOnly := strings.EqualFold(r.URL.Query().Get("availableOnly"), "true") || r.URL.Query().Get("availableOnly") == "1"
	plots, err := h.service.ListPlots(r.Context(), actor, availableOnly)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"plots": plots})
}

func (h *Handler) registerPlot(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		RegionID            string                     `json:"regionId"`
		Title               string                     `json:"title"`
		ParcelReference     string                     `json:"parcelReference"`
		DeedReference       string                     `json:"deedReference"`
		LocationAddress     string                     `json:"locationAddress"`
		AddressLine1        string                     `json:"addressLine1"`
		AddressLine2        string                     `json:"addressLine2"`
		AddressCity         string                     `json:"addressCity"`
		AddressPostalCode   string                     `json:"addressPostalCode"`
		LocationPlaceID     string                     `json:"locationPlaceId"`
		Extent              float64                    `json:"extent"`
		ExtentUnit          string                     `json:"extentUnit"`
		SoilType            string                     `json:"soilType"`
		IrrigationSource    string                     `json:"irrigationSource"`
		Description         string                     `json:"description"`
		LeaseRateLKR        float64                    `json:"leaseRateLkr"`
		MinLeaseMonths      int                        `json:"minLeaseMonths"`
		MaxLeaseMonths      int                        `json:"maxLeaseMonths"`
		LandRegistrationDoc *domain.PlotDocumentUpload `json:"landRegistrationDoc"`
		LandOwnershipDoc    *domain.PlotDocumentUpload `json:"landOwnershipDoc"`
	}
	if !decodeJSON(w, r, &body, MaxMultiDocRequestBodyBytes) {
		return
	}
	plot, err := h.service.RegisterPlot(r.Context(), actor, domain.CreatePlotInput{
		RegionID:            body.RegionID,
		Title:               body.Title,
		ParcelReference:     body.ParcelReference,
		DeedReference:       body.DeedReference,
		LocationAddress:     body.LocationAddress,
		AddressLine1:        body.AddressLine1,
		AddressLine2:        body.AddressLine2,
		AddressCity:         body.AddressCity,
		AddressPostalCode:   body.AddressPostalCode,
		LocationPlaceID:     body.LocationPlaceID,
		Extent:              body.Extent,
		ExtentUnit:          body.ExtentUnit,
		SoilType:            body.SoilType,
		IrrigationSource:    body.IrrigationSource,
		Description:         body.Description,
		LeaseRateLKR:        body.LeaseRateLKR,
		MinLeaseMonths:      body.MinLeaseMonths,
		MaxLeaseMonths:      body.MaxLeaseMonths,
		LandRegistrationDoc: body.LandRegistrationDoc,
		LandOwnershipDoc:    body.LandOwnershipDoc,
	})
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"plot": plot})
}

func (h *Handler) updatePlotDetails(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		RegionID            string                     `json:"regionId"`
		Title               string                     `json:"title"`
		LocationAddress     string                     `json:"locationAddress"`
		AddressLine1        string                     `json:"addressLine1"`
		AddressLine2        string                     `json:"addressLine2"`
		AddressCity         string                     `json:"addressCity"`
		AddressPostalCode   string                     `json:"addressPostalCode"`
		LocationPlaceID     string                     `json:"locationPlaceId"`
		Extent              float64                    `json:"extent"`
		ExtentUnit          string                     `json:"extentUnit"`
		SoilType            string                     `json:"soilType"`
		IrrigationSource    string                     `json:"irrigationSource"`
		Description         string                     `json:"description"`
		LeaseRateLKR        float64                    `json:"leaseRateLkr"`
		MinLeaseMonths      int                        `json:"minLeaseMonths"`
		MaxLeaseMonths      int                        `json:"maxLeaseMonths"`
		LandRegistrationDoc *domain.PlotDocumentUpload `json:"landRegistrationDoc"`
		LandOwnershipDoc    *domain.PlotDocumentUpload `json:"landOwnershipDoc"`
	}
	if !decodeJSON(w, r, &body, MaxMultiDocRequestBodyBytes) {
		return
	}
	plot, err := h.service.UpdatePlotDetails(r.Context(), actor, r.PathValue("plotId"), domain.UpdatePlotDetailsInput{
		RegionID:            body.RegionID,
		Title:               body.Title,
		LocationAddress:     body.LocationAddress,
		AddressLine1:        body.AddressLine1,
		AddressLine2:        body.AddressLine2,
		AddressCity:         body.AddressCity,
		AddressPostalCode:   body.AddressPostalCode,
		LocationPlaceID:     body.LocationPlaceID,
		Extent:              body.Extent,
		ExtentUnit:          body.ExtentUnit,
		SoilType:            body.SoilType,
		IrrigationSource:    body.IrrigationSource,
		Description:         body.Description,
		LeaseRateLKR:        body.LeaseRateLKR,
		MinLeaseMonths:      body.MinLeaseMonths,
		MaxLeaseMonths:      body.MaxLeaseMonths,
		LandRegistrationDoc: body.LandRegistrationDoc,
		LandOwnershipDoc:    body.LandOwnershipDoc,
	})
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"plot": plot})
}

func (h *Handler) verifyOwnership(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		Decision string `json:"decision"`
		Notes    string `json:"notes"`
	}
	if !decodeJSON(w, r, &body, httpx.MaxBodyBytes) {
		return
	}
	plot, err := h.service.VerifyPlotOwnership(r.Context(), actor, r.PathValue("plotId"), body.Decision, body.Notes)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"plot": plot})
}

func (h *Handler) verifySuitability(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		Decision string `json:"decision"`
		Notes    string `json:"notes"`
	}
	if !decodeJSON(w, r, &body, httpx.MaxBodyBytes) {
		return
	}
	plot, err := h.service.VerifyPlotSuitability(r.Context(), actor, r.PathValue("plotId"), body.Decision, body.Notes)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"plot": plot})
}

func (h *Handler) uploadPlotDocument(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		DocumentType string `json:"documentType"`
		FileName     string `json:"fileName"`
		MimeType     string `json:"mimeType"`
		FileDataURL  string `json:"fileDataUrl"`
	}
	if !decodeJSON(w, r, &body, MaxDocumentRequestBodyBytes) {
		return
	}
	plot, err := h.service.UploadPlotDocument(r.Context(), actor, r.PathValue("plotId"), domain.UploadPlotDocumentInput{
		DocumentType: body.DocumentType,
		FileName:     body.FileName,
		MimeType:     body.MimeType,
		FileDataURL:  body.FileDataURL,
	})
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"plot": plot})
}

func (h *Handler) setPlotAvailability(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		Available      bool    `json:"available"`
		LeaseRateLKR   float64 `json:"leaseRateLkr"`
		MinLeaseMonths int     `json:"minLeaseMonths"`
		MaxLeaseMonths int     `json:"maxLeaseMonths"`
	}
	if !decodeJSON(w, r, &body, httpx.MaxBodyBytes) {
		return
	}
	plot, err := h.service.SetPlotAvailability(r.Context(), actor, r.PathValue("plotId"), domain.SetPlotAvailabilityInput{
		Available:      body.Available,
		LeaseRateLKR:   body.LeaseRateLKR,
		MinLeaseMonths: body.MinLeaseMonths,
		MaxLeaseMonths: body.MaxLeaseMonths,
	})
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"plot": plot})
}

func (h *Handler) recommendPlotCrops(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	season := r.URL.Query().Get("season")
	var extent float64
	if rawExtent := strings.TrimSpace(r.URL.Query().Get("extent")); rawExtent != "" {
		parsed, err := strconv.ParseFloat(rawExtent, 64)
		if err != nil || parsed < 0 {
			httpx.Error(w, http.StatusBadRequest, "Extent query parameter must be a non-negative number.")
			return
		}
		extent = parsed
	}
	recommendations, err := h.service.RecommendPlotCrops(r.Context(), actor, r.PathValue("plotId"), season, extent)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"recommendations": recommendations})
}

func (h *Handler) requestLeaseAgreement(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		LandID                string  `json:"landId"`
		AgreementType         string  `json:"agreementType"`
		RequestedExtent       float64 `json:"requestedExtent"`
		LeaseMonths           int     `json:"leaseMonths"`
		StartDate             string  `json:"startDate"`
		ProposedCrop          string  `json:"proposedCrop"`
		Description           string  `json:"description"`
		ProfitSharePercentage float64 `json:"profitSharePercentage"`
		FixedAmountLKR        float64 `json:"fixedAmountLkr"`
	}
	if !decodeJSON(w, r, &body, httpx.MaxBodyBytes) {
		return
	}
	agreement, err := h.service.RequestLeaseAgreement(r.Context(), actor, domain.CreateAgreementInput{
		LandID:                body.LandID,
		AgreementType:         body.AgreementType,
		RequestedExtent:       body.RequestedExtent,
		LeaseMonths:           body.LeaseMonths,
		StartDate:             body.StartDate,
		ProposedCrop:          body.ProposedCrop,
		Description:           body.Description,
		ProfitSharePercentage: body.ProfitSharePercentage,
		FixedAmountLKR:        body.FixedAmountLKR,
	})
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"agreement": agreement})
}

func (h *Handler) decideLeaseAgreement(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		Decision string `json:"decision"`
		Notes    string `json:"notes"`
	}
	if !decodeJSON(w, r, &body, httpx.MaxBodyBytes) {
		return
	}
	agreement, err := h.service.DecideLeaseAgreement(r.Context(), actor, r.PathValue("agreementId"), body.Decision, body.Notes)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"agreement": agreement})
}

func (h *Handler) withdrawLeaseAgreement(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct{}
	if !decodeJSON(w, r, &body, httpx.MaxBodyBytes) {
		return
	}
	agreement, err := h.service.WithdrawLeaseAgreement(r.Context(), actor, r.PathValue("agreementId"))
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"agreement": agreement})
}

type planPayload struct {
	LandID            string  `json:"landId"`
	AgreementID       string  `json:"agreementId"`
	Title             string  `json:"title"`
	Season            string  `json:"season"`
	CropProfileID     string  `json:"cropProfileId"`
	SelectedCropName  string  `json:"selectedCropName"`
	SelectedVariety   string  `json:"selectedVariety"`
	PlantingStartDate string  `json:"plantingStartDate"`
	PlantingEndDate   string  `json:"plantingEndDate"`
	CultivableExtent  float64 `json:"cultivableExtent"`
	IrrigationPlan    string  `json:"irrigationPlan"`
	FertilizerPlan    string  `json:"fertilizerPlan"`
	FarmerNotes       string  `json:"farmerNotes"`
	SubmitForReview   bool    `json:"submitForReview"`
}

func (p planPayload) toInput() domain.CreatePlanInput {
	return domain.CreatePlanInput{
		LandID:            p.LandID,
		AgreementID:       p.AgreementID,
		Title:             p.Title,
		Season:            p.Season,
		CropProfileID:     p.CropProfileID,
		SelectedCropName:  p.SelectedCropName,
		SelectedVariety:   p.SelectedVariety,
		PlantingStartDate: p.PlantingStartDate,
		PlantingEndDate:   p.PlantingEndDate,
		CultivableExtent:  p.CultivableExtent,
		IrrigationPlan:    p.IrrigationPlan,
		FertilizerPlan:    p.FertilizerPlan,
		FarmerNotes:       p.FarmerNotes,
		SubmitForReview:   p.SubmitForReview,
	}
}

func (h *Handler) createCultivationPlan(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body planPayload
	if !decodeJSON(w, r, &body, httpx.MaxBodyBytes) {
		return
	}
	plan, err := h.service.CreateCultivationPlan(r.Context(), actor, body.toInput())
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"plan": plan})
}

func (h *Handler) updateCultivationPlan(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body planPayload
	if !decodeJSON(w, r, &body, httpx.MaxBodyBytes) {
		return
	}
	plan, err := h.service.UpdateOrResubmitPlan(r.Context(), actor, r.PathValue("planId"), body.toInput())
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"plan": plan})
}

func (h *Handler) reviewCultivationPlan(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		Decision string `json:"decision"`
		Notes    string `json:"notes"`
	}
	if !decodeJSON(w, r, &body, httpx.MaxBodyBytes) {
		return
	}
	plan, err := h.service.ReviewCultivationPlan(r.Context(), actor, r.PathValue("planId"), body.Decision, body.Notes)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"plan": plan})
}

func (h *Handler) registerCrop(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		PlanID        string  `json:"planId"`
		CropProfileID string  `json:"cropProfileId"`
		CropName      string  `json:"cropName"`
		Variety       string  `json:"variety"`
		PlantedExtent float64 `json:"plantedExtent"`
		PlantedDate   string  `json:"plantedDate"`
		DaysToHarvest int     `json:"daysToHarvest"`
	}
	if !decodeJSON(w, r, &body, httpx.MaxBodyBytes) {
		return
	}
	crop, err := h.service.RegisterCrop(r.Context(), actor, domain.CreateCropInput{
		PlanID:        body.PlanID,
		CropProfileID: body.CropProfileID,
		CropName:      body.CropName,
		Variety:       body.Variety,
		PlantedExtent: body.PlantedExtent,
		PlantedDate:   body.PlantedDate,
		DaysToHarvest: body.DaysToHarvest,
	})
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"crop": crop})
}

func (h *Handler) listCropObservations(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	observations, err := h.service.ListCropObservations(r.Context(), actor, r.PathValue("cropId"))
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"observations": observations})
}

func (h *Handler) recordCropObservation(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		StageObserved     string  `json:"stageObserved"`
		PhotoDataURL      string  `json:"photoDataUrl"`
		LeafDiscoloration string  `json:"leafDiscoloration"`
		LesionCoveragePct float64 `json:"lesionCoveragePct"`
		CanopyVigorPct    float64 `json:"canopyVigorPct"`
		Notes             string  `json:"notes"`
	}
	if !decodeJSON(w, r, &body, MaxPhotoRequestBodyBytes) {
		return
	}
	obs, crop, err := h.service.RecordCropObservation(r.Context(), actor, r.PathValue("cropId"), domain.RecordObservationInput{
		StageObserved:     body.StageObserved,
		PhotoDataURL:      body.PhotoDataURL,
		LeafDiscoloration: body.LeafDiscoloration,
		LesionCoveragePct: body.LesionCoveragePct,
		CanopyVigorPct:    body.CanopyVigorPct,
		Notes:             body.Notes,
	})
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{
		"observation": obs,
		"crop":        crop,
	})
}

func (h *Handler) listCropHarvests(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	harvests, err := h.service.ListCropHarvests(r.Context(), actor, r.PathValue("cropId"))
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"harvests": harvests})
}

func (h *Handler) recordHarvest(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		BatchReference string   `json:"batchReference"`
		HarvestDate    string   `json:"harvestDate"`
		ActualQtyKg    float64  `json:"actualQtyKg"`
		LossQtyKg      float64  `json:"lossQtyKg"`
		SurplusQtyKg   *float64 `json:"surplusQtyKg"`
		QualityGrade   string   `json:"qualityGrade"`
		HarvestStatus  string   `json:"harvestStatus"`
		Unit           string   `json:"unit"`
		Notes          string   `json:"notes"`
	}
	if !decodeJSON(w, r, &body, httpx.MaxBodyBytes) {
		return
	}
	harvest, crop, err := h.service.RecordHarvest(r.Context(), actor, r.PathValue("cropId"), domain.RecordHarvestInput{
		BatchReference: body.BatchReference,
		HarvestDate:    body.HarvestDate,
		ActualQtyKg:    body.ActualQtyKg,
		LossQtyKg:      body.LossQtyKg,
		SurplusQtyKg:   body.SurplusQtyKg,
		QualityGrade:   body.QualityGrade,
		HarvestStatus:  body.HarvestStatus,
		Unit:           body.Unit,
		Notes:          body.Notes,
	})
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{
		"harvest": harvest,
		"crop":    crop,
	})
}

func (h *Handler) listCropTasks(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	tasks, err := h.service.ListCropTasks(r.Context(), actor, r.PathValue("cropId"))
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"tasks": tasks})
}

func (h *Handler) createCropTask(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		TaskType    string `json:"taskType"`
		Title       string `json:"title"`
		Description string `json:"description"`
		DueDate     string `json:"dueDate"`
	}
	if !decodeJSON(w, r, &body, httpx.MaxBodyBytes) {
		return
	}
	task, err := h.service.CreateCropTask(r.Context(), actor, r.PathValue("cropId"), domain.CreateTaskInput{
		TaskType:    body.TaskType,
		Title:       body.Title,
		Description: body.Description,
		DueDate:     body.DueDate,
	})
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"task": task})
}

func (h *Handler) updateTaskStatus(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		Status string `json:"status"`
	}
	if !decodeJSON(w, r, &body, httpx.MaxBodyBytes) {
		return
	}
	task, err := h.service.UpdateTaskStatus(r.Context(), actor, r.PathValue("taskId"), body.Status)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"task": task})
}

func (h *Handler) listPlotSoilReadings(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	readings, err := h.service.ListPlotSoilReadings(r.Context(), actor, r.PathValue("plotId"))
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"readings": readings})
}

func (h *Handler) recordPlotSoilReading(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		PHLevel     float64 `json:"phLevel"`
		MoisturePct float64 `json:"moisturePct"`
		NPKNotes    string  `json:"npkNotes"`
		RecordedAt  string  `json:"recordedAt"`
	}
	if !decodeJSON(w, r, &body, httpx.MaxBodyBytes) {
		return
	}
	reading, err := h.service.RecordPlotSoilReading(r.Context(), actor, r.PathValue("plotId"), domain.CreateSoilReadingInput{
		PHLevel:     body.PHLevel,
		MoisturePct: body.MoisturePct,
		NPKNotes:    body.NPKNotes,
		RecordedAt:  body.RecordedAt,
	})
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"reading": reading})
}

func (h *Handler) listCropInputs(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	inputs, phiStatus, err := h.service.ListCropInputs(r.Context(), actor, r.PathValue("cropId"))
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{
		"inputs":    inputs,
		"phiStatus": phiStatus,
	})
}

func (h *Handler) recordCropInput(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		InputType              string  `json:"inputType"`
		ProductName            string  `json:"productName"`
		Quantity               float64 `json:"quantity"`
		Unit                   string  `json:"unit"`
		AppliedDate            string  `json:"appliedDate"`
		PreHarvestIntervalDays int     `json:"preHarvestIntervalDays"`
		Notes                  string  `json:"notes"`
	}
	if !decodeJSON(w, r, &body, httpx.MaxBodyBytes) {
		return
	}
	inputApp, phiStatus, err := h.service.RecordCropInput(r.Context(), actor, r.PathValue("cropId"), domain.CreateInputApplicationInput{
		InputType:              body.InputType,
		ProductName:            body.ProductName,
		Quantity:               body.Quantity,
		Unit:                   body.Unit,
		AppliedDate:            body.AppliedDate,
		PreHarvestIntervalDays: body.PreHarvestIntervalDays,
		Notes:                  body.Notes,
	})
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{
		"input":     inputApp,
		"phiStatus": phiStatus,
	})
}

func (h *Handler) getCropTimeline(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	timeline, err := h.service.GetCropTimeline(r.Context(), actor, r.PathValue("cropId"))
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"timeline": timeline})
}

func (h *Handler) getHarvestPassport(w http.ResponseWriter, r *http.Request) {
	actor, ok := actorFromRequest(r)
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	passport, err := h.service.GetHarvestPassport(r.Context(), actor, r.PathValue("harvestId"))
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"passport": passport})
}

func (h *Handler) writeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, domain.ErrUnauthenticated):
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
	case errors.Is(err, domain.ErrForbidden):
		msg := domain.UserMessage(err)
		if msg == "" || msg == domain.ErrForbidden.Error() {
			msg = "This operation is not permitted."
		}
		httpx.Error(w, http.StatusForbidden, msg)
	case errors.Is(err, domain.ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "The requested cropland record was not found.")
	case errors.Is(err, domain.ErrConflict):
		httpx.Error(w, http.StatusConflict, domain.UserMessage(err))
	case errors.Is(err, domain.ErrValidation):
		httpx.Error(w, http.StatusBadRequest, domain.UserMessage(err))
	case errors.Is(err, domain.ErrSchemaNotReady):
		h.logger.Error("cropland schema not ready", "error", err)
		httpx.Error(w, http.StatusServiceUnavailable, "Crop and land database migrations have not been applied yet.")
	default:
		h.logger.Error("cropland request failed", "error", err)
		httpx.Error(w, http.StatusInternalServerError, "The request could not be completed.")
	}
}

func decodeJSON(w http.ResponseWriter, r *http.Request, destination any, maxBytes int64) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(destination); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			httpx.Error(w, http.StatusRequestEntityTooLarge, "Request payload exceeds the maximum allowed size.")
			return false
		}
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return false
	}
	if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
		httpx.Error(w, http.StatusBadRequest, "Request body must contain a single JSON object.")
		return false
	}
	return true
}
