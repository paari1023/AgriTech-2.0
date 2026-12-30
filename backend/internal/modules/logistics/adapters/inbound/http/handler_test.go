package logisticshttp_test

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/config"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	identityapp "github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	identityports "github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	identitydomain "github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	logisticshttp "github.com/paari1023/AgriTech/backend/internal/modules/logistics/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
)

const (
	testOrigin       = "http://localhost:3000"
	testDriverUserID = "11111111-1111-1111-1111-111111111111"
)

var (
	testDriverToken = base64.RawURLEncoding.EncodeToString([]byte("0123456789abcdef0123456789abcdef"))
	testFarmerToken = base64.RawURLEncoding.EncodeToString([]byte("fedcba9876543210fedcba9876543210"))
)

type stubIdentityRepo struct {
	sessions map[string]string
}

func (s *stubIdentityRepo) IsPhoneRegistered(context.Context, string) (bool, error) {
	return false, nil
}
func (s *stubIdentityRepo) CreateFirebaseChallenge(context.Context, string, string, string, []byte, bool) error {
	return nil
}
func (s *stubIdentityRepo) RegisterWithChallenge(context.Context, []byte, string, string, []identitydomain.Role, []byte) (identityports.RegistrationSession, error) {
	return identityports.RegistrationSession{}, nil
}
func (s *stubIdentityRepo) FindPasswordCredential(context.Context, string) (identityports.PasswordCredential, error) {
	return identityports.PasswordCredential{}, identityports.ErrInvalidCredentials
}
func (s *stubIdentityRepo) CreateSession(context.Context, string, int64, []byte) (time.Time, error) {
	return time.Now().Add(time.Hour), nil
}
func (s *stubIdentityRepo) LookupSession(_ context.Context, hash []byte) (string, time.Time, error) {
	if userID, ok := s.sessions[string(hash)]; ok {
		return userID, time.Now().Add(time.Hour), nil
	}
	return "", time.Time{}, identityports.ErrInvalidSession
}
func (s *stubIdentityRepo) RotateSession(context.Context, []byte, []byte) (time.Time, error) {
	return time.Now().Add(time.Hour), nil
}
func (s *stubIdentityRepo) RevokeSession(context.Context, []byte) error { return nil }
func (s *stubIdentityRepo) CompletePasswordRecovery(context.Context, []byte, string) (bool, error) {
	return false, nil
}

type stubProfileRepo struct {
	profiles map[string]identitydomain.Profile
}

func (s *stubProfileRepo) GetProfile(_ context.Context, id string) (identitydomain.Profile, error) {
	if p, ok := s.profiles[id]; ok {
		return p, nil
	}
	return identitydomain.Profile{}, identityports.ErrInvalidSession
}

type stubVerifier struct{}

func (stubVerifier) VerifyIDToken(context.Context, string) (identityports.FirebasePhoneIdentity, error) {
	return identityports.FirebasePhoneIdentity{}, nil
}

type stubDriverRepo struct {
	lastDriverID      string
	acceptedID        string
	declinedID        string
	declineReason     string
	statusUpdateID    string
	statusUpdateValue string
	sharingEnabled    bool
	isAvailable       bool
	lastPing          domain.TrackingPingInput
	lastIssue         domain.GPSIssueInput
	lastProfileUpdate domain.ProfileUpdateInput
	lastQuery         string
	lastStatusFilter  string
	acceptErr         error
	overviewErr       error
}

func (r *stubDriverRepo) GetOverview(_ context.Context, driverID string) (domain.DriverWorkspaceOverview, error) {
	r.lastDriverID = driverID
	if r.overviewErr != nil {
		return domain.DriverWorkspaceOverview{}, r.overviewErr
	}
	return domain.DriverWorkspaceOverview{
		Driver: domain.DriverProfile{
			UserID:             driverID,
			Name:               "Sunil Bandara",
			Mobile:             "+94771234567",
			VerificationStatus: "verified",
			IsAvailable:        r.isAvailable,
		},
		RouteCount:           1,
		AvailableOffersCount: 2,
		TodayEarnings:        12400,
		PendingEarnings:      4200,
		Currency:             "LKR",
		UnreadNotifications:  1,
		RecentDeliveries:     []domain.EarningsEntry{},
	}, nil
}

