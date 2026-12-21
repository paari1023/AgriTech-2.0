package identityhttp

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
	"github.com/paari1023/AgriTech/backend/internal/shared/middleware"
)

func (h *Handler) SetSuperAdminService(service *application.SuperAdminService) {
	h.superAdmin = service
}

func (h *Handler) registerSuperAdminRoutes(mux *http.ServeMux) {
	if h.superAdmin == nil {
		return
	}
	// Dedicated Super Admin authentication entry point (no public registration route).
	mux.HandleFunc("POST /api/super-admin/auth/login", h.superAdminLogin)

	// Invitation onboarding (normal AgriTech authentication & verification flow).
	mux.HandleFunc("GET /api/auth/invitations/preview", h.previewInvitation)
	mux.HandleFunc("POST /api/auth/invitations/verify-email", h.verifyInvitationEmail)
	mux.HandleFunc("POST /api/auth/invitations/begin-onboarding", h.beginInvitationOnboarding)
	mux.HandleFunc("GET /api/auth/invitations/context", h.invitationContext)
	mux.HandleFunc("POST /api/auth/invitations/accept-new", h.acceptInvitationNewUser)
	mux.Handle("POST /api/auth/invitations/accept-existing", h.Authenticate(http.HandlerFunc(h.acceptInvitationExistingUser)))

	// Authenticated staff access requests (distinct from invitations).
	mux.Handle("GET /api/auth/access-requests/options", h.Authenticate(http.HandlerFunc(h.accessRequestOptions)))
	mux.Handle("POST /api/auth/access-requests", h.Authenticate(http.HandlerFunc(h.submitAccessRequest)))

	// Protected Super Admin control centre endpoints.
	protect := func(handler http.HandlerFunc) http.Handler {
		return h.Authenticate(RequireRole(string(domain.RoleSuperAdmin), handler))
	}
	mux.Handle("GET /api/super-admin/overview", protect(h.superAdminOverview))
	mux.Handle("GET /api/super-admin/sectors", protect(h.superAdminListSectors))
	mux.Handle("POST /api/super-admin/sectors", protect(h.superAdminCreateSector))
	mux.Handle("PATCH /api/super-admin/sectors/{id}", protect(h.superAdminUpdateSector))
	mux.Handle("GET /api/super-admin/units", protect(h.superAdminListUnits))
	mux.Handle("POST /api/super-admin/units", protect(h.superAdminCreateUnit))
	mux.Handle("PATCH /api/super-admin/units/{id}", protect(h.superAdminUpdateUnit))
	mux.Handle("GET /api/super-admin/roles", protect(h.superAdminListRoles))
	mux.Handle("PUT /api/super-admin/roles/{roleCode}/permissions", protect(h.superAdminSetRolePermissions))
	mux.Handle("GET /api/super-admin/invitations", protect(h.superAdminListInvitations))
	mux.Handle("POST /api/super-admin/invitations", protect(h.superAdminCreateInvitation))
	mux.Handle("POST /api/super-admin/invitations/{id}/resend", protect(h.superAdminResendInvitation))
	mux.Handle("POST /api/super-admin/invitations/{id}/revoke", protect(h.superAdminRevokeInvitation))
	mux.Handle("GET /api/super-admin/administrators", protect(h.superAdminListAdministrators))
	mux.Handle("PATCH /api/super-admin/assignments/{id}", protect(h.superAdminUpdateAssignment))
	mux.Handle("POST /api/super-admin/administrators/{userId}/status", protect(h.superAdminSetAccessStatus))
	mux.Handle("GET /api/super-admin/access-requests", protect(h.superAdminListAccessRequests))
	mux.Handle("POST /api/super-admin/access-requests/{id}/review", protect(h.superAdminReviewAccessRequest))
	mux.Handle("GET /api/super-admin/audit-logs", protect(h.superAdminListAuditLogs))
}

func (h *Handler) superAdminLogin(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) || !h.allow(w, r, 6) {
		return
	}
	var body struct {
		Identifier string `json:"identifier"`
		Password   string `json:"password"`
	}
	if !decode(w, r, &body) {
		return
	}
	session, profile, err := h.superAdmin.LoginSuperAdmin(r.Context(), body.Identifier, body.Password)
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	if oldToken, hasOld := h.sessionToken(r); hasOld {
		_ = h.service.Logout(r.Context(), oldToken)
	}
	h.setSession(w, session)
	httpx.JSON(w, http.StatusOK, map[string]any{
		"user":     profile,
		"redirect": "/super-admin/dashboard",
	})
}

