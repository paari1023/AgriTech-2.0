package identityhttp

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

type fakeProfileUpdater struct {
	userID string
	input  domain.ProfileUpdateInput
	err    error
}

func (f *fakeProfileUpdater) UpdateProfile(_ context.Context, userID string, input domain.ProfileUpdateInput) (domain.Profile, error) {
	f.userID = userID
	f.input = input
	if f.err != nil {
		return domain.Profile{}, f.err
	}
	return domain.Profile{
		ID:          userID,
		DisplayName: input.DisplayName,
		Email:       input.Email,
		NICNo:       input.NICNo,
		DateOfBirth: input.DateOfBirth,
		AddressLine: input.AddressLine,
		City:        input.City,
		District:    input.District,
		Phone:       "+94771234567",
		Status:      "active",
		Roles:       []string{"buyer"},
	}, nil
}

func TestUpdateProfileHandler(t *testing.T) {
	updater := &fakeProfileUpdater{}
	h := &Handler{profileUpdater: updater}

	body, _ := json.Marshal(map[string]string{
		"name":        "Nadeesha Perera",
		"email":       "nadeesha@agritech.lk",
		"nicNo":       "199512345678",
		"dateOfBirth": "1995-05-14",
		"addressLine": "42 Lake Road",
		"district":    "Kandy",
		"city":        "Peradeniya",
	})
	req := withPrincipal(httptest.NewRequest(http.MethodPut, "/api/v1/identity/profile", bytes.NewReader(body)), "usr-1")
	rec := httptest.NewRecorder()
	h.updateProfile(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body = %s", rec.Code, rec.Body.String())
	}
	if updater.userID != "usr-1" ||
		updater.input.DisplayName != "Nadeesha Perera" ||
		updater.input.Email != "nadeesha@agritech.lk" ||
		updater.input.NICNo != "199512345678" ||
		updater.input.DateOfBirth != "1995-05-14" ||
		updater.input.AddressLine != "42 Lake Road" ||
		updater.input.District != "Kandy" ||
		updater.input.City != "Peradeniya" {
		t.Fatalf("unexpected update call: %+v", updater)
	}

	// Accept legacy NIC format normalized to uppercase
	legacyNICBody, _ := json.Marshal(map[string]string{"name": "Valid Name", "nicNo": "951234567v"})
	req = withPrincipal(httptest.NewRequest(http.MethodPatch, "/api/v1/identity/profile", bytes.NewReader(legacyNICBody)), "usr-1")
	rec = httptest.NewRecorder()
	h.updateProfile(rec, req)
	if rec.Code != http.StatusOK || updater.input.NICNo != "951234567V" {
		t.Fatalf("legacy NIC status = %d, nic = %q; want 200 / 951234567V", rec.Code, updater.input.NICNo)
	}

	// Reject unauthorized role changes
	for _, payload := range []map[string]any{
		{"name": "Valid Name", "roles": []string{"super_admin"}},
		{"name": "Valid Name", "role": "driver"},
	} {
		roleBody, _ := json.Marshal(payload)
		req = withPrincipal(httptest.NewRequest(http.MethodPut, "/api/v1/identity/profile", bytes.NewReader(roleBody)), "usr-1")
		rec = httptest.NewRecorder()
		h.updateProfile(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("role payload %v status = %d, want 403", payload, rec.Code)
		}
	}

	// Reject driver-specific fields on the shared identity profile endpoint
	for _, payload := range []map[string]any{
		{"name": "Valid Name", "licenceNo": "B1234567"},
		{"name": "Valid Name", "vehicleClass": "C1"},
		{"name": "Valid Name", "issuingAuthority": "DMT"},
		{"name": "Valid Name", "licenceExpiry": "2030-01-01"},
		{"name": "Valid Name", "isAvailable": true},
	} {
		driverBody, _ := json.Marshal(payload)
		req = withPrincipal(httptest.NewRequest(http.MethodPut, "/api/v1/identity/profile", bytes.NewReader(driverBody)), "usr-1")
		rec = httptest.NewRecorder()
		h.updateProfile(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("driver field payload %v status = %d, want 403", payload, rec.Code)
		}
	}

	// Reject invalid NIC
	badNICBody, _ := json.Marshal(map[string]string{"name": "Valid Name", "nicNo": "12345"})
	req = withPrincipal(httptest.NewRequest(http.MethodPut, "/api/v1/identity/profile", bytes.NewReader(badNICBody)), "usr-1")
	rec = httptest.NewRecorder()
	h.updateProfile(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("invalid NIC status = %d, want 400", rec.Code)
	}

	// Reject malformed or future date of birth
	for _, dob := range []string{"14-05-1995", "2099-01-01"} {
		badDOBBody, _ := json.Marshal(map[string]string{"name": "Valid Name", "dateOfBirth": dob})
		req = withPrincipal(httptest.NewRequest(http.MethodPut, "/api/v1/identity/profile", bytes.NewReader(badDOBBody)), "usr-1")
		rec = httptest.NewRecorder()
		h.updateProfile(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("invalid DOB %q status = %d, want 400", dob, rec.Code)
		}
	}

	// Reject invalid email
	badBody, _ := json.Marshal(map[string]string{"name": "Valid Name", "email": "not-an-email"})
	req = withPrincipal(httptest.NewRequest(http.MethodPut, "/api/v1/identity/profile", bytes.NewReader(badBody)), "usr-1")
	rec = httptest.NewRecorder()
	h.updateProfile(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("invalid email status = %d, want 400", rec.Code)
	}

	// Reject short name
	shortBody, _ := json.Marshal(map[string]string{"name": "A", "email": ""})
	req = withPrincipal(httptest.NewRequest(http.MethodPut, "/api/v1/identity/profile", bytes.NewReader(shortBody)), "usr-1")
	rec = httptest.NewRecorder()
	h.updateProfile(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("short name status = %d, want 400", rec.Code)
	}

	// Reject oversized address
	longAddr := make([]byte, 241)
	for i := range longAddr {
		longAddr[i] = 'a'
	}
	addrBody, _ := json.Marshal(map[string]string{"name": "Valid Name", "addressLine": string(longAddr)})
	req = withPrincipal(httptest.NewRequest(http.MethodPut, "/api/v1/identity/profile", bytes.NewReader(addrBody)), "usr-1")
	rec = httptest.NewRecorder()
	h.updateProfile(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("long address status = %d, want 400", rec.Code)
	}

	// Map NIC conflict to 409 Conflict
	updater.err = domain.ErrNICConflict
	conflictBody, _ := json.Marshal(map[string]string{"name": "Valid Name", "nicNo": "199512345678"})
	req = withPrincipal(httptest.NewRequest(http.MethodPut, "/api/v1/identity/profile", bytes.NewReader(conflictBody)), "usr-1")
	rec = httptest.NewRecorder()
	h.updateProfile(rec, req)
	if rec.Code != http.StatusConflict {
		t.Fatalf("NIC conflict status = %d, want 409", rec.Code)
	}

	// Map missing migration 020 to 503 Service Unavailable
	updater.err = domain.ErrProfileSchemaNotReady
	req = withPrincipal(httptest.NewRequest(http.MethodPut, "/api/v1/identity/profile", bytes.NewReader(conflictBody)), "usr-1")
	rec = httptest.NewRecorder()
	h.updateProfile(rec, req)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("schema not ready status = %d, want 503", rec.Code)
	}
}
