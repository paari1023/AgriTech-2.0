package identityhttp

import (
	"context"
	"net/http"
	"net/mail"
	"strings"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
)

type ProfileUpdater interface {
	UpdateProfile(ctx context.Context, userID string, input domain.ProfileUpdateInput) (domain.Profile, error)
}

func (h *Handler) SetProfileUpdater(updater ProfileUpdater) {
	h.profileUpdater = updater
}

func (h *Handler) registerProfileRoutes(mux *http.ServeMux) {
	if h.profileUpdater == nil {
		return
	}
	mux.Handle("PUT /api/v1/identity/profile", h.RequireSameOrigin(h.Authenticate(http.HandlerFunc(h.updateProfile))))
	mux.Handle("PATCH /api/v1/identity/profile", h.RequireSameOrigin(h.Authenticate(http.HandlerFunc(h.updateProfile))))
}

func (h *Handler) updateProfile(w http.ResponseWriter, r *http.Request) {
	principal, ok := CurrentPrincipal(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication is required.")
		return
	}
	var body struct {
		Name             string    `json:"name"`
		Email            string    `json:"email"`
		NICNo            string    `json:"nicNo"`
		DateOfBirth      string    `json:"dateOfBirth"`
		AddressLine      string    `json:"addressLine"`
		City             string    `json:"city"`
		District         string    `json:"district"`
		Roles            *[]string `json:"roles,omitempty"`
		Role             *string   `json:"role,omitempty"`
		LicenceNo        *string   `json:"licenceNo,omitempty"`
		VehicleClass     *string   `json:"vehicleClass,omitempty"`
		IssuingAuthority *string   `json:"issuingAuthority,omitempty"`
		LicenceExpiry    *string   `json:"licenceExpiry,omitempty"`
		IsAvailable      *bool     `json:"isAvailable,omitempty"`
	}
	if !decode(w, r, &body) {
		return
	}
	if body.Roles != nil || body.Role != nil {
		httpx.Error(w, http.StatusForbidden, "Role changes are not permitted from profile updates.")
		return
	}
	if body.LicenceNo != nil || body.VehicleClass != nil || body.IssuingAuthority != nil || body.LicenceExpiry != nil || body.IsAvailable != nil {
		httpx.Error(w, http.StatusForbidden, "Driver information can only be updated through authorized driver endpoints.")
		return
	}
	name := strings.TrimSpace(body.Name)
	email := strings.TrimSpace(body.Email)
	addressLine := strings.TrimSpace(body.AddressLine)
	city := strings.TrimSpace(body.City)
	district := strings.TrimSpace(body.District)
	if len([]rune(name)) < 2 || len([]rune(name)) > 100 {
		httpx.Error(w, http.StatusBadRequest, "Name must contain 2 to 100 characters.")
		return
	}
	if email != "" {
		if len(email) > 180 {
			httpx.Error(w, http.StatusBadRequest, "Email address is too long.")
			return
		}
		if _, err := mail.ParseAddress(email); err != nil {
			httpx.Error(w, http.StatusBadRequest, "Enter a valid email address.")
			return
		}
	}
	nicNo, err := domain.NormalizeAndValidateNIC(body.NICNo)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	dateOfBirth, err := domain.NormalizeAndValidateDOB(body.DateOfBirth)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	if len([]rune(addressLine)) > 240 {
		httpx.Error(w, http.StatusBadRequest, "Address must be 240 characters or fewer.")
		return
	}
	if len([]rune(city)) > 100 {
		httpx.Error(w, http.StatusBadRequest, "City or nearest town must be 100 characters or fewer.")
		return
	}
	if len([]rune(district)) > 100 {
		httpx.Error(w, http.StatusBadRequest, "District must be 100 characters or fewer.")
		return
	}
	profile, err := h.profileUpdater.UpdateProfile(r.Context(), principal.UserID, domain.ProfileUpdateInput{
		DisplayName: name,
		Email:       email,
		NICNo:       nicNo,
		DateOfBirth: dateOfBirth,
		AddressLine: addressLine,
		City:        city,
		District:    district,
	})
	if err != nil {
		h.writeError(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"user": profile})
}