func (h *Handler) superAdminOverview(w http.ResponseWriter, r *http.Request) {
	principal, _ := CurrentPrincipal(r.Context())
	stats, recent, err := h.superAdmin.GetOverview(r.Context(), principal.UserID)
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{
		"stats":          stats,
		"recentActivity": recent,
	})
}

func (h *Handler) superAdminListSectors(w http.ResponseWriter, r *http.Request) {
	principal, _ := CurrentPrincipal(r.Context())
	sectors, err := h.superAdmin.ListSectors(r.Context(), principal.UserID)
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"sectors": sectors})
}

func (h *Handler) superAdminCreateSector(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	var body struct {
		Code        string   `json:"code"`
		Name        string   `json:"name"`
		Description string   `json:"description"`
		RoleCodes   []string `json:"roleCodes"`
	}
	if !decode(w, r, &body) {
		return
	}
	id, err := h.superAdmin.CreateSector(r.Context(), principal.UserID, ports.CreateSectorInput{
		Code:        body.Code,
		Name:        body.Name,
		Description: body.Description,
		RoleCodes:   body.RoleCodes,
	})
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]string{"id": id})
}

func (h *Handler) superAdminUpdateSector(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	var body struct {
		Name        string   `json:"name"`
		Description string   `json:"description"`
		Status      string   `json:"status"`
		RoleCodes   []string `json:"roleCodes"`
	}
	if !decode(w, r, &body) {
		return
	}
	err := h.superAdmin.UpdateSector(r.Context(), principal.UserID, ports.UpdateSectorInput{
		SectorID:    r.PathValue("id"),
		Name:        body.Name,
		Description: body.Description,
		Status:      body.Status,
		RoleCodes:   body.RoleCodes,
	})
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) superAdminListUnits(w http.ResponseWriter, r *http.Request) {
	principal, _ := CurrentPrincipal(r.Context())
	units, err := h.superAdmin.ListUnits(r.Context(), principal.UserID, r.URL.Query().Get("sectorId"))
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"units": units})
}

func (h *Handler) superAdminCreateUnit(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	var body struct {
		SectorID    string `json:"sectorId"`
		UnitType    string `json:"unitType"`
		Code        string `json:"code"`
		Name        string `json:"name"`
		Description string `json:"description"`
	}
	if !decode(w, r, &body) {
		return
	}
	id, err := h.superAdmin.CreateUnit(r.Context(), principal.UserID, ports.CreateUnitInput{
		SectorID:    body.SectorID,
		UnitType:    body.UnitType,
		Code:        body.Code,
		Name:        body.Name,
		Description: body.Description,
	})
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]string{"id": id})
}

func (h *Handler) superAdminUpdateUnit(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	var body struct {
		UnitType    string `json:"unitType"`
		Name        string `json:"name"`
		Description string `json:"description"`
		Status      string `json:"status"`
	}
	if !decode(w, r, &body) {
		return
	}
	err := h.superAdmin.UpdateUnit(r.Context(), principal.UserID, ports.UpdateUnitInput{
		UnitID:      r.PathValue("id"),
		UnitType:    body.UnitType,
		Name:        body.Name,
		Description: body.Description,
		Status:      body.Status,
	})
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) superAdminListRoles(w http.ResponseWriter, r *http.Request) {
	principal, _ := CurrentPrincipal(r.Context())
	catalog, err := h.superAdmin.ListRolesAndPermissions(r.Context(), principal.UserID)
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, catalog)
}

func (h *Handler) superAdminSetRolePermissions(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	var body struct {
		Permissions []string `json:"permissions"`
	}
	if !decode(w, r, &body) {
		return
	}
	if err := h.superAdmin.SetRolePermissions(r.Context(), principal.UserID, r.PathValue("roleCode"), body.Permissions); err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) superAdminListInvitations(w http.ResponseWriter, r *http.Request) {
	principal, _ := CurrentPrincipal(r.Context())
	invitations, err := h.superAdmin.ListInvitations(r.Context(), principal.UserID, r.URL.Query().Get("status"))
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"invitations": invitations})
}

