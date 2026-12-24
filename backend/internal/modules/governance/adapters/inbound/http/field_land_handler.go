package http

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
	"github.com/paari1023/AgriTech/backend/internal/shared/middleware"
)

var (
	farmerVerifSortAllowlist = map[string]string{
		"createdAt":          "created_at",
		"farmerName":         "farmer_name",
		"district":           "district",
		"verificationStatus": "verification_status",
	}
	inspectionSortAllowlist = map[string]string{
		"scheduledDate":    "scheduled_date",
		"inspectionStatus": "inspection_status",
		"district":         "district",
	}
	assistanceSortAllowlist = map[string]string{
		"createdAt":         "created_at",
		"requestStatus":     "request_status",
		"estimatedValueLkr": "estimated_value_lkr",
		"district":          "district",
	}
	landVerifSortAllowlist = map[string]string{
		"verifiedAt":     "verified_at",
		"decisionStatus": "decision_status",
		"district":       "district",
	}
	landTransferSortAllowlist = map[string]string{
		"createdAt":      "created_at",
		"transferStatus": "transfer_status",
		"district":       "district",
	}
)

type FieldLandHandler struct {
	service *application.FieldLandGovernanceService
	logger  *slog.Logger
}

func NewFieldLandHandler(service *application.FieldLandGovernanceService, logger *slog.Logger) *FieldLandHandler {
	return &FieldLandHandler{service: service, logger: logger}
}

func sortDirectionString(descending bool) string {
	if descending {
		return "desc"
	}
	return "asc"
}

func (h *FieldLandHandler) Register(mux *http.ServeMux, identity *identityhttp.Handler, appOrigin string) {
	agriRead := func(permission string, handler http.HandlerFunc) http.Handler {
		return identity.Authenticate(identityhttp.RequireAnyRole(
			[]string{"agriculture_officer", "auditor"},
			identityhttp.RequirePermission(permission, handler),
		))
	}
	agriMutate := func(permission string, handler http.HandlerFunc) http.Handler {
		return middleware.RequireSameOrigin(appOrigin,
			identity.Authenticate(identityhttp.RequireRole("agriculture_officer",
				identityhttp.RequirePermission(permission, handler))))
	}
	landRead := func(permission string, handler http.HandlerFunc) http.Handler {
		return identity.Authenticate(identityhttp.RequireAnyRole(
			[]string{"land_registry_officer", "agriculture_officer", "bank_officer", "auditor"},
			identityhttp.RequirePermission(permission, handler),
		))
	}
	landMutate := func(permission string, handler http.HandlerFunc) http.Handler {
		return middleware.RequireSameOrigin(appOrigin,
			identity.Authenticate(identityhttp.RequireRole("land_registry_officer",
				identityhttp.RequirePermission(permission, handler))))
	}

	// Agriculture Officer endpoints
	mux.Handle("GET /api/v1/governance/agriculture-officer/overview", agriRead("records.read", h.agricultureOverview))
	mux.Handle("GET /api/v1/governance/farmer-verifications", agriRead("records.read", h.listFarmerVerifications))
	mux.Handle("PATCH /api/v1/governance/farmer-verifications/{id}", agriMutate("requests.review", h.updateFarmerVerification))
	mux.Handle("GET /api/v1/governance/field-inspections", agriRead("records.read", h.listFieldInspections))
	mux.Handle("POST /api/v1/governance/field-inspections", agriMutate("records.update", h.createFieldInspection))
	mux.Handle("PATCH /api/v1/governance/field-inspections/{id}", agriMutate("records.update", h.updateFieldInspection))
	mux.Handle("GET /api/v1/governance/assistance-requests", agriRead("records.read", h.listAssistanceRequests))
	mux.Handle("PATCH /api/v1/governance/assistance-requests/{id}", agriMutate("requests.review", h.updateAssistanceRequest))
	mux.Handle("GET /api/v1/governance/district-reports", agriRead("reports.read", h.listDistrictReports))

	// Land Registry Officer endpoints (history readable by Agriculture Officers, Bank Officers, and Auditors)
	mux.Handle("GET /api/v1/governance/land-registry/overview", landRead("records.read", h.landRegistryOverview))
	mux.Handle("GET /api/v1/governance/land-verifications/history", landRead("records.read", h.listLandVerifications))
	mux.Handle("POST /api/v1/governance/land-verifications/{plotId}/review", landMutate("requests.review", h.recordLandVerification))
	mux.Handle("GET /api/v1/governance/land-transfers", landRead("records.read", h.listLandTransfers))
	mux.Handle("PATCH /api/v1/governance/land-transfers/{id}", landMutate("requests.review", h.updateLandTransfer))
}

