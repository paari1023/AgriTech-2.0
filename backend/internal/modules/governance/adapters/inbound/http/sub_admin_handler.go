package http

import (
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/governance/domain"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
	"github.com/paari1023/AgriTech/backend/internal/shared/middleware"
)

var (
	thresholdSortAllowlist = map[string]string{
		"effectiveFrom": "effective_from",
		"cropType":      "crop_type",
		"region":        "region",
		"thresholdQty":  "threshold_qty",
	}
	disputeSortAllowlist = map[string]string{
		"raisedDate":       "raised_date",
		"resolutionStatus": "resolution_status",
		"disputeType":      "dispute_type",
	}
	auditLogSortAllowlist = map[string]string{
		"actionTime": "action_time",
		"actionType": "action_type",
	}
	reportSortAllowlist = map[string]string{
		"generatedDate": "generated_date",
		"reportType":    "report_type",
		"reportStatus":  "report_status",
	}
	anomalySortAllowlist = map[string]string{
		"detectedDate":     "detected_date",
		"severity":         "severity",
		"resolutionStatus": "resolution_status",
	}
)

type SubAdminHandler struct {
	service *application.SubAdminGovernanceService
	logger  *slog.Logger
}

func NewSubAdminHandler(service *application.SubAdminGovernanceService, logger *slog.Logger) *SubAdminHandler {
	return &SubAdminHandler{service: service, logger: logger}
}

func (h *SubAdminHandler) Register(mux *http.ServeMux, identity *identityhttp.Handler, appOrigin string) {
	caRead := func(permission string, handler http.HandlerFunc) http.Handler {
		return identity.Authenticate(identityhttp.RequireRole("consumer_affairs_officer",
			identityhttp.RequirePermission(permission, handler)))
	}
	sharedRead := func(permission string, handler http.HandlerFunc) http.Handler {
		return identity.Authenticate(identityhttp.RequireAnyRole([]string{"consumer_affairs_officer", "auditor"},
			identityhttp.RequirePermission(permission, handler)))
	}
	caMutate := func(permission string, handler http.HandlerFunc) http.Handler {
		return middleware.RequireSameOrigin(appOrigin,
			identity.Authenticate(identityhttp.RequireRole("consumer_affairs_officer",
				identityhttp.RequirePermission(permission, handler))))
	}
	auditorRead := func(permissions []string, handler http.HandlerFunc) http.Handler {
		return identity.Authenticate(identityhttp.RequireRole("auditor",
			identityhttp.RequireAnyPermission(permissions, handler)))
	}

	// Consumer Affairs Officer endpoints
	mux.Handle("GET /api/v1/governance/consumer-affairs/overview", caRead("records.read", h.consumerAffairsOverview))
	mux.Handle("GET /api/v1/governance/demand-thresholds", sharedRead("records.read", h.listDemandThresholds))
	mux.Handle("POST /api/v1/governance/demand-thresholds", caMutate("records.update", h.createDemandThreshold))
	mux.Handle("GET /api/v1/governance/disputes", sharedRead("records.read", h.listDisputes))
	mux.Handle("PATCH /api/v1/governance/disputes/{id}", caMutate("requests.review", h.resolveDispute))

	// Auditor endpoints — strictly GET / read-only
	mux.Handle("GET /api/v1/governance/auditor/overview",
		auditorRead([]string{"records.read", "reports.read", "audit.logs.read"}, h.auditorOverview))
	mux.Handle("GET /api/v1/governance/audit-logs",
		auditorRead([]string{"audit.logs.read"}, h.listAuditLogs))
	mux.Handle("GET /api/v1/governance/reports",
		auditorRead([]string{"reports.read"}, h.listReports))
	mux.Handle("GET /api/v1/governance/anomalies",
		auditorRead([]string{"records.read", "reports.read"}, h.listAnomalies))
}

func (h *SubAdminHandler) consumerAffairsOverview(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	overview, err := h.service.GetConsumerAffairsOverview(r.Context(), principal.UserID)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.ConsumerAffairsOverview]{
		Data:      overview,
		RequestID: reqID,
	})
}

func (h *SubAdminHandler) listDemandThresholds(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	pagination, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	sortSpec, err := httpx.ParseSort(
		r.URL.Query().Get("sort"),
		thresholdSortAllowlist,
		httpx.SortSpec{Field: "effective_from", Descending: true},
	)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid sort parameter.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	items, total, err := h.service.ListDemandThresholds(r.Context(), principal.UserID, ports.DemandThresholdFilter{
		Search:     r.URL.Query().Get("q"),
		Region:     r.URL.Query().Get("region"),
		SortColumn: sortSpec.Field,
		SortDesc:   sortSpec.Descending,
		Limit:      pagination.Limit,
		Offset:     pagination.Offset,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(pagination, total)
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.DemandThresholdRecord]{
		Data:      items,
		Meta:      &meta,
		RequestID: reqID,
	})
}