func (h *Handler) superAdminCreateInvitation(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) || !h.allow(w, r, 30) {
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	var body struct {
		Email       string   `json:"email"`
		RoleCode    string   `json:"roleCode"`
		SectorID    string   `json:"sectorId"`
		UnitID      string   `json:"unitId"`
		ScopeLevel  string   `json:"scopeLevel"`
		Permissions []string `json:"permissions"`
	}
	if !decode(w, r, &body) {
		return
	}
	result, err := h.superAdmin.CreateInvitation(r.Context(), principal.UserID, application.InviteAdminRequest{
		Email:       body.Email,
		RoleCode:    body.RoleCode,
		SectorID:    body.SectorID,
		UnitID:      body.UnitID,
		ScopeLevel:  body.ScopeLevel,
		Permissions: body.Permissions,
	})
	if err != nil {
		h.writeSuperAdminErrorWithRequest(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, result)
}

func (h *Handler) superAdminResendInvitation(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) || !h.allow(w, r, 30) {
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	result, err := h.superAdmin.ResendInvitation(r.Context(), principal.UserID, r.PathValue("id"))
	if err != nil {
		h.writeSuperAdminErrorWithRequest(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, result)
}

func (h *Handler) superAdminRevokeInvitation(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	if err := h.superAdmin.RevokeInvitation(r.Context(), principal.UserID, r.PathValue("id")); err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) previewInvitation(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !h.allow(w, r, 20) {
		return
	}
	preview, err := h.superAdmin.LookupInvitation(r.Context(), r.URL.Query().Get("token"))
	if err != nil {
		h.logger.Warn("invitation stage failed",
			"request_id", middleware.RequestIDFrom(r.Context()),
			"stage", "preview",
		)
		h.writeSuperAdminError(w, err)
		return
	}
	h.logger.Info("invitation stage completed",
		"request_id", middleware.RequestIDFrom(r.Context()),
		"stage", "preview",
		"status", preview.Status,
		"existing_account", preview.ExistingAccount,
		"email_verification_required", preview.EmailVerificationRequired,
	)
	httpx.JSON(w, http.StatusOK, map[string]any{"invitation": preview})
}

func (h *Handler) inviteProofCookieName() string {
	if h.config.Environment == "production" {
		return "__Host-agri_invite_proof"
	}
	return "agri_invite_proof"
}

func (h *Handler) inviteProofCookie(r *http.Request) string {
	cookie, err := r.Cookie(h.inviteProofCookieName())
	if err != nil {
		return ""
	}
	return strings.TrimSpace(cookie.Value)
}

func (h *Handler) setInviteProofCookie(w http.ResponseWriter, rawProof string, expiresAt time.Time) {
	maxAge := int(time.Until(expiresAt).Seconds())
	if maxAge < 1 {
		maxAge = 1
	}
	http.SetCookie(w, &http.Cookie{
		Name:     h.inviteProofCookieName(),
		Value:    rawProof,
		Path:     "/",
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   h.config.Environment == "production",
		SameSite: http.SameSiteLaxMode,
	})
}

func (h *Handler) clearInviteProofCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     h.inviteProofCookieName(),
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   h.config.Environment == "production",
		SameSite: http.SameSiteLaxMode,
	})
}

func (h *Handler) verifyInvitationEmail(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !h.sameOrigin(w, r) || !h.allow(w, r, 10) {
		return
	}
	var body struct {
		Token           string `json:"token"`
		FirebaseIDToken string `json:"firebaseIdToken"`
	}
	if !decode(w, r, &body) {
		return
	}
	verified, err := h.superAdmin.VerifyInvitationEmail(r.Context(), body.Token, body.FirebaseIDToken)
	if err != nil {
		h.logger.Warn("invitation stage failed",
			"request_id", middleware.RequestIDFrom(r.Context()),
			"stage", "verify_email",
		)
		h.writeSuperAdminError(w, err)
		return
	}
	h.setInviteProofCookie(w, verified.EmailProof, verified.ExpiresAt)
	h.logger.Info("invitation stage completed",
		"request_id", middleware.RequestIDFrom(r.Context()),
		"stage", "verify_email",
		"proof_cookie_set", true,
		"cookie_name", h.inviteProofCookieName(),
		"secure", h.config.Environment == "production",
	)
	httpx.JSON(w, http.StatusOK, verified)
}

