package identityhttp

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/config"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
)

var ErrUnauthenticated = errors.New("authentication required")

type Handler struct {
	service         *application.Service
	superAdmin      *application.SuperAdminService
	departmentAdmin *application.DepartmentAdminService
	notifications   *application.NotificationService
	profileUpdater  ProfileUpdater
	config          config.Config
	logger          *slog.Logger
	limiter         *limiter
}

func NewHandler(service *application.Service, cfg config.Config, logger *slog.Logger) *Handler {
	return &Handler{service: service, config: cfg, logger: logger, limiter: newLimiter()}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/auth/config", h.configEndpoint)
	mux.HandleFunc("POST /api/auth/registration/availability", h.registrationAvailability)
	mux.HandleFunc("POST /api/auth/firebase-verify", h.firebaseVerify)
	mux.HandleFunc("POST /api/auth/register", h.register)
	mux.HandleFunc("POST /api/auth/login", h.login)
	mux.HandleFunc("POST /api/auth/logout", h.logout)
	mux.HandleFunc("POST /api/auth/refresh", h.refresh)
	mux.HandleFunc("POST /api/auth/recover/complete", h.recoverComplete)
	mux.HandleFunc("GET /api/auth/me", h.me)
	h.registerSuperAdminRoutes(mux)
	h.registerDepartmentAdminRoutes(mux)
	h.registerNotificationRoutes(mux)
	h.registerProfileRoutes(mux)
}

func (h *Handler) configEndpoint(w http.ResponseWriter, _ *http.Request) {
	httpx.JSON(w, http.StatusOK, map[string]any{
		"authBackend": "go", "otpProvider": "firebase", "otpLength": 6,
		"otpConfigured": h.config.FirebaseProjectID != "",
	})
}

func (h *Handler) registrationAvailability(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !h.sameOrigin(w, r) || !h.allow(w, r, 5) {
		return
	}
	var body struct {
		Mobile string `json:"mobile"`
	}
	if !decode(w, r, &body) {
		return
	}
	available, err := h.service.RegistrationMobileAvailable(r.Context(), body.Mobile)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"available": available})
}

func (h *Handler) firebaseVerify(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) || !h.allow(w, r, 8) {
		return
	}
	var body struct {
		IDToken string `json:"idToken"`
		Purpose string `json:"purpose"`
	}
	if !decode(w, r, &body) {
		return
	}
	challenge, err := h.service.CreatePhoneChallenge(r.Context(), body.IDToken, body.Purpose)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{
		"challenge":                        challenge.Challenge,
		"mobile":                           challenge.Phone,
		"developmentRoleAssignmentAllowed": challenge.DevelopmentRoleAssignmentAllowed,
	})
}

func (h *Handler) register(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) || !h.allow(w, r, 6) {
		return
	}
	var body struct {
		Challenge       string   `json:"challenge"`
		Name            string   `json:"name"`
		Password        string   `json:"password"`
		ConfirmPassword string   `json:"confirmPassword"`
		Roles           []string `json:"roles"`
	}
	if !decode(w, r, &body) {
		return
	}
	session, profile, err := h.service.Register(r.Context(), body.Challenge, body.Name, body.Password, body.ConfirmPassword, body.Roles)
	if err != nil {
		h.writeError(w, err)
		return
	}
	h.setSession(w, session)
	httpx.JSON(w, http.StatusCreated, map[string]any{"user": profile, "redirect": "/dashboard"})
}

func (h *Handler) login(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) || !h.allow(w, r, 8) {
		return
	}
	var body struct {
		Mobile   string `json:"mobile"`
		Password string `json:"password"`
	}
	if !decode(w, r, &body) {
		return
	}
	session, profile, err := h.service.Login(r.Context(), body.Mobile, body.Password)
	if err != nil {
		h.writeError(w, err)
		return
	}
	if h.superAdmin != nil {
		for _, role := range profile.Roles {
			if domain.IsAssignableAdminRole(role) {
				h.superAdmin.RecordSecurityEvent(r.Context(), profile.ID, "staff.login", "user:"+profile.ID, map[string]any{
					"portal": "staff",
					"roles":  profile.Roles,
				})
				break
			}
		}
	}
	h.setSession(w, session)
	httpx.JSON(w, http.StatusOK, map[string]any{"user": profile, "redirect": profile.PostLoginRedirect()})
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	token, ok := h.sessionToken(r)
	if ok && h.superAdmin != nil {
		if profile, profileErr := h.service.CurrentProfile(r.Context(), token); profileErr == nil &&
			profile.HasRole(domain.RoleSuperAdmin) {
			h.superAdmin.RecordSecurityEvent(r.Context(), profile.ID, "super_admin.logout", "user:"+profile.ID, map[string]any{
				"portal": "super_admin",
			})
		}
	}
	err := h.service.Logout(r.Context(), token)
	h.clearSession(w)
	if err != nil {
		h.logger.Warn("session revocation failed")
		httpx.Error(w, http.StatusBadGateway, "Session revocation could not be confirmed.")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) refresh(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) || !h.allow(w, r, 20) {
		return
	}
	token, ok := h.sessionToken(r)
	if !ok {
		h.clearSession(w)
		httpx.Error(w, http.StatusUnauthorized, "Your session expired. Please log in again.")
		return
	}
	session, err := h.service.Refresh(r.Context(), token)
	if err != nil {
		if errors.Is(err, ports.ErrInvalidSession) {
			h.clearSession(w)
			httpx.Error(w, http.StatusUnauthorized, "Your session expired. Please log in again.")
			return
		}
		h.writeError(w, err)
		return
	}
	h.setSession(w, session)
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) recoverComplete(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) || !h.allow(w, r, 6) {
		return
	}
	var body struct {
		Challenge       string `json:"challenge"`
		Password        string `json:"password"`
		ConfirmPassword string `json:"confirmPassword"`
	}
	if !decode(w, r, &body) {
		return
	}
	if err := h.service.CompletePasswordRecovery(r.Context(), body.Challenge, body.Password, body.ConfirmPassword); err != nil {
		h.writeError(w, err)
		return
	}
	h.clearSession(w)
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	profile, err := h.currentProfile(r)
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"user": profile})
}