func (r *stubDriverRepo) ListRoutes(_ context.Context, driverID string) ([]domain.BatchRoute, error) {
	r.lastDriverID = driverID
	return []domain.BatchRoute{
		{
			ID:        "route-1",
			BatchCode: "BATCH RT-018",
			Title:     "Colombo to Dambulla",
			Status:    "in_transit",
			Stops:     []domain.RouteStop{},
		},
	}, nil
}

func (r *stubDriverRepo) ListJobs(_ context.Context, driverID string) (domain.JobsOverview, error) {
	r.lastDriverID = driverID
	return domain.JobsOverview{
		Available: []domain.DeliveryJob{{ID: "del-1", ShipmentCode: "#SHP-2055", OfferedFee: 6800, Currency: "LKR", Status: "requested"}},
		Active:    []domain.DeliveryJob{},
		Completed: []domain.DeliveryJob{},
		Counts:    domain.JobCounts{Available: 1},
	}, nil
}

func (r *stubDriverRepo) AcceptOffer(_ context.Context, driverID, deliveryID string) error {
	r.lastDriverID = driverID
	r.acceptedID = deliveryID
	return r.acceptErr
}

func (r *stubDriverRepo) DeclineOffer(_ context.Context, driverID, deliveryID, reason string) error {
	r.lastDriverID = driverID
	r.declinedID = deliveryID
	r.declineReason = reason
	return nil
}

func (r *stubDriverRepo) UpdateDeliveryStatus(_ context.Context, driverID, deliveryID string, input domain.UpdateStatusInput) (string, error) {
	r.lastDriverID = driverID
	r.statusUpdateID = deliveryID
	r.statusUpdateValue = input.Status
	return input.Status, nil
}

func (r *stubDriverRepo) GetTracking(_ context.Context, driverID string) (domain.TrackingTelemetry, error) {
	r.lastDriverID = driverID
	return domain.TrackingTelemetry{
		SharingEnabled:       r.sharingEnabled,
		OnDuty:               r.isAvailable,
		StatusLabel:          "Tracking Active · On Duty",
		AuthorizedRecipients: []string{"AgriTech Logistics Dispatch"},
	}, nil
}

func (r *stubDriverRepo) SetLocationSharing(_ context.Context, driverID string, enabled bool) (bool, error) {
	r.lastDriverID = driverID
	r.sharingEnabled = enabled
	return enabled, nil
}

func (r *stubDriverRepo) SetAvailability(_ context.Context, driverID string, available bool) (bool, error) {
	r.lastDriverID = driverID
	r.isAvailable = available
	return available, nil
}

func (r *stubDriverRepo) RecordTrackingPing(_ context.Context, driverID string, input domain.TrackingPingInput) (domain.TrackingTelemetry, error) {
	r.lastDriverID = driverID
	r.lastPing = input
	return domain.TrackingTelemetry{
		SharingEnabled:       true,
		CurrentPosition:      &domain.GeoPoint{Lat: input.Lat, Lng: input.Lng},
		AuthorizedRecipients: []string{"AgriTech Logistics Dispatch"},
	}, nil
}

func (r *stubDriverRepo) ReportGPSIssue(_ context.Context, driverID string, input domain.GPSIssueInput) (string, error) {
	r.lastDriverID = driverID
	r.lastIssue = input
	return "issue-1", nil
}

func (r *stubDriverRepo) GetEarnings(_ context.Context, driverID, query, statusFilter string) (domain.EarningsOverview, error) {
	r.lastDriverID = driverID
	r.lastQuery = query
	r.lastStatusFilter = statusFilter
	return domain.EarningsOverview{
		Currency:           "LKR",
		TotalEarnings:      78600,
		CompletedJobsCount: 14,
		Entries:            []domain.EarningsEntry{},
	}, nil
}