func (h *Handler) beginInvitationOnboarding(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !h.sameOrigin(w, r) || !h.allow(w, r, 10) {
		return
	}
	var body struct {
		Token string `json:"token"`
		Email string `json:"email"`
	}
	if !decode(w, r, &body) {
		return
	}
	verified, preview, err := h.superAdmin.BeginInvitationOnboarding(r.Context(), body.Token, body.Email)
	if err != nil {
		h.logger.Warn("invitation stage failed",
			"request_id", middleware.RequestIDFrom(r.Context()),
			"stage", "begin_onboarding",
		)
		h.writeSuperAdminError(w, err)
		return
	}
	h.setInviteProofCookie(w, verified.EmailProof, verified.ExpiresAt)
	h.logger.Info("invitation stage completed",
		"request_id", middleware.RequestIDFrom(r.Context()),
		"stage", "begin_onboarding",
		"proof_cookie_set", true,
		"existing_account", preview.ExistingAccount,
	)
	httpx.JSON(w, http.StatusOK, map[string]any{
		"email":      verified.Email,
		"expiresAt":  verified.ExpiresAt,
		"invitation": preview,
	})
}

func (h *Handler) invitationContext(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !h.allow(w, r, 30) {
		return
	}
	proof := h.inviteProofCookie(r)
	if proof == "" {
		h.logger.Warn("invitation stage failed",
			"request_id", middleware.RequestIDFrom(r.Context()),
			"stage", "context",
			"proof_cookie_present", false,
		)
		httpx.Error(w, http.StatusUnauthorized, "Your verified invitation session has expired. Open your invitation link again or ask your Super Admin to resend.")
		return
	}
	preview, err := h.superAdmin.GetVerifiedInvitationContext(r.Context(), proof)
	if err != nil {
		h.clearInviteProofCookie(w)
		h.logger.Warn("invitation stage failed",
			"request_id", middleware.RequestIDFrom(r.Context()),
			"stage", "context",
			"proof_cookie_present", true,
		)
		h.writeSuperAdminError(w, err)
		return
	}
	h.logger.Info("invitation stage completed",
		"request_id", middleware.RequestIDFrom(r.Context()),
		"stage", "context",
		"proof_cookie_present", true,
		"existing_account", preview.ExistingAccount,
		"role_code", preview.RoleCode,
		"status", preview.Status,
	)
	httpx.JSON(w, http.StatusOK, map[string]any{"invitation": preview})
}

func (h *Handler) acceptInvitationNewUser(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) || !h.allow(w, r, 6) {
		return
	}
	var body struct {
		Token           string `json:"token"`
		Email           string `json:"email"`
		EmailProof      string `json:"emailProof"`
		Challenge       string `json:"challenge"`
		Name            string `json:"name"`
		Password        string `json:"password"`
		ConfirmPassword string `json:"confirmPassword"`
	}
	if !decode(w, r, &body) {
		return
	}
	proof := strings.TrimSpace(body.EmailProof)
	if proof == "" {
		proof = h.inviteProofCookie(r)
	}
	profile, err := h.superAdmin.AcceptInvitationNewUser(
		r.Context(), body.Token, body.Email, proof, body.Challenge, body.Name, body.Password, body.ConfirmPassword,
	)
	if err != nil {
		h.writeSuperAdminErrorWithRequest(w, r, err)
		return
	}
	h.clearInviteProofCookie(w)
	// Clear any pre-existing browser session cookie so the newly registered
	// user always lands cleanly on /login?registered=1 and signs in normally.
	h.clearSession(w)
	httpx.JSON(w, http.StatusCreated, map[string]any{
		"registered": true,
		"user":       profile,
		"redirect":   "/login?registered=1",
	})
}

func (h *Handler) acceptInvitationExistingUser(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) || !h.allow(w, r, 10) {
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	var body struct {
		Token      string `json:"token"`
		Email      string `json:"email"`
		EmailProof string `json:"emailProof"`
	}
	if !decode(w, r, &body) {
		return
	}
	proof := strings.TrimSpace(body.EmailProof)
	if proof == "" {
		proof = h.inviteProofCookie(r)
	}
	profile, err := h.superAdmin.AcceptInvitationExistingUser(r.Context(), body.Token, body.Email, proof, principal.UserID)
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	h.clearInviteProofCookie(w)
	httpx.JSON(w, http.StatusOK, map[string]any{
		"user":     profile,
		"redirect": profile.PostLoginRedirect(),
	})
}