func (h *FieldLandHandler) agricultureOverview(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	overview, err := h.service.GetAgricultureOverview(r.Context(), principal.UserID, principal.Roles)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.AgricultureOfficerOverview]{
		Data:      overview,
		RequestID: reqID,
	})
}

func (h *FieldLandHandler) listFarmerVerifications(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	pagination, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	sortSpec, err := httpx.ParseSort(
		r.URL.Query().Get("sort"),
		farmerVerifSortAllowlist,
		httpx.SortSpec{Field: "created_at", Descending: true},
	)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid sort parameter.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	q := r.URL.Query()
	search := q.Get("q")
	if search == "" {
		search = q.Get("search")
	}
	items, total, err := h.service.ListFarmerVerifications(r.Context(), principal.UserID, ports.FarmerVerificationFilter{
		Status:   q.Get("status"),
		District: q.Get("district"),
		Search:   search,
		Limit:    pagination.Limit,
		Offset:   pagination.Offset,
		SortBy:   sortSpec.Field,
		SortDir:  sortDirectionString(sortSpec.Descending),
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(pagination, int(total))
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.FarmerVerification]{
		Data:      items,
		Meta:      &meta,
		RequestID: reqID,
	})
}

func (h *FieldLandHandler) updateFarmerVerification(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	var body struct {
		VerificationStatus string `json:"verificationStatus"`
		District           string `json:"district"`
		Division           string `json:"division"`
		AssignedArea       string `json:"assignedArea"`
		OfficerNotes       string `json:"officerNotes"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	updated, err := h.service.UpdateFarmerVerification(r.Context(), principal.UserID, r.PathValue("id"), domain.UpdateFarmerVerificationInput{
		VerificationStatus: body.VerificationStatus,
		District:           body.District,
		Division:           body.Division,
		AssignedArea:       body.AssignedArea,
		OfficerNotes:       body.OfficerNotes,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.FarmerVerification]{
		Data:      updated,
		RequestID: reqID,
	})
}

func (h *FieldLandHandler) listFieldInspections(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	pagination, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	sortSpec, err := httpx.ParseSort(
		r.URL.Query().Get("sort"),
		inspectionSortAllowlist,
		httpx.SortSpec{Field: "scheduled_date", Descending: false},
	)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid sort parameter.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	q := r.URL.Query()
	search := q.Get("q")
	if search == "" {
		search = q.Get("search")
	}
	items, total, err := h.service.ListFieldInspections(r.Context(), principal.UserID, ports.FieldInspectionFilter{
		Status:         q.Get("status"),
		InspectionType: q.Get("inspectionType"),
		District:       q.Get("district"),
		Search:         search,
		Limit:          pagination.Limit,
		Offset:         pagination.Offset,
		SortBy:         sortSpec.Field,
		SortDir:        sortDirectionString(sortSpec.Descending),
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(pagination, int(total))
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.FieldInspection]{
		Data:      items,
		Meta:      &meta,
		RequestID: reqID,
	})
}

func (h *FieldLandHandler) createFieldInspection(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	var body struct {
		PlotID            string   `json:"plotId"`
		CultivationPlanID string   `json:"cultivationPlanId"`
		FarmerUserID      string   `json:"farmerUserId"`
		PlotLabel         string   `json:"plotLabel"`
		District          string   `json:"district"`
		InspectionType    string   `json:"inspectionType"`
		ScheduledDate     string   `json:"scheduledDate"`
		Findings          string   `json:"findings"`
		EvidenceRefs      []string `json:"evidenceRefs"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	created, err := h.service.CreateFieldInspection(r.Context(), principal.UserID, domain.CreateFieldInspectionInput{
		PlotID:            body.PlotID,
		CultivationPlanID: body.CultivationPlanID,
		FarmerUserID:      body.FarmerUserID,
		PlotLabel:         body.PlotLabel,
		District:          body.District,
		InspectionType:    body.InspectionType,
		ScheduledDate:     body.ScheduledDate,
		Findings:          body.Findings,
		EvidenceRefs:      body.EvidenceRefs,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusCreated, httpx.Response[domain.FieldInspection]{
		Data:      created,
		RequestID: reqID,
	})
}

func (h *FieldLandHandler) updateFieldInspection(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	var body struct {
		InspectionStatus string   `json:"inspectionStatus"`
		ScheduledDate    string   `json:"scheduledDate"`
		Findings         string   `json:"findings"`
		EvidenceRefs     []string `json:"evidenceRefs"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	updated, err := h.service.UpdateFieldInspection(r.Context(), principal.UserID, r.PathValue("id"), domain.UpdateFieldInspectionInput{
		InspectionStatus: body.InspectionStatus,
		ScheduledDate:    body.ScheduledDate,
		Findings:         body.Findings,
		EvidenceRefs:     body.EvidenceRefs,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.FieldInspection]{
		Data:      updated,
		RequestID: reqID,
	})
}

func (h *FieldLandHandler) listAssistanceRequests(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	pagination, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	sortSpec, err := httpx.ParseSort(
		r.URL.Query().Get("sort"),
		assistanceSortAllowlist,
		httpx.SortSpec{Field: "created_at", Descending: true},
	)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid sort parameter.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	q := r.URL.Query()
	search := q.Get("q")
	if search == "" {
		search = q.Get("search")
	}
	items, total, err := h.service.ListAssistanceRequests(r.Context(), principal.UserID, ports.AssistanceRequestFilter{
		Status:         q.Get("status"),
		AssistanceType: q.Get("assistanceType"),
		District:       q.Get("district"),
		Search:         search,
		Limit:          pagination.Limit,
		Offset:         pagination.Offset,
		SortBy:         sortSpec.Field,
		SortDir:        sortDirectionString(sortSpec.Descending),
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(pagination, int(total))
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.AssistanceRequest]{
		Data:      items,
		Meta:      &meta,
		RequestID: reqID,
	})
}

func (h *FieldLandHandler) updateAssistanceRequest(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	var body struct {
		RequestStatus string `json:"requestStatus"`
		DecisionNotes string `json:"decisionNotes"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	updated, err := h.service.UpdateAssistanceRequest(r.Context(), principal.UserID, r.PathValue("id"), domain.UpdateAssistanceRequestInput{
		RequestStatus: body.RequestStatus,
		DecisionNotes: body.DecisionNotes,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.AssistanceRequest]{
		Data:      updated,
		RequestID: reqID,
	})
}

func (h *FieldLandHandler) listDistrictReports(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	rows, err := h.service.ListDistrictReports(r.Context(), principal.UserID, principal.Roles)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.DistrictReportRow]{
		Data:      rows,
		RequestID: reqID,
	})
}

func (h *FieldLandHandler) landRegistryOverview(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	overview, err := h.service.GetLandRegistryOverview(r.Context(), principal.UserID, principal.Roles)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.LandRegistryOverview]{
		Data:      overview,
		RequestID: reqID,
	})
}

