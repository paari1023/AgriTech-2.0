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
	identitydomain "github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	logisticshttp "github.com/paari1023/AgriTech/backend/internal/modules/logistics/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/domain"
)

const testOwnerUserID = "33333333-3333-3333-3333-333333333333"

var testOwnerToken = base64.RawURLEncoding.EncodeToString([]byte("owner-token-1234567890abcdef1234"))

type stubOwnerRepo struct {
	lastOwnerID     string
	createdVehicle  domain.VehicleUpsertInput
	approvedRental  string
	declinedRental  string
	completedRental string
	alsoDriver      bool
	lastTxQuery     string
	lastTxStatus    string
	lastTxRange     string
	approveErr      error
	overviewErr     error
}

func (r *stubOwnerRepo) GetOverview(_ context.Context, ownerID string) (domain.VehicleOwnerOverview, error) {
	r.lastOwnerID = ownerID
	if r.overviewErr != nil {
		return domain.VehicleOwnerOverview{}, r.overviewErr
	}
	return domain.VehicleOwnerOverview{
		Owner: domain.OwnerProfile{
			UserID:             ownerID,
			Name:               "Kasun Perera",
			Mobile:             "+94779876543",
			VerificationStatus: "verified",
			AlsoActAsDriver:    r.alsoDriver,
		},
		TotalVehicles:        3,
		AvailableVehicles:    2,
		RentedOutVehicles:    1,
		PendingRequestsCount: 1,
		RecordedRentalIncome: 34500,
		HeldAmount:           15000,
		Currency:             "LKR",
		RecentRentals:        []domain.VehicleRental{},
	}, nil
}

func (r *stubOwnerRepo) ListVehicles(_ context.Context, ownerID string) ([]domain.FleetVehicle, error) {
	r.lastOwnerID = ownerID
	return []domain.FleetVehicle{
		{
			ID:                 "veh-1",
			VehicleNo:          "WP LF-4821",
			VehicleName:        "Mitsubishi Canter",
			VehicleType:        "Covered Lorry",
			CapacityKg:         1500,
			DailyRate:          6500,
			Currency:           "LKR",
			Availability:       true,
			VerificationStatus: "verified",
			RentalState:        "available",
		},
	}, nil
}

func (r *stubOwnerRepo) CreateVehicle(_ context.Context, ownerID string, input domain.VehicleUpsertInput) (domain.FleetVehicle, error) {
	r.lastOwnerID = ownerID
	r.createdVehicle = input
	return domain.FleetVehicle{
		ID:                 "veh-new",
		VehicleNo:          input.VehicleNo,
		VehicleName:        input.VehicleName,
		VehicleType:        input.VehicleType,
		CapacityKg:         input.CapacityKg,
		DailyRate:          input.DailyRate,
		Currency:           "LKR",
		VerificationStatus: "pending",
		RentalState:        "docs_pending",
	}, nil
}

func (r *stubOwnerRepo) UpdateVehicle(_ context.Context, ownerID, vehicleID string, input domain.VehicleUpsertInput) (domain.FleetVehicle, error) {
	r.lastOwnerID = ownerID
	return domain.FleetVehicle{ID: vehicleID, VehicleNo: input.VehicleNo, VehicleName: input.VehicleName, DailyRate: input.DailyRate}, nil
}

func (r *stubOwnerRepo) SetVehicleAvailability(_ context.Context, ownerID, vehicleID string, available bool) (domain.FleetVehicle, error) {
	r.lastOwnerID = ownerID
	return domain.FleetVehicle{ID: vehicleID, Availability: available}, nil
}

func (r *stubOwnerRepo) ListRentals(_ context.Context, ownerID string) (domain.RentalsOverview, error) {
	r.lastOwnerID = ownerID
	return domain.RentalsOverview{
		All:       []domain.VehicleRental{{ID: "rnt-1", RentalCode: "RNT-308", Status: "pending", TotalAmount: 13000, StartAt: time.Now(), EndAt: time.Now().Add(48 * time.Hour)}},
		Pending:   []domain.VehicleRental{{ID: "rnt-1", RentalCode: "RNT-308", Status: "pending", TotalAmount: 13000, StartAt: time.Now(), EndAt: time.Now().Add(48 * time.Hour)}},
		Active:    []domain.VehicleRental{},
		Completed: []domain.VehicleRental{},
		Counts:    domain.RentalCounts{All: 1, Pending: 1},
	}, nil
}

func (r *stubOwnerRepo) ApproveRental(_ context.Context, ownerID, rentalID string) error {
	r.lastOwnerID = ownerID
	r.approvedRental = rentalID
	return r.approveErr
}