func (h *SubAdminHandler) createDemandThreshold(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	var body struct {
		CropType      string     `json:"cropType"`
		Region        string     `json:"region"`
		ThresholdQty  float64    `json:"thresholdQty"`
		EffectiveFrom *time.Time `json:"effectiveFrom"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	created, err := h.service.CreateDemandThreshold(r.Context(), principal.UserID, domain.CreateDemandThresholdInput{
		CropType:      body.CropType,
		Region:        body.Region,
		ThresholdQty:  body.ThresholdQty,
		EffectiveFrom: body.EffectiveFrom,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, httpx.Response[domain.DemandThresholdRecord]{
		Data:      created,
		RequestID: reqID,
	})
}

func (h *SubAdminHandler) listDisputes(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	pagination, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	sortSpec, err := httpx.ParseSort(
		r.URL.Query().Get("sort"),
		disputeSortAllowlist,
		httpx.SortSpec{Field: "raised_date", Descending: true},
	)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid sort parameter.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	q := r.URL.Query()
	items, total, err := h.service.ListDisputes(r.Context(), principal.UserID, ports.DisputeQueueFilter{
		Search:      q.Get("q"),
		Status:      q.Get("status"),
		DisputeType: q.Get("disputeType"),
		SortColumn:  sortSpec.Field,
		SortDesc:    sortSpec.Descending,
		Limit:       pagination.Limit,
		Offset:      pagination.Offset,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(pagination, total)
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.GovernanceDisputeRecord]{
		Data:      items,
		Meta:      &meta,
		RequestID: reqID,
	})
}

func (h *SubAdminHandler) resolveDispute(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	var body struct {
		ResolutionStatus string `json:"resolutionStatus"`
		ResolutionNote   string `json:"resolutionNote"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	updated, err := h.service.ResolveDispute(r.Context(), principal.UserID, domain.ResolveDisputeInput{
		ID:               r.PathValue("id"),
		ResolutionStatus: body.ResolutionStatus,
		ResolutionNote:   body.ResolutionNote,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.GovernanceDisputeRecord]{
		Data:      updated,
		RequestID: reqID,
	})
}

func (h *SubAdminHandler) auditorOverview(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	overview, err := h.service.GetAuditorOverview(r.Context(), principal.UserID)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.AuditorOverview]{
		Data:      overview,
		RequestID: reqID,
	})
}

func (h *SubAdminHandler) listAuditLogs(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	pagination, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	sortSpec, err := httpx.ParseSort(
		r.URL.Query().Get("sort"),
		auditLogSortAllowlist,
		httpx.SortSpec{Field: "action_time", Descending: true},
	)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid sort parameter.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	q := r.URL.Query()
	items, total, err := h.service.ListAuditLogs(r.Context(), principal.UserID, ports.AuditLogFilter{
		Search:     q.Get("q"),
		ActionType: q.Get("actionType"),
		SortColumn: sortSpec.Field,
		SortDesc:   sortSpec.Descending,
		Limit:      pagination.Limit,
		Offset:     pagination.Offset,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(pagination, total)
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.GovernanceAuditEvent]{
		Data:      items,
		Meta:      &meta,
		RequestID: reqID,
	})
}

func (h *SubAdminHandler) listReports(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	pagination, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	sortSpec, err := httpx.ParseSort(
		r.URL.Query().Get("sort"),
		reportSortAllowlist,
		httpx.SortSpec{Field: "generated_date", Descending: true},
	)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid sort parameter.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	q := r.URL.Query()
	items, total, err := h.service.ListComplianceReports(r.Context(), principal.UserID, ports.ReportFilter{
		Search:     q.Get("q"),
		ReportType: q.Get("reportType"),
		Status:     q.Get("status"),
		SortColumn: sortSpec.Field,
		SortDesc:   sortSpec.Descending,
		Limit:      pagination.Limit,
		Offset:     pagination.Offset,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(pagination, total)
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.ComplianceAssuranceReport]{
		Data:      items,
		Meta:      &meta,
		RequestID: reqID,
	})
}

func (h *SubAdminHandler) listAnomalies(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	pagination, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	sortSpec, err := httpx.ParseSort(
		r.URL.Query().Get("sort"),
		anomalySortAllowlist,
		httpx.SortSpec{Field: "detected_date", Descending: true},
	)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid sort parameter.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	q := r.URL.Query()
	items, total, err := h.service.ListAnomalies(r.Context(), principal.UserID, ports.AnomalyFilter{
		Search:     q.Get("q"),
		Severity:   q.Get("severity"),
		Status:     q.Get("status"),
		SortColumn: sortSpec.Field,
		SortDesc:   sortSpec.Descending,
		Limit:      pagination.Limit,
		Offset:     pagination.Offset,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(pagination, total)
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.GovernanceAnomaly]{
		Data:      items,
		Meta:      &meta,
		RequestID: reqID,
	})
}

func (h *SubAdminHandler) writeError(w http.ResponseWriter, r *http.Request, err error) {
	reqID := middleware.RequestIDFrom(r.Context())
	switch {
	case errors.Is(err, domain.ErrGovernanceInvalidInput):
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Please review the governance parameters and try again.", reqID)
	case errors.Is(err, domain.ErrGovernanceNotFound):
		httpx.ErrorWithRequestID(w, http.StatusNotFound, "The requested governance record was not found.", reqID)
	case errors.Is(err, domain.ErrGovernanceForbidden):
		httpx.ErrorWithRequestID(w, http.StatusForbidden, "This operation is not permitted.", reqID)
	case errors.Is(err, domain.ErrGovernanceUnavailable):
		if h.logger != nil {
			h.logger.Warn("governance sub-admin service unavailable", "request_id", reqID, "error", err)
		}
		httpx.ErrorWithRequestID(w, http.StatusServiceUnavailable, "Governance portal database permissions (migration 015) are not available yet.", reqID)
	default:
		if h.logger != nil {
			h.logger.Error("governance sub-admin operation failed", "request_id", reqID, "error", err)
		}
		httpx.ErrorWithRequestID(w, http.StatusInternalServerError, "The governance request could not be completed.", reqID)
	}
}