func (h *Handler) Authenticate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		profile, err := h.currentProfile(r)
		if err != nil {
			h.writeError(w, err)
			return
		}
		if !profile.CanAccessBusiness() {
			httpx.Error(w, http.StatusForbidden, "This account is not available.")
			return
		}
		ctx := context.WithValue(r.Context(), principalContextKey{}, Principal{
			UserID: profile.ID, Roles: profile.Roles, Permissions: profile.Permissions, Status: profile.Status,
		})
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func (h *Handler) RequirePage(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, err := h.currentProfile(r); err != nil {
			if errors.Is(err, ErrUnauthenticated) || errors.Is(err, ports.ErrInvalidSession) ||
				errors.Is(err, domain.ErrAccountUnavailable) {
				http.Redirect(w, r, "/login", http.StatusSeeOther)
			} else {
				h.writeError(w, err)
			}
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (h *Handler) currentProfile(r *http.Request) (domain.Profile, error) {
	token, ok := h.sessionToken(r)
	if !ok {
		return domain.Profile{}, ErrUnauthenticated
	}
	profile, err := h.service.CurrentProfile(r.Context(), token)
	if err != nil {
		return domain.Profile{}, err
	}
	return profile, nil
}

type Principal struct {
	UserID      string
	Roles       []string
	Permissions []string
	Status      string
}

type principalContextKey struct{}

func CurrentPrincipal(ctx context.Context) (Principal, bool) {
	principal, ok := ctx.Value(principalContextKey{}).(Principal)
	return principal, ok
}

func RequireRole(role string, next http.Handler) http.Handler {
	return RequireAnyRole([]string{role}, next)
}

func RequireAnyRole(roles []string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		principal, ok := CurrentPrincipal(r.Context())
		if !ok {
			httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
			return
		}
		for _, assigned := range principal.Roles {
			for _, allowed := range roles {
				if assigned == allowed {
					next.ServeHTTP(w, r)
					return
				}
			}
		}
		httpx.Error(w, http.StatusForbidden, "This operation is not permitted.")
	})
}

func RequirePermission(permission string, next http.Handler) http.Handler {
	return RequireAnyPermission([]string{permission}, next)
}

func RequireAnyPermission(permissions []string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		principal, ok := CurrentPrincipal(r.Context())
		if !ok {
			httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
			return
		}
		for _, assigned := range principal.Permissions {
			for _, allowed := range permissions {
				if assigned == allowed {
					next.ServeHTTP(w, r)
					return
				}
			}
		}
		httpx.Error(w, http.StatusForbidden, "This operation is not permitted.")
	})
}

type OwnershipCheck func(context.Context, string, *http.Request) (bool, error)

func RequireOwnership(check OwnershipCheck, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		principal, ok := CurrentPrincipal(r.Context())
		if !ok {
			httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
			return
		}
		owned, err := check(r.Context(), principal.UserID, r)
		if err != nil {
			httpx.Error(w, http.StatusInternalServerError, "The request could not be completed.")
			return
		}
		if !owned {
			httpx.Error(w, http.StatusForbidden, "This operation is not permitted.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (h *Handler) sessionToken(r *http.Request) (string, bool) {
	if header := r.Header.Get("Authorization"); strings.HasPrefix(header, "Bearer ") {
		token := strings.TrimPrefix(header, "Bearer ")
		return token, token != ""
	}
	cookie, err := r.Cookie(h.sessionCookieName())
	if err != nil || cookie.Value == "" {
		return "", false
	}
	return cookie.Value, true
}

func (h *Handler) setSession(w http.ResponseWriter, session application.Session) {
	secure := h.config.Environment == "production"
	maxAge := int(time.Until(session.ExpiresAt).Seconds())
	if maxAge < 1 {
		maxAge = 1
	}
	http.SetCookie(w, &http.Cookie{
		Name: h.sessionCookieName(), Value: session.Token, Path: "/", MaxAge: maxAge,
		HttpOnly: true, Secure: secure, SameSite: http.SameSiteStrictMode,
	})
}

func (h *Handler) clearSession(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name: h.sessionCookieName(), Value: "", Path: "/", MaxAge: -1,
		HttpOnly: true, Secure: h.config.Environment == "production", SameSite: http.SameSiteStrictMode,
	})
}