func (r *stubOwnerRepo) DeclineRental(_ context.Context, ownerID, rentalID, _ string) error {
	r.lastOwnerID = ownerID
	r.declinedRental = rentalID
	return nil
}

func (r *stubOwnerRepo) CompleteRentalReturn(_ context.Context, ownerID, rentalID string, _ domain.CompleteReturnInput) error {
	r.lastOwnerID = ownerID
	r.completedRental = rentalID
	return nil
}

func (r *stubOwnerRepo) ListTransactions(_ context.Context, ownerID, query, statusFilter, dateRange string) (domain.OwnerTransactionsOverview, error) {
	r.lastOwnerID = ownerID
	r.lastTxQuery = query
	r.lastTxStatus = statusFilter
	r.lastTxRange = dateRange
	return domain.OwnerTransactionsOverview{
		Currency:       "LKR",
		RecordedIncome: 29900,
		HeldAmount:     15000,
		Entries:        []domain.VehicleRental{},
		PendingOffers:  []domain.VehicleRental{},
	}, nil
}

func (r *stubOwnerRepo) GetProfile(_ context.Context, ownerID string) (domain.OwnerProfile, error) {
	r.lastOwnerID = ownerID
	return domain.OwnerProfile{UserID: ownerID, Name: "Kasun Perera", VerificationStatus: "verified", Documents: []domain.Document{}}, nil
}

func (r *stubOwnerRepo) UpdateProfile(_ context.Context, ownerID string, input domain.OwnerProfileUpdateInput) (domain.OwnerProfile, error) {
	r.lastOwnerID = ownerID
	return domain.OwnerProfile{UserID: ownerID, Name: input.Name, Email: input.Email, VerificationStatus: "verified", Documents: []domain.Document{}}, nil
}

func (r *stubOwnerRepo) SetActAsDriver(_ context.Context, ownerID string, enabled bool) (bool, error) {
	r.lastOwnerID = ownerID
	r.alsoDriver = enabled
	return enabled, nil
}

func (r *stubOwnerRepo) ListNotifications(_ context.Context, ownerID string) ([]domain.Notification, error) {
	r.lastOwnerID = ownerID
	return []domain.Notification{}, nil
}

func (r *stubOwnerRepo) MarkNotificationRead(_ context.Context, ownerID, _ string) error {
	r.lastOwnerID = ownerID
	return nil
}

func newOwnerTestMux(t *testing.T, ownerRepo *stubOwnerRepo) *http.ServeMux {
	t.Helper()
	ownerHash := sha256.Sum256([]byte(testOwnerToken))
	driverHash := sha256.Sum256([]byte(testDriverToken))
	idRepo := &stubIdentityRepo{
		sessions: map[string]string{
			string(ownerHash[:]):  testOwnerUserID,
			string(driverHash[:]): testDriverUserID,
		},
	}
	profRepo := &stubProfileRepo{
		profiles: map[string]identitydomain.Profile{
			testOwnerUserID: {
				ID:          testOwnerUserID,
				DisplayName: "Kasun Perera",
				Phone:       "+94779876543",
				Status:      "active",
				Roles:       []string{"vehicle_owner"},
			},
			testDriverUserID: {
				ID:          testDriverUserID,
				DisplayName: "Sunil Bandara",
				Phone:       "+94771234567",
				Status:      "active",
				Roles:       []string{"driver"},
			},
		},
	}
	cfg := config.Config{AppOrigin: testOrigin, Environment: "development"}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	idService := identityapp.New(stubVerifier{}, idRepo, profRepo, identityapp.DevelopmentRoleAuthorization{})
	idHandler := identityhttp.NewHandler(idService, cfg, logger)

	ownerService := application.NewVehicleOwnerService(ownerRepo)
	ownerHandler := logisticshttp.NewVehicleOwnerHandler(ownerService, idHandler, testOrigin)

	mux := http.NewServeMux()
	ownerHandler.Register(mux)
	return mux
}