func (h *Handler) superAdminListAdministrators(w http.ResponseWriter, r *http.Request) {
	principal, _ := CurrentPrincipal(r.Context())
	query := r.URL.Query()
	entries, err := h.superAdmin.ListAdministrators(r.Context(), principal.UserID, ports.DirectoryFilter{
		Search:   query.Get("search"),
		SectorID: query.Get("sectorId"),
		UnitID:   query.Get("unitId"),
		RoleCode: query.Get("role"),
		Status:   query.Get("status"),
	})
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"administrators": entries})
}

func (h *Handler) superAdminUpdateAssignment(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	var body struct {
		RoleCode    string   `json:"roleCode"`
		SectorID    string   `json:"sectorId"`
		UnitID      string   `json:"unitId"`
		ScopeLevel  string   `json:"scopeLevel"`
		Permissions []string `json:"permissions"`
	}
	if !decode(w, r, &body) {
		return
	}
	err := h.superAdmin.UpdateAssignment(r.Context(), principal.UserID, ports.UpdateAssignmentInput{
		AssignmentID: r.PathValue("id"),
		RoleCode:     body.RoleCode,
		SectorID:     body.SectorID,
		UnitID:       body.UnitID,
		ScopeLevel:   body.ScopeLevel,
		Permissions:  body.Permissions,
	})
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) superAdminSetAccessStatus(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	var body struct {
		Action       string `json:"action"`
		AssignmentID string `json:"assignmentId"`
	}
	if !decode(w, r, &body) {
		return
	}
	err := h.superAdmin.SetAdministratorAccessStatus(r.Context(), principal.UserID, r.PathValue("userId"), body.AssignmentID, body.Action)
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) accessRequestOptions(w http.ResponseWriter, r *http.Request) {
	options, err := h.superAdmin.ListActiveSectorsForRequest(r.Context())
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"sectors": options})
}

func (h *Handler) submitAccessRequest(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) || !h.allow(w, r, 5) {
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	var body struct {
		WorkEmail     string `json:"workEmail"`
		SectorID      string `json:"sectorId"`
		UnitID        string `json:"unitId"`
		RoleCode      string `json:"roleCode"`
		Justification string `json:"justification"`
	}
	if !decode(w, r, &body) {
		return
	}
	id, err := h.superAdmin.SubmitAccessRequest(r.Context(), principal.UserID, ports.SubmitAccessRequestInput{
		WorkEmail:     body.WorkEmail,
		SectorID:      body.SectorID,
		UnitID:        body.UnitID,
		RoleCode:      body.RoleCode,
		Justification: body.Justification,
	})
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]string{"id": id})
}

func (h *Handler) superAdminListAccessRequests(w http.ResponseWriter, r *http.Request) {
	principal, _ := CurrentPrincipal(r.Context())
	requests, err := h.superAdmin.ListAccessRequests(r.Context(), principal.UserID, r.URL.Query().Get("status"))
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"requests": requests})
}

func (h *Handler) superAdminReviewAccessRequest(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, _ := CurrentPrincipal(r.Context())
	var body struct {
		Decision        string   `json:"decision"`
		AssignedUnitID  string   `json:"assignedUnitId"`
		ScopeLevel      string   `json:"scopeLevel"`
		Permissions     []string `json:"permissions"`
		RejectionReason string   `json:"rejectionReason"`
	}
	if !decode(w, r, &body) {
		return
	}
	err := h.superAdmin.ReviewAccessRequest(r.Context(), principal.UserID, ports.ReviewAccessRequestInput{
		RequestID:       r.PathValue("id"),
		Decision:        body.Decision,
		AssignedUnitID:  body.AssignedUnitID,
		ScopeLevel:      body.ScopeLevel,
		Permissions:     body.Permissions,
		RejectionReason: body.RejectionReason,
	})
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) superAdminListAuditLogs(w http.ResponseWriter, r *http.Request) {
	principal, _ := CurrentPrincipal(r.Context())
	limit := 100
	if raw := strings.TrimSpace(r.URL.Query().Get("limit")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil {
			limit = parsed
		}
	}
	logs, err := h.superAdmin.ListAuditLogs(r.Context(), principal.UserID, r.URL.Query().Get("actionType"), limit)
	if err != nil {
		h.writeSuperAdminError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"logs": logs})
}