func (r *stubDriverRepo) GetProfile(_ context.Context, driverID string) (domain.DriverProfile, error) {
	r.lastDriverID = driverID
	return domain.DriverProfile{
		UserID:             driverID,
		Name:               "Sunil Bandara",
		Mobile:             "+94771234567",
		VerificationStatus: "verified",
		Documents:          []domain.Document{},
	}, nil
}

func (r *stubDriverRepo) UpdateProfile(_ context.Context, driverID string, input domain.ProfileUpdateInput) (domain.DriverProfile, error) {
	r.lastDriverID = driverID
	r.lastProfileUpdate = input
	return domain.DriverProfile{
		UserID:             driverID,
		Name:               input.Name,
		Email:              input.Email,
		LicenceNo:          input.LicenceNo,
		IssuingAuthority:   input.IssuingAuthority,
		VehicleClass:       input.VehicleClass,
		LicenceExpiry:      input.LicenceExpiry,
		VerificationStatus: "verified",
		Documents:          []domain.Document{},
	}, nil
}

func (r *stubDriverRepo) ListNotifications(_ context.Context, driverID string) ([]domain.Notification, error) {
	r.lastDriverID = driverID
	return []domain.Notification{{ID: "n1", Message: "New offer available"}}, nil
}

func (r *stubDriverRepo) MarkNotificationRead(_ context.Context, driverID, _ string) error {
	r.lastDriverID = driverID
	return nil
}

func newDriverTestMux(t *testing.T, driverRepo *stubDriverRepo) *http.ServeMux {
	t.Helper()
	driverHash := sha256.Sum256([]byte(testDriverToken))
	farmerHash := sha256.Sum256([]byte(testFarmerToken))
	idRepo := &stubIdentityRepo{
		sessions: map[string]string{
			string(driverHash[:]): testDriverUserID,
			string(farmerHash[:]): "22222222-2222-2222-2222-222222222222",
		},
	}
	profRepo := &stubProfileRepo{
		profiles: map[string]identitydomain.Profile{
			testDriverUserID: {
				ID:          testDriverUserID,
				DisplayName: "Sunil Bandara",
				Phone:       "+94771234567",
				Status:      "active",
				Roles:       []string{"driver"},
			},
			"22222222-2222-2222-2222-222222222222": {
				ID:          "22222222-2222-2222-2222-222222222222",
				DisplayName: "Farmer User",
				Phone:       "+94770000001",
				Status:      "active",
				Roles:       []string{"farmer"},
			},
		},
	}
	cfg := config.Config{AppOrigin: testOrigin, Environment: "development"}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	idService := identityapp.New(stubVerifier{}, idRepo, profRepo, identityapp.DevelopmentRoleAuthorization{})
	idHandler := identityhttp.NewHandler(idService, cfg, logger)

	driverService := application.NewDriverService(driverRepo)
	driverHandler := logisticshttp.NewHandler(driverService, idHandler, testOrigin)

	mux := http.NewServeMux()
	driverHandler.Register(mux)
	return mux
}

func TestDriverRoutesEnforceAuthenticationAndDriverRole(t *testing.T) {
	repo := &stubDriverRepo{}
	mux := newDriverTestMux(t, repo)

	// Unauthenticated -> 401
	req := httptest.NewRequest(http.MethodGet, "/api/logistics/driver/overview", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for anonymous request, got %d", rec.Code)
	}

	// Non-driver authenticated user -> 403
	req = httptest.NewRequest(http.MethodGet, "/api/logistics/driver/overview", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testFarmerToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for farmer role, got %d", rec.Code)
	}

	// Authenticated driver -> 200 and principal taken from session
	req = httptest.NewRequest(http.MethodGet, "/api/logistics/driver/overview", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for driver overview, got %d: %s", rec.Code, rec.Body.String())
	}
	if repo.lastDriverID != testDriverUserID {
		t.Fatalf("expected driver ID %q, got %q", testDriverUserID, repo.lastDriverID)
	}
}