func (h *Handler) sessionCookieName() string {
	if h.config.Environment == "production" {
		return "__Host-agri_session"
	}
	return "agri_session"
}

func (h *Handler) RequireSameOrigin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !h.sameOrigin(w, r) {
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (h *Handler) sameOrigin(w http.ResponseWriter, r *http.Request) bool {
	if r.Header.Get("Origin") == "" || r.Header.Get("Origin") != h.config.AppOrigin {
		httpx.Error(w, http.StatusForbidden, "Request origin is not permitted.")
		return false
	}
	return true
}

func (h *Handler) allow(w http.ResponseWriter, r *http.Request, max int) bool {
	key := clientIP(r.RemoteAddr) + "|" + r.URL.Path
	if h.limiter.allow(key, max, 15*time.Minute) {
		return true
	}
	httpx.Error(w, http.StatusTooManyRequests, "Too many attempts. Please wait before trying again.")
	return false
}

func clientIP(remoteAddr string) string {
	host, _, err := net.SplitHostPort(remoteAddr)
	if err == nil {
		return host
	}
	return remoteAddr
}

func (h *Handler) writeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrUnauthenticated), errors.Is(err, ports.ErrInvalidSession):
		httpx.Error(w, http.StatusUnauthorized, "Please log in to continue.")
	case errors.Is(err, domain.ErrInvalidPhone), errors.Is(err, application.ErrInvalidName),
		errors.Is(err, application.ErrInvalidPassword), errors.Is(err, application.ErrPasswordMismatch),
		errors.Is(err, domain.ErrInvalidNIC), errors.Is(err, domain.ErrInvalidDOB):
		httpx.Error(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, domain.ErrNICConflict):
		httpx.Error(w, http.StatusConflict, "This NIC number is already associated with another account.")
	case errors.Is(err, domain.ErrInvalidRole):
		httpx.Error(w, http.StatusBadRequest, "One or more selected roles are not available for this registration.")
	case errors.Is(err, ports.ErrRegistrationConflict):
		httpx.Error(w, http.StatusConflict, "An account with this phone number or identity already exists.")
	case errors.Is(err, domain.ErrAccountUnavailable):
		httpx.Error(w, http.StatusForbidden, "This account is pending, suspended, deactivated, or incomplete.")
	case errors.Is(err, ports.ErrInvalidChallenge), errors.Is(err, ports.ErrInvalidFirebaseIDToken):
		httpx.Error(w, http.StatusUnauthorized, "Phone verification is invalid or expired. Verify your number again.")
	case errors.Is(err, application.ErrInvalidCredentials):
		httpx.Error(w, http.StatusUnauthorized, "Mobile number or password is incorrect.")
	case errors.Is(err, ports.ErrProviderUnavailable):
		httpx.Error(w, http.StatusBadGateway, "Authentication provider is unavailable.")
	case errors.Is(err, domain.ErrProfileSchemaNotReady):
		httpx.Error(w, http.StatusServiceUnavailable, "Profile updates require database migration 020 to be applied.")
	case errors.Is(err, ports.ErrAuthVersionChanged):
		httpx.Error(w, http.StatusUnauthorized, "Mobile number or password is incorrect.")
	default:
		h.logger.Error("identity operation failed", "error", err)
		httpx.Error(w, http.StatusInternalServerError, "The request could not be completed.")
	}
}

func decode(w http.ResponseWriter, r *http.Request, destination any) bool {
	if err := httpx.Decode(w, r, destination); err != nil {
		httpx.Error(w, http.StatusBadRequest, "Request body is invalid.")
		return false
	}
	return true
}

type limiter struct {
	mu      sync.Mutex
	entries map[string]limitEntry
}

type limitEntry struct {
	count int
	until time.Time
}

func newLimiter() *limiter { return &limiter{entries: make(map[string]limitEntry)} }

func (l *limiter) allow(key string, max int, window time.Duration) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	if len(l.entries) > 10000 {
		for k, entry := range l.entries {
			if now.After(entry.until) {
				delete(l.entries, k)
			}
		}
	}
	entry := l.entries[key]
	if now.After(entry.until) {
		entry = limitEntry{until: now.Add(window)}
	}
	entry.count++
	l.entries[key] = entry
	return entry.count <= max
}