func (h *Handler) writeSuperAdminError(w http.ResponseWriter, err error) {
	h.writeSuperAdminErrorWithRequest(w, nil, err)
}

func (h *Handler) writeSuperAdminErrorWithRequest(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, domain.ErrSuperAdminSchemaMissing):
		httpx.Error(w, http.StatusServiceUnavailable, "Super Admin portal migration 007 has not been applied to the database yet.")
	case errors.Is(err, domain.ErrInvalidEmail), errors.Is(err, domain.ErrInvalidAdminInput):
		httpx.Error(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, domain.ErrForbiddenOperation):
		httpx.Error(w, http.StatusForbidden, "This operation is not permitted.")
	case errors.Is(err, domain.ErrResourceNotFound):
		httpx.Error(w, http.StatusNotFound, "The requested administrative record was not found.")
	case errors.Is(err, domain.ErrResourceConflict):
		httpx.Error(w, http.StatusConflict, "A conflicting active record or pending invitation already exists. Refresh the list and use Resend if needed.")
	case errors.Is(err, domain.ErrInvalidInvitation):
		httpx.Error(w, http.StatusGone, "This invitation is invalid, expired, revoked, or already accepted.")
	case errors.Is(err, ports.ErrEmailVerificationRequired):
		httpx.Error(w, http.StatusForbidden, "Verify your invitation email link before completing administrator onboarding.")
	case errors.Is(err, ports.ErrInvalidEmailProof):
		httpx.Error(w, http.StatusUnauthorized, "Your email verification proof is invalid or expired. Reopen your invitation email link or ask your Super Admin to resend.")
	case errors.Is(err, ports.ErrInvalidFirebaseIDToken):
		httpx.Error(w, http.StatusUnauthorized, "Firebase email-link verification failed or expired. Ask your Super Admin to resend your invitation.")
	case errors.Is(err, ports.ErrDatabaseTimeout), errors.Is(err, ports.ErrRequestCanceled):
		h.logSuperAdminDBError(r, err)
		httpx.Error(w, http.StatusGatewayTimeout, "The database took too long to respond. Refresh the list to check whether the record was created before retrying.")
	case errors.Is(err, ports.ErrDatabaseUnavailable):
		h.logSuperAdminDBError(r, err)
		httpx.Error(w, http.StatusServiceUnavailable, "The database is temporarily unavailable. Refresh the list and try again shortly.")
	case errors.Is(err, application.ErrInvalidCredentials):
		httpx.Error(w, http.StatusUnauthorized, "Super Admin credentials are incorrect or this account does not have Super Admin access.")
	default:
		var dbErr *ports.DatabaseOperationError
		if errors.As(err, &dbErr) {
			h.logSuperAdminDBError(r, err)
			httpx.Error(w, http.StatusInternalServerError, "The request could not be completed.")
			return
		}
		h.writeError(w, err)
	}
}

func (h *Handler) logSuperAdminDBError(r *http.Request, err error) {
	reqID := ""
	path := ""
	if r != nil {
		reqID = middleware.RequestIDFrom(r.Context())
		path = r.URL.Path
	}
	var dbErr *ports.DatabaseOperationError
	if errors.As(err, &dbErr) {
		attrs := []any{
			"request_id", reqID,
			"path", path,
			"operation", dbErr.Operation,
			"category", dbErr.Category,
			"sqlstate", dbErr.SQLState,
			"constraint", dbErr.Constraint,
		}
		if dbErr.Schema != "" {
			attrs = append(attrs, "schema", dbErr.Schema)
		}
		if dbErr.Table != "" {
			attrs = append(attrs, "table", dbErr.Table)
		}
		if dbErr.Column != "" {
			attrs = append(attrs, "column", dbErr.Column)
		}
		if dbErr.Routine != "" {
			attrs = append(attrs, "routine", dbErr.Routine)
		}
		if dbErr.PGMessage != "" {
			attrs = append(attrs, "pg_message", dbErr.PGMessage)
		}
		if dbErr.PGWhere != "" {
			attrs = append(attrs, "pg_where", dbErr.PGWhere)
		}
		h.logger.Error("super admin database operation failed", attrs...)
		return
	}
	h.logger.Error("super admin database operation failed",
		"request_id", reqID,
		"path", path,
		"error", err,
	)
}