func TestDriverMutationsEnforceSameOriginAndValidation(t *testing.T) {
	repo := &stubDriverRepo{}
	mux := newDriverTestMux(t, repo)

	// Missing Origin header on POST -> 403
	req := httptest.NewRequest(http.MethodPost, "/api/logistics/driver/jobs/del-1/accept", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 without Origin header, got %d", rec.Code)
	}

	// Valid accept offer -> 200
	req = httptest.NewRequest(http.MethodPost, "/api/logistics/driver/jobs/del-1/accept", nil)
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || repo.acceptedID != "del-1" {
		t.Fatalf("expected 200 and acceptedID=del-1, got %d (%q)", rec.Code, repo.acceptedID)
	}

	// Offer conflict -> 409
	repo.acceptErr = domain.ErrOfferUnavailable
	req = httptest.NewRequest(http.MethodPost, "/api/logistics/driver/jobs/del-1/accept", nil)
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 for unavailable offer, got %d", rec.Code)
	}
	repo.acceptErr = nil

	// Invalid status transition payload -> 400
	req = httptest.NewRequest(http.MethodPatch, "/api/logistics/driver/jobs/del-1/status", strings.NewReader(`{"status":"cancelled"}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid status, got %d", rec.Code)
	}

	// Invalid receivedQty <= 0 -> 400
	req = httptest.NewRequest(http.MethodPatch, "/api/logistics/driver/jobs/del-1/status", strings.NewReader(`{"status":"completed","receivedQty":0}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for non-positive receivedQty, got %d", rec.Code)
	}

	// Valid status update -> 200
	req = httptest.NewRequest(http.MethodPatch, "/api/logistics/driver/jobs/del-1/status", strings.NewReader(`{"status":"in_transit","note":"Departed Matale"}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || repo.statusUpdateValue != "in_transit" {
		t.Fatalf("expected 200 and in_transit, got %d (%q)", rec.Code, repo.statusUpdateValue)
	}

	// Valid completed handover with positive receivedQty -> 200
	req = httptest.NewRequest(http.MethodPatch, "/api/logistics/driver/jobs/del-1/status", strings.NewReader(`{"status":"completed","receivedQty":495.5,"note":"Handed over"}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || repo.statusUpdateValue != "completed" {
		t.Fatalf("expected 200 and completed, got %d (%q)", rec.Code, repo.statusUpdateValue)
	}

	// Invalid GPS coordinates -> 400
	req = httptest.NewRequest(http.MethodPost, "/api/logistics/driver/tracking/ping", strings.NewReader(`{"lat":120,"lng":80}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid GPS lat, got %d", rec.Code)
	}

	// Valid GPS ping -> 200
	req = httptest.NewRequest(http.MethodPost, "/api/logistics/driver/tracking/ping", strings.NewReader(`{"lat":7.4675,"lng":80.6234,"accuracyMeters":4,"speedKmh":52}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || repo.lastPing.Lat != 7.4675 {
		t.Fatalf("expected 200 for valid GPS ping, got %d: %s", rec.Code, rec.Body.String())
	}

	// Profile update validation & persistence
	req = httptest.NewRequest(http.MethodPut, "/api/logistics/driver/profile", strings.NewReader(`{"name":"Sunil Bandara","email":"sunil.bandara@agritech.lk","licenceNo":"B12345678","issuingAuthority":"Department of Motor Traffic, Sri Lanka","vehicleClass":"Class B, C1","licenceExpiry":"2028-11-24"}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for valid profile update, got %d: %s", rec.Code, rec.Body.String())
	}
	var payload struct {
		Profile domain.DriverProfile `json:"profile"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if payload.Profile.LicenceNo != "B12345678" {
		t.Fatalf("expected licenceNo B12345678, got %q", payload.Profile.LicenceNo)
	}

	// Earnings filter forwarding & invalid status rejection
	req = httptest.NewRequest(http.MethodGet, "/api/logistics/driver/earnings?q=Dambulla&status=paid_out", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || repo.lastQuery != "Dambulla" || repo.lastStatusFilter != "paid_out" {
		t.Fatalf("expected 200 with query=Dambulla and status=paid_out, got %d (%q, %q)", rec.Code, repo.lastQuery, repo.lastStatusFilter)
	}

	// Missing migration maps to 503
	repo.overviewErr = domain.ErrBackendUnavailable
	req = httptest.NewRequest(http.MethodGet, "/api/logistics/driver/overview", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 when migration 008 is not yet applied, got %d", rec.Code)
	}
}

func TestLogisticsHandlersFailClosedOnEmptyOrigin(t *testing.T) {
	driverHash := sha256.Sum256([]byte(testDriverToken))
	ownerHash := sha256.Sum256([]byte(testOwnerToken))
	idRepo := &stubIdentityRepo{sessions: map[string]string{
		string(driverHash[:]): testDriverUserID,
		string(ownerHash[:]):  testOwnerUserID,
	}}
	profRepo := &stubProfileRepo{profiles: map[string]identitydomain.Profile{
		testDriverUserID: {ID: testDriverUserID, DisplayName: "Driver", Phone: "+94771234567", Status: "active", Roles: []string{"driver"}},
		testOwnerUserID:  {ID: testOwnerUserID, DisplayName: "Owner", Phone: "+94779876543", Status: "active", Roles: []string{"vehicle_owner"}},
	}}
	idSvc := identityapp.New(stubVerifier{}, idRepo, profRepo, identityapp.DevelopmentRoleAuthorization{})
	idHandler := identityhttp.NewHandler(idSvc, config.Config{AppOrigin: testOrigin, Environment: "development"}, slog.New(slog.NewTextHandler(io.Discard, nil)))

	mux := http.NewServeMux()
	logisticshttp.NewHandler(application.NewDriverService(&stubDriverRepo{}), idHandler, "").Register(mux)
	logisticshttp.NewVehicleOwnerHandler(application.NewVehicleOwnerService(&stubOwnerRepo{}), idHandler, "").Register(mux)

	driverReq := httptest.NewRequest(http.MethodPut, "/api/logistics/driver/availability", strings.NewReader(`{"available":true}`))
	driverReq.Header.Set("Origin", testOrigin)
	driverReq.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	driverRec := httptest.NewRecorder()
	mux.ServeHTTP(driverRec, driverReq)
	if driverRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for driver mutation with empty appOrigin, got %d", driverRec.Code)
	}

	ownerReq := httptest.NewRequest(http.MethodPut, "/api/logistics/vehicle-owner/act-as-driver", strings.NewReader(`{"enabled":true}`))
	ownerReq.Header.Set("Origin", testOrigin)
	ownerReq.AddCookie(&http.Cookie{Name: "agri_session", Value: testOwnerToken})
	ownerRec := httptest.NewRecorder()
	mux.ServeHTTP(ownerRec, ownerReq)
	if ownerRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for vehicle owner mutation with empty appOrigin, got %d", ownerRec.Code)
	}
}

func TestDriverProfileRoutesRejectNonDriverRoles(t *testing.T) {
	repo := &stubDriverRepo{}
	mux := newDriverTestMux(t, repo)

	cases := []struct {
		name   string
		method string
		path   string
		body   string
	}{
		{name: "get driver profile", method: http.MethodGet, path: "/api/logistics/driver/profile"},
		{name: "update driver profile", method: http.MethodPut, path: "/api/logistics/driver/profile", body: `{"name":"Farmer","licenceNo":"B1234567"}`},
		{name: "update driver availability", method: http.MethodPut, path: "/api/logistics/driver/availability", body: `{"available":true}`},
	}

	for _, tc := range cases {
		var body io.Reader
		if tc.body != "" {
			body = strings.NewReader(tc.body)
		}
		req := httptest.NewRequest(tc.method, tc.path, body)
		req.Header.Set("Origin", testOrigin)
		req.AddCookie(&http.Cookie{Name: "agri_session", Value: testFarmerToken})
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("%s: expected 403 for non-driver role, got %d", tc.name, rec.Code)
		}
	}

	req := httptest.NewRequest(http.MethodGet, "/api/logistics/driver/profile", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for authorized driver profile read, got %d", rec.Code)
	}
}
