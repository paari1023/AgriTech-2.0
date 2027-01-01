package inventoryhttp_test

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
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
	inventoryhttp "github.com/paari1023/AgriTech/backend/internal/modules/inventory/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/inventory/domain"
)

const (
	testOrigin         = "http://localhost:3000"
	testOperatorUserID = "44444444-4444-4444-4444-444444444444"
)

var (
	testOperatorToken = base64.RawURLEncoding.EncodeToString([]byte("operator-token-1234567890abcdef1"))
	testBuyerToken    = base64.RawURLEncoding.EncodeToString([]byte("buyer-token-abcdef1234567890abcd"))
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
	if uid, ok := s.sessions[string(hash)]; ok {
		return uid, time.Now().Add(time.Hour), nil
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

type stubWarehouseRepo struct {
	lastOperatorID string
	savedSettings  domain.SaveWarehouseSettingsInput
	lastMovement   domain.RecordMovementInput
	movements      []domain.StockMovement
	movementErr    error
	settingsErr    error
}

func (r *stubWarehouseRepo) GetSettingsOverview(_ context.Context, operatorID, _ string) (domain.WarehouseSettingsOverview, error) {
	r.lastOperatorID = operatorID
	if r.settingsErr != nil {
		return domain.WarehouseSettingsOverview{}, r.settingsErr
	}
	wh := domain.WarehouseRecord{
		ID:                  "wh-1",
		WarehouseCode:       "WH-008",
		WarehouseName:       "Dambulla Cold Store",
		ColdCapacityTonnes:  10,
		DryCapacityTonnes:   20,
		TotalCapacityTonnes: 30,
		VerificationStatus:  "verified",
	}
	return domain.WarehouseSettingsOverview{
		Operator:   domain.OperatorProfile{UserID: operatorID, Name: "D. Senanayake", VerificationStatus: "verified"},
		Warehouse:  &wh,
		Warehouses: []domain.WarehouseRecord{wh},
		Capacity: domain.CapacitySnapshot{
			WarehouseCode:       "WH-008",
			ColdTotalTonnes:     10,
			ColdUsedTonnes:      6,
			ColdAvailableTonnes: 4,
			DryTotalTonnes:      20,
			DryUsedTonnes:       12,
			DryAvailableTonnes:  8,
			TotalCapacityTonnes: 30,
			TotalUsedTonnes:     18,
			TotalOccupancyPct:   60,
			Bays:                []domain.WarehouseBay{},
			AllocatedUnits:      []domain.AllocatedStorageUnit{},
		},
		Bays: []domain.WarehouseBay{},
	}, nil
}

func (r *stubWarehouseRepo) SaveSettings(_ context.Context, operatorID string, input domain.SaveWarehouseSettingsInput) (domain.WarehouseSettingsOverview, error) {
	r.lastOperatorID = operatorID
	r.savedSettings = input
	return r.GetSettingsOverview(context.Background(), operatorID, "")
}

func (r *stubWarehouseRepo) CreateWarehouse(_ context.Context, operatorID string, input domain.SaveWarehouseSettingsInput) (domain.WarehouseSettingsOverview, error) {
	r.lastOperatorID = operatorID
	r.savedSettings = input
	return r.GetSettingsOverview(context.Background(), operatorID, "")
}

func (r *stubWarehouseRepo) ConfirmHandover(_ context.Context, operatorID, _ string) error {
	r.lastOperatorID = operatorID
	return nil
}

func (r *stubWarehouseRepo) ApproveBooking(_ context.Context, operatorID, _ string) error {
	r.lastOperatorID = operatorID
	return nil
}

func (r *stubWarehouseRepo) DeclineBooking(_ context.Context, operatorID, _ string) error {
	r.lastOperatorID = operatorID
	return nil
}

func (r *stubWarehouseRepo) ApproveDeallocation(_ context.Context, operatorID, _ string) error {
	r.lastOperatorID = operatorID
	return nil
}

func (r *stubWarehouseRepo) GetReceivingOverview(_ context.Context, operatorID, _ string) (domain.ReceivingOverview, error) {
	r.lastOperatorID = operatorID
	return domain.ReceivingOverview{
		Bays:               []domain.WarehouseBay{},
		DraftReceipts:      []domain.StockMovement{},
		IncomingDeliveries: []domain.IncomingDelivery{},
	}, nil
}

func (r *stubWarehouseRepo) RecordMovement(_ context.Context, operatorID string, input domain.RecordMovementInput) (domain.StockMovement, error) {
	r.lastOperatorID = operatorID
	r.lastMovement = input
	if r.movementErr != nil {
		return domain.StockMovement{}, r.movementErr
	}
	return domain.StockMovement{
		ID:            "mov-1",
		MovementCode:  "MOV-091",
		LotRef:        input.LotRef,
		Commodity:     input.Commodity,
		MovementType:  input.MovementType,
		PostingStatus: input.PostingStatus,
		QuantityKg:    input.QuantityKg,
		BayLabel:      input.BayLabel,
		StorageKind:   input.StorageKind,
		RecordedAt:    time.Now().UTC(),
	}, nil
}

func (r *stubWarehouseRepo) GetCapacity(_ context.Context, operatorID, _ string) (domain.CapacitySnapshot, error) {
	r.lastOperatorID = operatorID
	temp := 4.2
	return domain.CapacitySnapshot{
		WarehouseCode:        "WH-008",
		ColdTotalTonnes:      10,
		ColdUsedTonnes:       6,
		ColdAvailableTonnes:  4,
		ColdOccupancyPercent: 60,
		DryTotalTonnes:       20,
		DryUsedTonnes:        12,
		DryAvailableTonnes:   8,
		DryOccupancyPercent:  60,
		CurrentTempCelsius:   &temp,
		TempStatus:           "normal",
		SnapshotAt:           time.Now().UTC(),
		Bays:                 []domain.WarehouseBay{},
		AllocatedUnits:       []domain.AllocatedStorageUnit{},
	}, nil
}

func (r *stubWarehouseRepo) ListPostedMovements(_ context.Context, operatorID, _, _, _ string) ([]domain.StockMovement, error) {
	r.lastOperatorID = operatorID
	if r.movements != nil {
		return r.movements, nil
	}
	bal := 1200.0
	return []domain.StockMovement{
		{
			ID:             "mov-88",
			MovementCode:   "MOV-088",
			LotRef:         "LOT-030",
			Commodity:      "rice",
			MovementType:   "in",
			PostingStatus:  "posted",
			QuantityKg:     1200,
			BalanceAfterKg: &bal,
			BayLabel:       "D-01",
			StorageKind:    "dry",
			RecordedAt:     time.Now().UTC(),
		},
	}, nil
}

func (r *stubWarehouseRepo) ListTransactions(_ context.Context, operatorID, _, _, _, _, _ string) (domain.TransactionHistoryOverview, error) {
	r.lastOperatorID = operatorID
	return domain.TransactionHistoryOverview{
		Currency:       "LKR",
		Entries:        []domain.StorageFeeTransaction{},
		FutureBookings: []domain.StorageBookingSummary{},
	}, nil
}

func (r *stubWarehouseRepo) GetProfile(_ context.Context, operatorID string) (domain.OperatorProfile, error) {
	r.lastOperatorID = operatorID
	return domain.OperatorProfile{UserID: operatorID, Name: "D. Senanayake", Documents: []domain.OperatorDocument{}}, nil
}

func (r *stubWarehouseRepo) UpdateProfile(_ context.Context, operatorID string, input domain.OperatorProfileUpdateInput) (domain.OperatorProfile, error) {
	r.lastOperatorID = operatorID
	return domain.OperatorProfile{UserID: operatorID, Name: input.Name, Email: input.Email, Documents: []domain.OperatorDocument{}}, nil
}

func (r *stubWarehouseRepo) UploadDocument(_ context.Context, operatorID string, input domain.UploadDocumentInput) (domain.OperatorDocument, error) {
	r.lastOperatorID = operatorID
	return domain.OperatorDocument{
		ID:           "doc-1",
		DocumentType: input.DocumentType,
		FileName:     input.FileName,
		Status:       "pending",
	}, nil
}

func (r *stubWarehouseRepo) ListNotifications(_ context.Context, operatorID string) ([]domain.OperatorNotification, error) {
	r.lastOperatorID = operatorID
	return []domain.OperatorNotification{}, nil
}

func (r *stubWarehouseRepo) MarkNotificationRead(_ context.Context, operatorID, _ string) error {
	r.lastOperatorID = operatorID
	return nil
}

func newWarehouseTestMux(t *testing.T, repo *stubWarehouseRepo) *http.ServeMux {
	t.Helper()
	opHash := sha256.Sum256([]byte(testOperatorToken))
	buyerHash := sha256.Sum256([]byte(testBuyerToken))
	idRepo := &stubIdentityRepo{
		sessions: map[string]string{
			string(opHash[:]):    testOperatorUserID,
			string(buyerHash[:]): "55555555-5555-5555-5555-555555555555",
		},
	}
	profRepo := &stubProfileRepo{
		profiles: map[string]identitydomain.Profile{
			testOperatorUserID: {
				ID:          testOperatorUserID,
				DisplayName: "D. Senanayake",
				Phone:       "+94774567890",
				Status:      "active",
				Roles:       []string{"warehouse_operator"},
			},
			"55555555-5555-5555-5555-555555555555": {
				ID:          "55555555-5555-5555-5555-555555555555",
				DisplayName: "Buyer User",
				Phone:       "+94770000099",
				Status:      "active",
				Roles:       []string{"buyer"},
			},
		},
	}
	cfg := config.Config{AppOrigin: testOrigin, Environment: "development"}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	idService := identityapp.New(stubVerifier{}, idRepo, profRepo, identityapp.DevelopmentRoleAuthorization{})
	idHandler := identityhttp.NewHandler(idService, cfg, logger)

	whService := application.NewWarehouseService(repo)
	whHandler := inventoryhttp.NewHandler(whService, idHandler, testOrigin)

	mux := http.NewServeMux()
	whHandler.Register(mux)
	return mux
}

func TestWarehouseRoutesEnforceAuthRoleAndOrigin(t *testing.T) {
	repo := &stubWarehouseRepo{}
	mux := newWarehouseTestMux(t, repo)

	// Unauthenticated -> 401
	req := httptest.NewRequest(http.MethodGet, "/api/inventory/warehouse/settings", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for anonymous request, got %d", rec.Code)
	}

	// Non-operator (buyer) -> 403
	req = httptest.NewRequest(http.MethodGet, "/api/inventory/warehouse/settings", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testBuyerToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for buyer role, got %d", rec.Code)
	}

	// Authenticated warehouse_operator -> 200
	req = httptest.NewRequest(http.MethodGet, "/api/inventory/warehouse/settings", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || repo.lastOperatorID != testOperatorUserID {
		t.Fatalf("expected 200 for warehouse operator, got %d", rec.Code)
	}

	// Missing Origin on PUT -> 403
	req = httptest.NewRequest(http.MethodPut, "/api/inventory/warehouse/settings", strings.NewReader(`{"warehouseName":"Dambulla Cold Store","coldCapacityTonnes":10,"dryCapacityTonnes":20}`))
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 without Origin header, got %d", rec.Code)
	}
}

func TestWarehouseOperationsValidationAndCSVReport(t *testing.T) {
	repo := &stubWarehouseRepo{}
	mux := newWarehouseTestMux(t, repo)

	// Save settings valid -> 200
	req := httptest.NewRequest(http.MethodPut, "/api/inventory/warehouse/settings", strings.NewReader(`{"warehouseName":"Dambulla Cold Store","operatorOrganization":"Harvest Link Logistics (Pvt) Ltd","address":"12 Market Road, Dambulla","registrationNumber":"WH-008 / MAT / 2026","coldCapacityTonnes":10,"dryCapacityTonnes":20,"coldTempRange":"2–8 °C"}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || repo.savedSettings.ColdCapacityTonnes != 10 {
		t.Fatalf("expected 200 saving warehouse settings, got %d", rec.Code)
	}

	// Create additional warehouse -> 201
	req = httptest.NewRequest(http.MethodPost, "/api/inventory/warehouse/warehouses", strings.NewReader(`{"warehouseName":"Kurunegala Dry Hub","operatorOrganization":"Harvest Link","address":"45 Main St","coldCapacityTonnes":5,"dryCapacityTonnes":15,"coldTempRange":"2–8 °C"}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating additional warehouse, got %d", rec.Code)
	}

	// Confirm incoming delivery handover -> 200
	req = httptest.NewRequest(http.MethodPost, "/api/inventory/warehouse/incoming/del-123/confirm-handover", nil)
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 confirming handover, got %d", rec.Code)
	}

	// Approve & allocate buyer storage booking -> 200
	req = httptest.NewRequest(http.MethodPost, "/api/inventory/warehouse/bookings/bkg-501/approve", nil)
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 approving storage booking, got %d", rec.Code)
	}

	// Decline buyer storage booking -> 200
	req = httptest.NewRequest(http.MethodPost, "/api/inventory/warehouse/bookings/bkg-501/decline", nil)
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 declining storage booking, got %d", rec.Code)
	}

	// Approve storage deallocation -> 200
	req = httptest.NewRequest(http.MethodPost, "/api/inventory/warehouse/allocations/bkg-123/approve-deallocate", nil)
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 approving deallocation, got %d", rec.Code)
	}

	// Upload verification document -> 201
	req = httptest.NewRequest(http.MethodPost, "/api/inventory/warehouse/documents", strings.NewReader(`{"documentType":"warehouse_registration","fileName":"license.pdf"}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 uploading warehouse document, got %d", rec.Code)
	}

	// Zero total capacity -> 400
	req = httptest.NewRequest(http.MethodPut, "/api/inventory/warehouse/settings", strings.NewReader(`{"warehouseName":"Empty Store","coldCapacityTonnes":0,"dryCapacityTonnes":0}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for zero total capacity, got %d", rec.Code)
	}

	// Record goods received (draft inbound) -> 201
	req = httptest.NewRequest(http.MethodPost, "/api/inventory/warehouse/receiving/goods", strings.NewReader(`{"quantityKg":300,"lotRef":"LOT-035","commodity":"okra","bayLabel":"Dry bay D-03","storageKind":"dry","conditionNote":"Good · no visible damage","receivedByLabel":"D. Senanayake · WH-008"}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated || repo.lastMovement.PostingStatus != "draft" || repo.lastMovement.MovementType != "in" {
		t.Fatalf("expected 201 draft inbound receipt, got %d (%+v)", rec.Code, repo.lastMovement)
	}

	// Insufficient stock conflict -> 409
	repo.movementErr = domain.ErrInsufficientStock
	req = httptest.NewRequest(http.MethodPost, "/api/inventory/warehouse/movements", strings.NewReader(`{"movementType":"out","postingStatus":"posted","quantityKg":9999,"lotRef":"LOT-036","commodity":"carrots","bayLabel":"C-01","storageKind":"cold"}`))
	req.Header.Set("Origin", testOrigin)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 for insufficient stock, got %d", rec.Code)
	}
	repo.movementErr = nil

	// CSV report export -> 200 text/csv
	req = httptest.NewRequest(http.MethodGet, "/api/inventory/warehouse/report", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Header().Get("Content-Type"), "text/csv") || !strings.Contains(rec.Body.String(), "MOV-088") {
		t.Fatalf("expected 200 CSV report containing MOV-088, got %d %q", rec.Code, rec.Body.String())
	}

	// Missing migration 010 -> 503
	repo.settingsErr = domain.ErrInventoryNotReady
	req = httptest.NewRequest(http.MethodGet, "/api/inventory/warehouse/settings", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 when migration 010 not applied, got %d", rec.Code)
	}
}

func TestWarehouseReportSanitizesCSVFormulasAndFailsClosedOnEmptyOrigin(t *testing.T) {
	repo := &stubWarehouseRepo{}
	mux := newWarehouseTestMux(t, repo)
	bal := 50.0
	repo.movements = []domain.StockMovement{
		{
			ID:             "mov-evil",
			MovementCode:   "=MOV-1",
			LotRef:         "+LOT-2",
			Commodity:      "@CMD(1)",
			MovementType:   "in",
			PostingStatus:  "posted",
			QuantityKg:     50,
			BalanceAfterKg: &bal,
			BayLabel:       "-BAY-1",
			StorageKind:    "dry",
			RecordedAt:     time.Now().UTC(),
		},
	}

	req := httptest.NewRequest(http.MethodGet, "/api/inventory/warehouse/report", nil)
	req.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for CSV report, got %d", rec.Code)
	}
	body := rec.Body.String()
	for _, want := range []string{"'=MOV-1", "'+LOT-2", "'@CMD(1)", "'-BAY-1"} {
		if !strings.Contains(body, want) {
			t.Fatalf("expected sanitized CSV cell %q in body %q", want, body)
		}
	}

	// Empty appOrigin must fail closed (403) on state-changing routes.
	opHash := sha256.Sum256([]byte(testOperatorToken))
	idRepo := &stubIdentityRepo{sessions: map[string]string{string(opHash[:]): testOperatorUserID}}
	profRepo := &stubProfileRepo{profiles: map[string]identitydomain.Profile{
		testOperatorUserID: {ID: testOperatorUserID, DisplayName: "Op", Phone: "+94774567890", Status: "active", Roles: []string{"warehouse_operator"}},
	}}
	idSvc := identityapp.New(stubVerifier{}, idRepo, profRepo, identityapp.DevelopmentRoleAuthorization{})
	idHandler := identityhttp.NewHandler(idSvc, config.Config{AppOrigin: testOrigin, Environment: "development"}, slog.New(slog.NewTextHandler(io.Discard, nil)))
	emptyOriginMux := http.NewServeMux()
	inventoryhttp.NewHandler(application.NewWarehouseService(repo), idHandler, "").Register(emptyOriginMux)

	mutReq := httptest.NewRequest(http.MethodPut, "/api/inventory/warehouse/settings", strings.NewReader(`{"warehouseName":"Store","coldCapacityTonnes":5,"dryCapacityTonnes":5}`))
	mutReq.Header.Set("Origin", testOrigin)
	mutReq.AddCookie(&http.Cookie{Name: "agri_session", Value: testOperatorToken})
	mutRec := httptest.NewRecorder()
	emptyOriginMux.ServeHTTP(mutRec, mutReq)
	if mutRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when appOrigin is empty, got %d", mutRec.Code)
	}
}