func TestVehicleOwnerRoutesEnforceAuthRoleAndOrigin(t *testing.T) {
	repo := &stubOwnerRepo{}
	mux := newOwnerTestMux(t, repo)

	// Unauthenticated -> 401
	req := httptest.NewRequest(http.MethodGet, "/api/logistics/vehicle-owner/overview", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for anonymous request, got %d", rec.Code)
	}

	// Driver role cannot access vehicle_owner routes -> 403
	req = httptest.NewRequest(http.MethodGet, "/api/logistics/vehicle-owner/overview", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testDriverToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for driver accessing vehicle_owner route, got %d", rec.Code)
	}

	// Valid vehicle_owner overview -> 200
	req = httptest.NewRequest(http.MethodGet, "/api/logistics/vehicle-owner/overview", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOwnerToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || repo.lastOwnerID != testOwnerUserID {
		t.Fatalf("expected 200 for owner overview, got %d", rec.Code)
	}

	// Missing Origin on POST -> 403
	req = httptest.NewRequest(http.MethodPost, "/api/logistics/vehicle-owner/rentals/rnt-1/approve", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOwnerToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 without Origin header, got %d", rec.Code)
	}
}

func TestVehicleOwnerWorkflowsAndValidation(t *testing.T) {
	repo := &stubOwnerRepo{}
	mux := newOwnerTestMux(t, repo)

	// Create vehicle -> 201
	req := httptest.NewRequest(http.MethodPost, "/api/logistics/vehicle-owner/vehicles", strings.NewReader(`{"vehicleName":"Tata Dimo Batta","vehicleNo":"cp li-2390","vehicleType":"Mini Truck","capacityKg":750,"operatingRegion":"Kandy","dailyRate":3800}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOwnerToken})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated || repo.createdVehicle.VehicleNo != "CP LI-2390" {
		t.Fatalf("expected 201 and normalized plate CP LI-2390, got %d (%q)", rec.Code, repo.createdVehicle.VehicleNo)
	}

	// Invalid negative capacity -> 400
	req = httptest.NewRequest(http.MethodPost, "/api/logistics/vehicle-owner/vehicles", strings.NewReader(`{"vehicleName":"Bad","vehicleNo":"WP 1234","vehicleType":"Truck","capacityKg":-5,"dailyRate":1000}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOwnerToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for negative capacity, got %d", rec.Code)
	}

	// Approve rental -> 200
	req = httptest.NewRequest(http.MethodPost, "/api/logistics/vehicle-owner/rentals/rnt-1/approve", nil)
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOwnerToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || repo.approvedRental != "rnt-1" {
		t.Fatalf("expected 200 on approve rental, got %d", rec.Code)
	}

	// Unverified vehicle error -> 409
	repo.approveErr = domain.ErrVehicleNotVerified
	req = httptest.NewRequest(http.MethodPost, "/api/logistics/vehicle-owner/rentals/rnt-2/approve", nil)
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOwnerToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 for unverified vehicle, got %d", rec.Code)
	}
	repo.approveErr = nil

	// Complete return with invalid negative odometer -> 400
	req = httptest.NewRequest(http.MethodPost, "/api/logistics/vehicle-owner/rentals/rnt-1/complete-return", strings.NewReader(`{"odometerKm":-10}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOwnerToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for negative odometer, got %d", rec.Code)
	}

	// Complete return valid -> 200
	req = httptest.NewRequest(http.MethodPost, "/api/logistics/vehicle-owner/rentals/rnt-1/complete-return", strings.NewReader(`{"odometerKm":45210,"conditionNote":"Returned clean"}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOwnerToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || repo.completedRental != "rnt-1" {
		t.Fatalf("expected 200 on complete return, got %d", rec.Code)
	}

	// Transactions filtering -> 200
	req = httptest.NewRequest(http.MethodGet, "/api/logistics/vehicle-owner/transactions?q=LF-4821&status=paid_out&range=30d", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOwnerToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || repo.lastTxQuery != "LF-4821" || repo.lastTxStatus != "paid_out" || repo.lastTxRange != "30d" {
		t.Fatalf("expected 200 with forwarded filters, got %d (%q,%q,%q)", rec.Code, repo.lastTxQuery, repo.lastTxStatus, repo.lastTxRange)
	}

	// Act as driver toggle -> 200
	req = httptest.NewRequest(http.MethodPut, "/api/logistics/vehicle-owner/act-as-driver", strings.NewReader(`{"enabled":true}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOwnerToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !repo.alsoDriver {
		t.Fatalf("expected 200 and alsoDriver=true, got %d", rec.Code)
	}
	var driverModeResp struct {
		AlsoActAsDriver bool `json:"alsoActAsDriver"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &driverModeResp); err != nil || !driverModeResp.AlsoActAsDriver {
		t.Fatalf("unexpected act-as-driver payload: %s", rec.Body.String())
	}

	// Missing migration 009 -> 503
	repo.overviewErr = domain.ErrOwnerSchemaNotReady
	req = httptest.NewRequest(http.MethodGet, "/api/logistics/vehicle-owner/overview", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOwnerToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 when migration 009 not applied, got %d", rec.Code)
	}
}