func (h *FieldLandHandler) listLandVerifications(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	pagination, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	sortSpec, err := httpx.ParseSort(
		r.URL.Query().Get("sort"),
		landVerifSortAllowlist,
		httpx.SortSpec{Field: "verified_at", Descending: true},
	)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid sort parameter.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	q := r.URL.Query()
	search := q.Get("q")
	if search == "" {
		search = q.Get("search")
	}
	items, total, err := h.service.ListLandVerifications(r.Context(), principal.UserID, ports.LandVerificationFilter{
		Status:   q.Get("status"),
		District: q.Get("district"),
		PlotID:   q.Get("plotId"),
		Search:   search,
		Limit:    pagination.Limit,
		Offset:   pagination.Offset,
		SortBy:   sortSpec.Field,
		SortDir:  sortDirectionString(sortSpec.Descending),
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(pagination, int(total))
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.LandVerificationRecord]{
		Data:      items,
		Meta:      &meta,
		RequestID: reqID,
	})
}

func (h *FieldLandHandler) recordLandVerification(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	var body struct {
		PlotLabel        string  `json:"plotLabel"`
		OwnerUserID      string  `json:"ownerUserId"`
		OwnerName        string  `json:"ownerName"`
		District         string  `json:"district"`
		DeedNumber       string  `json:"deedNumber"`
		ExtentAcres      float64 `json:"extentAcres"`
		BoundaryVerified bool    `json:"boundaryVerified"`
		DecisionStatus   string  `json:"decisionStatus"`
		OfficerNotes     string  `json:"officerNotes"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	record, err := h.service.RecordLandVerification(r.Context(), principal.UserID, domain.RecordLandVerificationInput{
		PlotID:           r.PathValue("plotId"),
		PlotLabel:        body.PlotLabel,
		OwnerUserID:      body.OwnerUserID,
		OwnerName:        body.OwnerName,
		District:         body.District,
		DeedNumber:       body.DeedNumber,
		ExtentAcres:      body.ExtentAcres,
		BoundaryVerified: body.BoundaryVerified,
		DecisionStatus:   body.DecisionStatus,
		OfficerNotes:     body.OfficerNotes,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusCreated, httpx.Response[domain.LandVerificationRecord]{
		Data:      record,
		RequestID: reqID,
	})
}

func (h *FieldLandHandler) listLandTransfers(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	pagination, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	sortSpec, err := httpx.ParseSort(
		r.URL.Query().Get("sort"),
		landTransferSortAllowlist,
		httpx.SortSpec{Field: "created_at", Descending: true},
	)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid sort parameter.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	q := r.URL.Query()
	search := q.Get("q")
	if search == "" {
		search = q.Get("search")
	}
	disputeOnly := strings.EqualFold(strings.TrimSpace(q.Get("disputeOnly")), "true")
	items, total, err := h.service.ListLandTransfers(r.Context(), principal.UserID, ports.LandTransferFilter{
		Status:      q.Get("status"),
		District:    q.Get("district"),
		DisputeOnly: disputeOnly,
		Search:      search,
		Limit:       pagination.Limit,
		Offset:      pagination.Offset,
		SortBy:      sortSpec.Field,
		SortDir:     sortDirectionString(sortSpec.Descending),
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(pagination, int(total))
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.LandOwnershipTransfer]{
		Data:      items,
		Meta:      &meta,
		RequestID: reqID,
	})
}

func (h *FieldLandHandler) updateLandTransfer(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	var body struct {
		TransferStatus string `json:"transferStatus"`
		DisputeFlag    bool   `json:"disputeFlag"`
		DisputeSummary string `json:"disputeSummary"`
		OfficerNotes   string `json:"officerNotes"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	updated, err := h.service.UpdateLandTransfer(r.Context(), principal.UserID, r.PathValue("id"), domain.UpdateLandTransferInput{
		TransferStatus: body.TransferStatus,
		DisputeFlag:    body.DisputeFlag,
		DisputeSummary: body.DisputeSummary,
		OfficerNotes:   body.OfficerNotes,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.LandOwnershipTransfer]{
		Data:      updated,
		RequestID: reqID,
	})
}

func (h *FieldLandHandler) writeError(w http.ResponseWriter, r *http.Request, err error) {
	reqID := middleware.RequestIDFrom(r.Context())
	switch {
	case errors.Is(err, domain.ErrGovernanceInvalidInput):
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, err.Error(), reqID)
	case errors.Is(err, domain.ErrGovernanceNotFound):
		httpx.ErrorWithRequestID(w, http.StatusNotFound, "Requested governance record was not found.", reqID)
	case errors.Is(err, domain.ErrGovernanceForbidden):
		httpx.ErrorWithRequestID(w, http.StatusForbidden, "You do not have permission to perform this action.", reqID)
	default:
		if h.logger != nil {
			h.logger.Error("field/land governance error", "requestId", reqID, "error", err)
		}
		httpx.ErrorWithRequestID(w, http.StatusServiceUnavailable, "Field & Land governance service is temporarily unavailable.", reqID)
	}
}
