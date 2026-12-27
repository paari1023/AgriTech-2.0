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

type ComplianceFinanceHandler struct {
	service *application.ComplianceFinanceService
	logger  *slog.Logger
}

func NewComplianceFinanceHandler(service *application.ComplianceFinanceService, logger *slog.Logger) *ComplianceFinanceHandler {
	return &ComplianceFinanceHandler{service: service, logger: logger}
}

func (h *ComplianceFinanceHandler) Register(mux *http.ServeMux, identity *identityhttp.Handler, appOrigin string) {
	envRead := func(permission string, handler http.HandlerFunc) http.Handler {
		return identity.Authenticate(identityhttp.RequireAnyRole(
			[]string{"environmental_officer", "auditor"},
			identityhttp.RequirePermission(permission, handler),
		))
	}
	envMutate := func(permission string, handler http.HandlerFunc) http.Handler {
		return middleware.RequireSameOrigin(appOrigin,
			identity.Authenticate(identityhttp.RequireRole("environmental_officer",
				identityhttp.RequirePermission(permission, handler))))
	}
	bankRead := func(permission string, handler http.HandlerFunc) http.Handler {
		return identity.Authenticate(identityhttp.RequireAnyRole(
			[]string{"bank_officer", "auditor"},
			identityhttp.RequirePermission(permission, handler),
		))
	}
	bankMutate := func(permission string, handler http.HandlerFunc) http.Handler {
		return middleware.RequireSameOrigin(appOrigin,
			identity.Authenticate(identityhttp.RequireRole("bank_officer",
				identityhttp.RequirePermission(permission, handler))))
	}

	// Environmental Officer endpoints
	mux.Handle("GET /api/v1/governance/environmental/overview", envRead("records.read", h.envOverview))
	mux.Handle("GET /api/v1/governance/environmental/permits", envRead("records.read", h.listEnvPermits))
	mux.Handle("PATCH /api/v1/governance/environmental/permits/{id}", envMutate("requests.review", h.updateEnvPermit))
	mux.Handle("GET /api/v1/governance/environmental/inspections", envRead("records.read", h.listEnvInspections))
	mux.Handle("POST /api/v1/governance/environmental/inspections", envMutate("records.update", h.createEnvInspection))
	mux.Handle("PATCH /api/v1/governance/environmental/inspections/{id}", envMutate("records.update", h.updateEnvInspection))
	mux.Handle("GET /api/v1/governance/environmental/monitoring", envRead("records.read", h.listEnvMonitoring))
	mux.Handle("POST /api/v1/governance/environmental/monitoring", envMutate("records.update", h.createEnvMonitoring))
	mux.Handle("GET /api/v1/governance/environmental/violations", envRead("records.read", h.listEnvViolations))
	mux.Handle("PATCH /api/v1/governance/environmental/violations/{id}", envMutate("requests.review", h.updateEnvViolation))
	mux.Handle("GET /api/v1/governance/environmental/reports", envRead("reports.read", h.listEnvReports))

	// Bank Officer endpoints
	mux.Handle("GET /api/v1/governance/bank/overview", bankRead("records.read", h.bankOverview))
	mux.Handle("GET /api/v1/governance/bank/products", bankRead("records.read", h.listFinancialProducts))
	mux.Handle("POST /api/v1/governance/bank/products", bankMutate("records.update", h.createFinancialProduct))
	mux.Handle("GET /api/v1/governance/bank/applications", bankRead("records.read", h.listLoanApplications))
	mux.Handle("PATCH /api/v1/governance/bank/applications/{id}", bankMutate("requests.review", h.updateLoanApplication))
	mux.Handle("GET /api/v1/governance/bank/applications/{id}/consent-dossier", bankRead("records.read", h.getConsentDossier))
	mux.Handle("POST /api/v1/governance/bank/applications/{id}/credit-assessment", bankMutate("requests.review", h.runCreditAssessment))
	mux.Handle("GET /api/v1/governance/bank/district-reports", bankRead("reports.read", h.listDistrictFinancingReports))
}

