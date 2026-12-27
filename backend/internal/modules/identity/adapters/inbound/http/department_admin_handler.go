package identityhttp

import (
	"errors"
	"net/http"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
	"github.com/paari1023/AgriTech/backend/internal/shared/middleware"
)

func (h *Handler) SetDepartmentAdminService(service *application.DepartmentAdminService) {
	h.departmentAdmin = service
}

func (h *Handler) registerDepartmentAdminRoutes(mux *http.ServeMux) {
	if h.departmentAdmin == nil {
		return
	}
	protect := func(permissions []string, handler http.HandlerFunc) http.Handler {
		return h.Authenticate(RequireRole(string(domain.RoleDepartmentAdmin),
			RequireAnyPermission(permissions, handler)))
	}
	mutate := func(permission string, handler http.HandlerFunc) http.Handler {
		return h.RequireSameOrigin(
			h.Authenticate(RequireRole(string(domain.RoleDepartmentAdmin),
				RequirePermission(permission, handler))),
		)
	}

	mux.Handle("GET /api/v1/identity/department-admin/overview",
		protect([]string{"records.read"}, h.departmentAdminOverview))
	mux.Handle("GET /api/v1/identity/department-admin/units",
		protect([]string{"records.read"}, h.departmentAdminListUnits))
	mux.Handle("GET /api/v1/identity/department-admin/staff",
		protect([]string{"records.read", "users.unit.manage"}, h.departmentAdminListStaff))
	mux.Handle("PATCH /api/v1/identity/department-admin/staff/{assignmentId}",
		mutate("users.unit.manage", h.departmentAdminUpdateStaffStatus))
	mux.Handle("GET /api/v1/identity/department-admin/requests",
		protect([]string{"records.read", "requests.review"}, h.departmentAdminListRequests))
	mux.Handle("PATCH /api/v1/identity/department-admin/requests/{requestId}",
		mutate("requests.review", h.departmentAdminReviewRequest))
}

func (h *Handler) departmentAdminOverview(w http.ResponseWriter, r *http.Request) {
	principal, _ := CurrentPrincipal(r.Context())
	stats, err := h.departmentAdmin.GetOverview(r.Context(), principal.UserID)
	if err != nil {
		h.writeDepartmentAdminError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[domain.DepartmentAdminOverview]{
		Data:      stats,
		RequestID: middleware.RequestIDFrom(r.Context()),
	})
}

func (h *Handler) departmentAdminListUnits(w http.ResponseWriter, r *http.Request) {
	principal, _ := CurrentPrincipal(r.Context())
	units, err := h.departmentAdmin.ListUnits(r.Context(), principal.UserID)
	if err != nil {
		h.writeDepartmentAdminError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.DepartmentUnitSummary]{
		Data:      units,
		RequestID: middleware.RequestIDFrom(r.Context()),
	})
}

func (h *Handler) departmentAdminListStaff(w http.ResponseWriter, r *http.Request) {
	pagination, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", middleware.RequestIDFrom(r.Context()))
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	q := r.URL.Query()
	items, total, err := h.departmentAdmin.ListStaff(r.Context(), principal.UserID, ports.DepartmentStaffFilter{
		Search:   q.Get("q"),
		UnitID:   q.Get("unitId"),
		RoleCode: q.Get("role"),
		Status:   q.Get("status"),
		Limit:    pagination.Limit,
		Offset:   pagination.Offset,
	})
	if err != nil {
		h.writeDepartmentAdminError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(pagination, total)
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.DepartmentStaffMember]{
		Data:      items,
		Meta:      &meta,
		RequestID: middleware.RequestIDFrom(r.Context()),
	})
}

func (h *Handler) departmentAdminUpdateStaffStatus(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Action string `json:"action"`
		Note   string `json:"note"`
	}
	if !decode(w, r, &body) {
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	err := h.departmentAdmin.SetStaffStatus(
		r.Context(),
		principal.UserID,
		r.PathValue("assignmentId"),
		body.Action,
		body.Note,
	)
	if err != nil {
		h.writeDepartmentAdminError(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, httpx.Response[map[string]bool]{
		Data:      map[string]bool{"ok": true},
		RequestID: middleware.RequestIDFrom(r.Context()),
	})
}

func (h *Handler) departmentAdminListRequests(w http.ResponseWriter, r *http.Request) {
	pagination, err := httpx.ParsePagination(r)
	if err != nil {
		httpx.ErrorWithRequestID(w, http.StatusBadRequest, "Invalid pagination parameters.", middleware.RequestIDFrom(r.Context()))
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	q := r.URL.Query()
	items, total, err := h.departmentAdmin.ListAccessRequests(r.Context(), principal.UserID, ports.DepartmentRequestFilter{
		Status: q.Get("status"),
		Search: q.Get("q"),
		Limit:  pagination.Limit,
		Offset: pagination.Offset,
	})
	if err != nil {
		h.writeDepartmentAdminError(w, r, err)
		return
	}
	meta := httpx.NewPageMeta(pagination, total)
	w.Header().Set("Cache-Control", "no-store")
	httpx.JSON(w, http.StatusOK, httpx.Response[[]domain.AccessRequest]{
		Data:      items,
		Meta:      &meta,
		RequestID: middleware.RequestIDFrom(r.Context()),
	})
}

func (h *Handler) departmentAdminReviewRequest(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Decision        string   `json:"decision"`
		AssignedUnitID  string   `json:"assignedUnitId"`
		Permissions     []string `json:"permissions"`
		RejectionReason string   `json:"rejectionReason"`
	}
	if !decode(w, r, &body) {
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	err := h.departmentAdmin.ReviewAccessRequest(r.Context(), principal.UserID, ports.DepartmentReviewRequestInput{
		RequestID:       r.PathValue("requestId"),
		Decision:        body.Decision,
		AssignedUnitID:  body.AssignedUnitID,
		Permissions:     body.Permissions,
		RejectionReason: body.RejectionReason,
	})
	if err != nil {
		h.writeDepartmentAdminError(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, httpx.Response[map[string]bool]{
		Data:      map[string]bool{"ok": true},
		RequestID: middleware.RequestIDFrom(r.Context()),
	})
}

func (h *Handler) writeDepartmentAdminError(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, domain.ErrSubAdminSchemaMissing) {
		httpx.ErrorWithRequestID(
			w,
			http.StatusServiceUnavailable,
			"Department Admin portal database permissions (migration 015) have not been applied yet.",
			middleware.RequestIDFrom(r.Context()),
		)
		return
	}
	h.writeSuperAdminErrorWithRequest(w, r, err)
}