func (h *ComplianceFinanceHandler) envOverview(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	ov, err := h.service.GetEnvironmentalOverview(r.Context(), principal.UserID)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.EnvironmentalOverview]{Data: ov, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) listEnvPermits(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	page, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	q := r.URL.Query()
	items, total, err := h.service.ListEnvironmentalPermits(r.Context(), principal.UserID, ports.EnvPermitFilter{
		Status:     q.Get("status"),
		PermitType: q.Get("permitType"),
		District:   q.Get("district"),
		Search:     q.Get("q"),
		Limit:      page.Limit,
		Offset:     page.Offset,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(page, int(total))
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.EnvironmentalPermit]{Data: items, Meta: &meta, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) updateEnvPermit(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	var body struct {
		PermitStatus      string `json:"permitStatus"`
		ConditionsSummary string `json:"conditionsSummary"`
		OfficerNotes      string `json:"officerNotes"`
		ValidUntil        string `json:"validUntil"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	updated, err := h.service.UpdateEnvironmentalPermit(r.Context(), principal.UserID, r.PathValue("id"), domain.UpdateEnvironmentalPermitInput{
		PermitStatus:      body.PermitStatus,
		ConditionsSummary: body.ConditionsSummary,
		OfficerNotes:      body.OfficerNotes,
		ValidUntil:        body.ValidUntil,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.EnvironmentalPermit]{Data: updated, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) listEnvInspections(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	page, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	q := r.URL.Query()
	items, total, err := h.service.ListEnvironmentalInspections(r.Context(), principal.UserID, ports.EnvInspectionFilter{
		Status:   q.Get("status"),
		Scope:    q.Get("scope"),
		District: q.Get("district"),
		Search:   q.Get("q"),
		Limit:    page.Limit,
		Offset:   page.Offset,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(page, int(total))
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.EnvironmentalInspection]{Data: items, Meta: &meta, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) createEnvInspection(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	var body struct {
		PlotID          string `json:"plotId"`
		PlotLabel       string `json:"plotLabel"`
		District        string `json:"district"`
		InspectionScope string `json:"inspectionScope"`
		ScheduledDate   string `json:"scheduledDate"`
		Findings        string `json:"findings"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	created, err := h.service.CreateEnvironmentalInspection(r.Context(), principal.UserID, domain.CreateEnvironmentalInspectionInput{
		PlotID:          body.PlotID,
		PlotLabel:       body.PlotLabel,
		District:        body.District,
		InspectionScope: body.InspectionScope,
		ScheduledDate:   body.ScheduledDate,
		Findings:        body.Findings,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusCreated, httpx.Response[domain.EnvironmentalInspection]{Data: created, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) updateEnvInspection(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	var body struct {
		InspectionStatus  string `json:"inspectionStatus"`
		ComplianceOutcome string `json:"complianceOutcome"`
		Findings          string `json:"findings"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	updated, err := h.service.UpdateEnvironmentalInspection(r.Context(), principal.UserID, r.PathValue("id"), domain.UpdateEnvironmentalInspectionInput{
		InspectionStatus:  body.InspectionStatus,
		ComplianceOutcome: body.ComplianceOutcome,
		Findings:          body.Findings,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.EnvironmentalInspection]{Data: updated, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) listEnvMonitoring(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	page, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	q := r.URL.Query()
	items, total, err := h.service.ListEnvironmentalMonitoring(r.Context(), principal.UserID, ports.EnvMonitoringFilter{
		Category:         q.Get("category"),
		ComplianceStatus: q.Get("status"),
		District:         q.Get("district"),
		Search:           q.Get("q"),
		Limit:            page.Limit,
		Offset:           page.Offset,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(page, int(total))
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.EnvironmentalMonitoringLog]{Data: items, Meta: &meta, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) createEnvMonitoring(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	var body struct {
		PlotID           string  `json:"plotId"`
		PlotLabel        string  `json:"plotLabel"`
		District         string  `json:"district"`
		MetricCategory   string  `json:"metricCategory"`
		ParameterName    string  `json:"parameterName"`
		MeasuredValue    float64 `json:"measuredValue"`
		Unit             string  `json:"unit"`
		ThresholdLimit   float64 `json:"thresholdLimit"`
		ComplianceStatus string  `json:"complianceStatus"`
		Notes            string  `json:"notes"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	created, err := h.service.CreateEnvironmentalMonitoring(r.Context(), principal.UserID, domain.CreateEnvironmentalMonitoringInput{
		PlotID:           body.PlotID,
		PlotLabel:        body.PlotLabel,
		District:         body.District,
		MetricCategory:   body.MetricCategory,
		ParameterName:    body.ParameterName,
		MeasuredValue:    body.MeasuredValue,
		Unit:             body.Unit,
		ThresholdLimit:   body.ThresholdLimit,
		ComplianceStatus: body.ComplianceStatus,
		Notes:            body.Notes,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusCreated, httpx.Response[domain.EnvironmentalMonitoringLog]{Data: created, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) listEnvViolations(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	page, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	q := r.URL.Query()
	items, total, err := h.service.ListEnvironmentalViolations(r.Context(), principal.UserID, ports.EnvViolationFilter{
		Status:        q.Get("status"),
		Category:      q.Get("category"),
		Severity:      q.Get("severity"),
		ComplaintOnly: strings.EqualFold(strings.TrimSpace(q.Get("complaintOnly")), "true"),
		Search:        q.Get("q"),
		Limit:         page.Limit,
		Offset:        page.Offset,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(page, int(total))
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.EnvironmentalViolation]{Data: items, Meta: &meta, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) updateEnvViolation(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	var body struct {
		Severity            string `json:"severity"`
		InvestigationStatus string `json:"investigationStatus"`
		ResolutionNotes     string `json:"resolutionNotes"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	updated, err := h.service.UpdateEnvironmentalViolation(r.Context(), principal.UserID, r.PathValue("id"), domain.UpdateEnvironmentalViolationInput{
		Severity:            body.Severity,
		InvestigationStatus: body.InvestigationStatus,
		ResolutionNotes:     body.ResolutionNotes,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.EnvironmentalViolation]{Data: updated, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) listEnvReports(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	rows, err := h.service.ListEnvironmentalReports(r.Context(), principal.UserID)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.EnvironmentalReportRow]{Data: rows, RequestID: reqID})
}

// Bank Officer Handlers
func (h *ComplianceFinanceHandler) bankOverview(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	ov, err := h.service.GetBankOverview(r.Context(), principal.UserID)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.BankOfficerOverview]{Data: ov, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) listFinancialProducts(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	items, err := h.service.ListFinancialProducts(r.Context(), principal.UserID)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.FinancialProduct]{Data: items, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) createFinancialProduct(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	var body struct {
		PlanName            string  `json:"planName"`
		PlanType            string  `json:"planType"`
		InterestRate        float64 `json:"interestRate"`
		MaxAmount           float64 `json:"maxAmount"`
		TenureMonths        int     `json:"tenureMonths"`
		Description         string  `json:"description"`
		EligibilityCriteria string  `json:"eligibilityCriteria"`
		IsActive            bool    `json:"isActive"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	created, err := h.service.CreateFinancialProduct(r.Context(), principal.UserID, domain.CreateFinancialProductInput{
		PlanName:            body.PlanName,
		PlanType:            body.PlanType,
		InterestRate:        body.InterestRate,
		MaxAmount:           body.MaxAmount,
		TenureMonths:        body.TenureMonths,
		Description:         body.Description,
		EligibilityCriteria: body.EligibilityCriteria,
		IsActive:            body.IsActive,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusCreated, httpx.Response[domain.FinancialProduct]{Data: created, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) listLoanApplications(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	page, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", reqID)
		return
	}
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	q := r.URL.Query()
	items, total, err := h.service.ListLoanApplications(r.Context(), principal.UserID, ports.LoanApplicationFilter{
		Status:          q.Get("status"),
		RepaymentStatus: q.Get("repaymentStatus"),
		District:        q.Get("district"),
		Search:          q.Get("q"),
		Limit:           page.Limit,
		Offset:          page.Offset,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(page, int(total))
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.LoanApplication]{Data: items, Meta: &meta, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) updateLoanApplication(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	var body struct {
		Status            string  `json:"status"`
		DocumentsVerified bool    `json:"documentsVerified"`
		DisbursedAmount   float64 `json:"disbursedAmount"`
		RepaymentStatus   string  `json:"repaymentStatus"`
		RepaidAmount      float64 `json:"repaidAmount"`
		OfficerNotes      string  `json:"officerNotes"`
	}
	if err := httpx.Decode(w, r, &body); err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Request body is invalid.", reqID)
		return
	}
	updated, err := h.service.UpdateLoanApplication(r.Context(), principal.UserID, r.PathValue("id"), domain.UpdateLoanApplicationInput{
		Status:            body.Status,
		DocumentsVerified: body.DocumentsVerified,
		DisbursedAmount:   body.DisbursedAmount,
		RepaymentStatus:   body.RepaymentStatus,
		RepaidAmount:      body.RepaidAmount,
		OfficerNotes:      body.OfficerNotes,
	})
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.LoanApplication]{Data: updated, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) getConsentDossier(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	dossier, err := h.service.GetConsentGatedDossier(r.Context(), principal.UserID, r.PathValue("id"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.ConsentGatedDossier]{Data: dossier, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) runCreditAssessment(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	res, err := h.service.RunCreditAssessment(r.Context(), principal.UserID, r.PathValue("id"))
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusCreated, httpx.Response[domain.CreditAssessmentResult]{Data: res, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) listDistrictFinancingReports(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.RequestIDFrom(r.Context())
	principal, _ := identityhttp.CurrentPrincipal(r.Context())
	rows, err := h.service.ListDistrictFinancingReports(r.Context(), principal.UserID)
	if err != nil {
		h.writeError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.DistrictFinancingReportRow]{Data: rows, RequestID: reqID})
}

func (h *ComplianceFinanceHandler) writeError(w http.ResponseWriter, r *http.Request, err error) {
	reqID := middleware.RequestIDFrom(r.Context())
	switch {
	case errors.Is(err, domain.ErrGovernanceInvalidInput):
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, err.Error(), reqID)
	case errors.Is(err, domain.ErrGovernanceNotFound):
		httpx.ErrorWithRequestID(w, http.StatusNotFound, "Requested governance record was not found.", reqID)
	case errors.Is(err, domain.ErrGovernanceForbidden):
		httpx.ErrorWithRequestID(w, http.StatusForbidden, "Active farmer data-access consent or permission is required for this action.", reqID)
	default:
		if h.logger != nil {
			h.logger.Error("compliance/finance governance error", "requestId", reqID, "error", err)
		}
		httpx.ErrorWithRequestID(w, http.StatusServiceUnavailable, "Compliance & Financing governance service is temporarily unavailable.", reqID)
	}
}
