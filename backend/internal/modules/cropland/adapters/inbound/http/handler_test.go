package croplandhttp

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/config"
	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/application"
	croplandports "github.com/paari1023/AgriTech/backend/internal/modules/cropland/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/cropland/domain"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	identityapp "github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	identityports "github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	identitydomain "github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	"github.com/paari1023/AgriTech/backend/internal/shared/server"
)

const (
	testOrigin       = "http://localhost:3000"
	httpOwnerID      = "50000000-0000-4000-8000-000000000001"
	httpFarmerID     = "50000000-0000-4000-8000-000000000002"
	httpLROfficerID  = "50000000-0000-4000-8000-000000000003"
	httpEnvOfficerID = "50000000-0000-4000-8000-000000000004"
	httpAgriOffID    = "50000000-0000-4000-8000-000000000005"
	httpBuyerID      = "50000000-0000-4000-8000-000000000006"
	httpRegionID     = "11111111-1111-4111-8111-111111111101"
)

type stubVerifier struct{}

func (stubVerifier) VerifyIDToken(context.Context, string) (identityports.FirebasePhoneIdentity, error) {
	return identityports.FirebasePhoneIdentity{UID: "test", Phone: "+94771111111", AuthTime: time.Now()}, nil
}

type stubIdentityStore struct {
	sessions map[string]string
	profiles map[string]identitydomain.Profile
}

func newStubIdentityStore() (*stubIdentityStore, map[string]string) {
	store := &stubIdentityStore{
		sessions: make(map[string]string),
		profiles: map[string]identitydomain.Profile{
			httpOwnerID:      {ID: httpOwnerID, DisplayName: "Amila Landowner", Phone: "+94771000001", Status: "active", Roles: []string{"landowner"}},
			httpFarmerID:     {ID: httpFarmerID, DisplayName: "Nimal Farmer", Phone: "+94771000002", Status: "active", Roles: []string{"farmer"}},
			httpLROfficerID:  {ID: httpLROfficerID, DisplayName: "Registry Officer", Phone: "+94771000003", Status: "active", Roles: []string{"land_registry_officer"}},
			httpEnvOfficerID: {ID: httpEnvOfficerID, DisplayName: "Env Officer", Phone: "+94771000004", Status: "active", Roles: []string{"environmental_officer"}},
			httpAgriOffID:    {ID: httpAgriOffID, DisplayName: "Agri Officer", Phone: "+94771000005", Status: "active", Roles: []string{"agriculture_officer"}},
			httpBuyerID:      {ID: httpBuyerID, DisplayName: "Market Buyer", Phone: "+94771000006", Status: "active", Roles: []string{"buyer"}},
		},
	}
	tokens := make(map[string]string)
	i := byte(1)
	for userID := range store.profiles {
		raw := bytes.Repeat([]byte{i}, 32)
		i++
		token := base64.RawURLEncoding.EncodeToString(raw)
		sum := sha256.Sum256([]byte(token))
		store.sessions[hex.EncodeToString(sum[:])] = userID
		tokens[userID] = token
	}
	return store, tokens
}

func (s *stubIdentityStore) IsPhoneRegistered(context.Context, string) (bool, error) {
	return false, nil
}
func (s *stubIdentityStore) CreateFirebaseChallenge(context.Context, string, string, string, []byte, bool) error {
	return nil
}
func (s *stubIdentityStore) RegisterWithChallenge(context.Context, []byte, string, string, []identitydomain.Role, []byte) (identityports.RegistrationSession, error) {
	return identityports.RegistrationSession{}, nil
}
func (s *stubIdentityStore) FindPasswordCredential(context.Context, string) (identityports.PasswordCredential, error) {
	return identityports.PasswordCredential{}, nil
}
func (s *stubIdentityStore) CreateSession(context.Context, string, int64, []byte) (time.Time, error) {
	return time.Now().Add(time.Hour), nil
}
func (s *stubIdentityStore) LookupSession(_ context.Context, tokenHash []byte) (string, time.Time, error) {
	uid, ok := s.sessions[hex.EncodeToString(tokenHash)]
	if !ok {
		return "", time.Time{}, identityports.ErrInvalidSession
	}
	return uid, time.Now().Add(4 * time.Hour), nil
}
func (s *stubIdentityStore) RotateSession(context.Context, []byte, []byte) (time.Time, error) {
	return time.Now().Add(time.Hour), nil
}
func (s *stubIdentityStore) RevokeSession(context.Context, []byte) error { return nil }
func (s *stubIdentityStore) CompletePasswordRecovery(context.Context, []byte, string) (bool, error) {
	return false, nil
}
func (s *stubIdentityStore) GetProfile(_ context.Context, userID string) (identitydomain.Profile, error) {
	p, ok := s.profiles[userID]
	if !ok {
		return identitydomain.Profile{}, identitydomain.ErrAccountUnavailable
	}
	return p, nil
}

type httpMemoryCroplandRepo struct {
	seq          int
	plots        map[string]domain.LandPlot
	agreements   map[string]domain.LandAgreement
	plans        map[string]domain.CultivationPlan
	crops        map[string]domain.Crop
	observations map[string][]domain.CropObservation
	harvests     map[string][]domain.Harvest
	tasks        map[string]domain.AgronomicTask
	soilReadings map[string][]domain.SoilReading
	inputs       map[string][]domain.InputApplication
}

func newHTTPMemoryCroplandRepo() *httpMemoryCroplandRepo {
	return &httpMemoryCroplandRepo{
		plots:        make(map[string]domain.LandPlot),
		agreements:   make(map[string]domain.LandAgreement),
		plans:        make(map[string]domain.CultivationPlan),
		crops:        make(map[string]domain.Crop),
		observations: make(map[string][]domain.CropObservation),
		harvests:     make(map[string][]domain.Harvest),
		tasks:        make(map[string]domain.AgronomicTask),
		soilReadings: make(map[string][]domain.SoilReading),
		inputs:       make(map[string][]domain.InputApplication),
	}
}

func (m *httpMemoryCroplandRepo) nextID() string {
	m.seq++
	return fmt.Sprintf("70000000-0000-4000-8000-%012d", m.seq)
}

func (m *httpMemoryCroplandRepo) ListReferenceData(context.Context, string) ([]domain.RegionProfile, []domain.CropProfile, error) {
	regions := []domain.RegionProfile{
		{ID: httpRegionID, RegionName: "Anuradhapura", Season: "Maha", PHLevel: 6.4, AvgYieldKgPerAcre: 2100},
	}
	profiles := []domain.CropProfile{
		{
			ID:                     "22222222-2222-4222-8222-222222222201",
			RegionID:               httpRegionID,
			CropName:               "Paddy",
			RecommendedVarieties:   []string{"Bg 352"},
			StandardDaysToHarvest:  105,
			ExpectedYieldPerAcreKg: 2200,
			OptimalSoilTypes:       []string{"clay"},
			WaterRequirement:       "high",
		},
	}
	return regions, profiles, nil
}
func (m *httpMemoryCroplandRepo) ListPlots(_ context.Context, _ string, filter croplandports.PlotFilter) ([]domain.LandPlot, error) {
	out := make([]domain.LandPlot, 0)
	for _, p := range m.plots {
		if filter.AvailableOnly && (!p.Availability || p.VerificationStatus != "verified") {
			continue
		}
		out = append(out, p)
	}
	return out, nil
}
func (m *httpMemoryCroplandRepo) GetPlot(_ context.Context, _, id string) (domain.LandPlot, error) {
	p, ok := m.plots[id]
	if !ok {
		return domain.LandPlot{}, domain.ErrNotFound
	}
	return p, nil
}
func (m *httpMemoryCroplandRepo) CreatePlot(_ context.Context, _ string, p domain.LandPlot) (domain.LandPlot, error) {
	p.ID = m.nextID()
	p.RegionName = "Anuradhapura"
	m.plots[p.ID] = p
	return p, nil
}
func (m *httpMemoryCroplandRepo) UpdatePlot(_ context.Context, _ string, p domain.LandPlot) (domain.LandPlot, error) {
	m.plots[p.ID] = p
	return p, nil
}
func (m *httpMemoryCroplandRepo) ListAgreements(context.Context, string) ([]domain.LandAgreement, error) {
	out := make([]domain.LandAgreement, 0)
	for _, a := range m.agreements {
		out = append(out, a)
	}
	return out, nil
}
func (m *httpMemoryCroplandRepo) GetAgreement(_ context.Context, _, id string) (domain.LandAgreement, error) {
	a, ok := m.agreements[id]
	if !ok {
		return domain.LandAgreement{}, domain.ErrNotFound
	}
	return a, nil
}
func (m *httpMemoryCroplandRepo) HasPendingFarmerOverlap(context.Context, string, string, string, time.Time, time.Time) (bool, error) {
	return false, nil
}
func (m *httpMemoryCroplandRepo) SumActiveOverlappingExtent(context.Context, string, string, time.Time, time.Time, string) (float64, error) {
	return 0, nil
}
func (m *httpMemoryCroplandRepo) CreateAgreement(_ context.Context, _ string, a domain.LandAgreement) (domain.LandAgreement, error) {
	a.ID = m.nextID()
	m.agreements[a.ID] = a
	return a, nil
}
func (m *httpMemoryCroplandRepo) DecideAgreementAtomic(_ context.Context, _, id string, decide croplandports.AgreementDecisionFunc) (domain.LandAgreement, error) {
	a, ok := m.agreements[id]
	if !ok {
		return domain.LandAgreement{}, domain.ErrNotFound
	}
	p, ok := m.plots[a.LandID]
	if !ok {
		return domain.LandAgreement{}, domain.ErrNotFound
	}
	updated, err := decide(p, a, 0)
	if err != nil {
		return domain.LandAgreement{}, err
	}
	m.agreements[updated.ID] = updated
	return updated, nil
}
func (m *httpMemoryCroplandRepo) UpdateAgreementStatus(_ context.Context, _ string, a domain.LandAgreement) (domain.LandAgreement, error) {
	m.agreements[a.ID] = a
	return a, nil
}
func (m *httpMemoryCroplandRepo) ListPlans(context.Context, string) ([]domain.CultivationPlan, error) {
	out := make([]domain.CultivationPlan, 0)
	for _, p := range m.plans {
		out = append(out, p)
	}
	return out, nil
}
func (m *httpMemoryCroplandRepo) GetPlan(_ context.Context, _, id string) (domain.CultivationPlan, error) {
	p, ok := m.plans[id]
	if !ok {
		return domain.CultivationPlan{}, domain.ErrNotFound
	}
	return p, nil
}
func (m *httpMemoryCroplandRepo) CreatePlan(_ context.Context, _ string, p domain.CultivationPlan) (domain.CultivationPlan, error) {
	p.ID = m.nextID()
	m.plans[p.ID] = p
	return p, nil
}
func (m *httpMemoryCroplandRepo) UpdatePlan(_ context.Context, _ string, p domain.CultivationPlan) (domain.CultivationPlan, error) {
	m.plans[p.ID] = p
	return p, nil
}
func (m *httpMemoryCroplandRepo) ListCrops(context.Context, string) ([]domain.Crop, error) {
	out := make([]domain.Crop, 0)
	for _, c := range m.crops {
		out = append(out, c)
	}
	return out, nil
}
func (m *httpMemoryCroplandRepo) GetCrop(_ context.Context, _, id string) (domain.Crop, error) {
	c, ok := m.crops[id]
	if !ok {
		return domain.Crop{}, domain.ErrNotFound
	}
	return c, nil
}
func (m *httpMemoryCroplandRepo) SumPlanPlantedExtent(context.Context, string, string) (float64, error) {
	return 0, nil
}
func (m *httpMemoryCroplandRepo) CreateCrop(_ context.Context, _ string, c domain.Crop, milestoneTasks []domain.AgronomicTask) (domain.Crop, error) {
	c.ID = m.nextID()
	m.crops[c.ID] = c
	for _, t := range milestoneTasks {
		t.ID = m.nextID()
		t.CropID = c.ID
		m.tasks[t.ID] = t
	}
	return c, nil
}
func (m *httpMemoryCroplandRepo) ListObservations(_ context.Context, _, cropID string) ([]domain.CropObservation, error) {
	return m.observations[cropID], nil
}
func (m *httpMemoryCroplandRepo) RecordObservation(_ context.Context, _ string, o domain.CropObservation, c domain.Crop) (domain.CropObservation, domain.Crop, error) {
	o.ID = m.nextID()
	m.observations[o.CropID] = append(m.observations[o.CropID], o)
	m.crops[c.ID] = c
	return o, c, nil
}
func (m *httpMemoryCroplandRepo) ListHarvests(_ context.Context, _, cropID string) ([]domain.Harvest, error) {
	return m.harvests[cropID], nil
}
func (m *httpMemoryCroplandRepo) RecordHarvest(_ context.Context, _ string, h domain.Harvest, c domain.Crop) (domain.Harvest, domain.Crop, error) {
	h.ID = m.nextID()
	m.harvests[h.CropID] = append(m.harvests[h.CropID], h)
	m.crops[c.ID] = c
	return h, c, nil
}
func (m *httpMemoryCroplandRepo) ListCropTasks(_ context.Context, _, cropID string) ([]domain.AgronomicTask, error) {
	out := make([]domain.AgronomicTask, 0)
	for _, t := range m.tasks {
		if t.CropID == cropID {
			out = append(out, t)
		}
	}
	return out, nil
}
func (m *httpMemoryCroplandRepo) GetTask(_ context.Context, _, id string) (domain.AgronomicTask, error) {
	t, ok := m.tasks[id]
	if !ok {
		return domain.AgronomicTask{}, domain.ErrNotFound
	}
	return t, nil
}
func (m *httpMemoryCroplandRepo) CreateTask(_ context.Context, _ string, t domain.AgronomicTask) (domain.AgronomicTask, error) {
	t.ID = m.nextID()
	m.tasks[t.ID] = t
	return t, nil
}
func (m *httpMemoryCroplandRepo) UpdateTaskStatus(_ context.Context, _ string, t domain.AgronomicTask) (domain.AgronomicTask, error) {
	m.tasks[t.ID] = t
	return t, nil
}
func (m *httpMemoryCroplandRepo) ListSoilReadings(_ context.Context, _, landID string) ([]domain.SoilReading, error) {
	return m.soilReadings[landID], nil
}
func (m *httpMemoryCroplandRepo) CreateSoilReading(_ context.Context, _ string, r domain.SoilReading) (domain.SoilReading, error) {
	r.ID = m.nextID()
	m.soilReadings[r.LandID] = append(m.soilReadings[r.LandID], r)
	return r, nil
}
func (m *httpMemoryCroplandRepo) ListInputApplications(_ context.Context, _, cropID string) ([]domain.InputApplication, error) {
	return m.inputs[cropID], nil
}
func (m *httpMemoryCroplandRepo) CreateInputApplication(_ context.Context, _ string, a domain.InputApplication) (domain.InputApplication, error) {
	a.ID = m.nextID()
	m.inputs[a.CropID] = append(m.inputs[a.CropID], a)
	return a, nil
}
func (m *httpMemoryCroplandRepo) GetHarvestPassportBundle(_ context.Context, _, harvestID string) (croplandports.HarvestPassportBundle, error) {
	for cropID, list := range m.harvests {
		for _, h := range list {
			if h.ID == harvestID {
				crop := m.crops[cropID]
				plan := m.plans[crop.PlanID]
				plot := m.plots[plan.LandID]
				return croplandports.HarvestPassportBundle{
					Harvest:      h,
					Crop:         crop,
					Plan:         plan,
					Plot:         plot,
					SoilReadings: m.soilReadings[plot.ID],
					Inputs:       m.inputs[crop.ID],
					Observations: m.observations[crop.ID],
				}, nil
			}
		}
	}
	return croplandports.HarvestPassportBundle{}, domain.ErrNotFound
}

type handlerModuleAdapter struct {
	handler *Handler
}

func (a handlerModuleAdapter) Register(mux *http.ServeMux) {
	a.handler.Register(mux)
}

func setupTestServer() (http.Handler, map[string]string) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	cfg := config.Config{
		Environment:       "test",
		APIHost:           "127.0.0.1",
		APIPort:           "8080",
		AppOrigin:         testOrigin,
		FirebaseProjectID: "agritech-test",
		RequestTimeout:    15 * time.Second,
	}
	idStore, tokens := newStubIdentityStore()
	idSvc := identityapp.New(stubVerifier{}, idStore, idStore, identityapp.DevelopmentRoleAuthorization{})
	idHTTP := identityhttp.NewHandler(idSvc, cfg, logger)

	croplandRepo := newHTTPMemoryCroplandRepo()
	croplandSvc := application.NewService(croplandRepo)
	croplandHTTP := NewHandler(croplandSvc, idHTTP, logger)

	srv := server.New(cfg, nil, idHTTP, logger, handlerModuleAdapter{handler: croplandHTTP})
	return srv.Handler, tokens
}

func doJSONRequest(t *testing.T, router http.Handler, method, path, token, origin, body string) *httptest.ResponseRecorder {
	t.Helper()
	var reader io.Reader
	if body != "" {
		reader = strings.NewReader(body)
	}
	req := httptest.NewRequest(method, path, reader)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	return rec
}

func TestCroplandHTTPIntegrationSecurityAndWorkflows(t *testing.T) {
	router, tokens := setupTestServer()

	// 1. Unauthenticated request returns 401 (replaces 503!)
	res := doJSONRequest(t, router, http.MethodGet, "/api/cropland/workspace", "", "", "")
	if res.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated GET /api/cropland/workspace = %d; want 401", res.Code)
	}

	// Unimplemented module still returns 503
	unimpl := doJSONRequest(t, router, http.MethodGet, "/api/market/listings", tokens[httpFarmerID], "", "")
	if unimpl.Code != http.StatusServiceUnavailable {
		t.Fatalf("GET /api/market/listings = %d; want 503", unimpl.Code)
	}

	// 2. Origin check rejects missing/mismatched origin on POST before executing
	badOrigin := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots", tokens[httpOwnerID], "https://evil.example", `{}`)
	if badOrigin.Code != http.StatusForbidden {
		t.Fatalf("mismatched origin POST = %d; want 403", badOrigin.Code)
	}

	// 3. Buyer role denied access to cropland
	buyerRes := doJSONRequest(t, router, http.MethodGet, "/api/cropland/workspace", tokens[httpBuyerID], "", "")
	if buyerRes.Code != http.StatusForbidden {
		t.Fatalf("buyer GET /api/cropland/workspace = %d; want 403", buyerRes.Code)
	}

	// 4. Unsupported HTTP method on registered path returns 405
	methodRes := doJSONRequest(t, router, http.MethodDelete, "/api/cropland/plots", tokens[httpOwnerID], testOrigin, "")
	if methodRes.Code != http.StatusMethodNotAllowed {
		t.Fatalf("DELETE /api/cropland/plots = %d; want 405", methodRes.Code)
	}

	// 5. Unknown JSON field rejected strictly with 400
	unknownField := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots", tokens[httpOwnerID], testOrigin, `{"unexpected":true}`)
	if unknownField.Code != http.StatusBadRequest {
		t.Fatalf("unknown field POST = %d; want 400", unknownField.Code)
	}

	// 6. Full end-to-end HTTP workflow across 5 stakeholder roles
	createPlotRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots", tokens[httpOwnerID], testOrigin, `{
		"regionId":"`+httpRegionID+`",
		"title":"Rajanganaya Left Bank Plot",
		"parcelReference":"ANP-RJ-12",
		"deedReference":"LR-88210",
		"locationAddress":"Rajanganaya, Anuradhapura",
		"extent":5,
		"extentUnit":"acres",
		"soilType":"clay",
		"irrigationSource":"canal",
		"leaseRateLkr":90000,
		"minLeaseMonths":4,
		"maxLeaseMonths":12
	}`)
	if createPlotRes.Code != http.StatusCreated {
		t.Fatalf("POST /api/cropland/plots = %d body=%s", createPlotRes.Code, createPlotRes.Body.String())
	}
	var plotResp struct {
		Plot domain.LandPlot `json:"plot"`
	}
	_ = json.Unmarshal(createPlotRes.Body.Bytes(), &plotResp)
	plotID := plotResp.Plot.ID

	// Farmer cannot verify plot ownership (403)
	wrongRoleVerify := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots/"+plotID+"/verify-ownership", tokens[httpFarmerID], testOrigin, `{"decision":"verified","notes":"ok"}`)
	if wrongRoleVerify.Code != http.StatusForbidden {
		t.Fatalf("farmer verify-ownership = %d; want 403", wrongRoleVerify.Code)
	}

	// Land Registry Officer & Environmental Officer verify plot
	lrRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots/"+plotID+"/verify-ownership", tokens[httpLROfficerID], testOrigin, `{"decision":"verified","notes":"Deed verified."}`)
	if lrRes.Code != http.StatusOK {
		t.Fatalf("LR verify-ownership = %d body=%s", lrRes.Code, lrRes.Body.String())
	}
	envRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots/"+plotID+"/verify-suitability", tokens[httpEnvOfficerID], testOrigin, `{"decision":"approved","notes":"Soil and water verified."}`)
	if envRes.Code != http.StatusOK {
		t.Fatalf("Env verify-suitability = %d body=%s", envRes.Code, envRes.Body.String())
	}

	// Owner publishes availability
	availRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots/"+plotID+"/availability", tokens[httpOwnerID], testOrigin, `{"available":true,"leaseRateLkr":90000,"minLeaseMonths":4,"maxLeaseMonths":12}`)
	if availRes.Code != http.StatusOK {
		t.Fatalf("POST availability = %d body=%s", availRes.Code, availRes.Body.String())
	}

	// Recommendations endpoint returns scored crops
	recRes := doJSONRequest(t, router, http.MethodGet, "/api/cropland/plots/"+plotID+"/recommendations?season=Maha&extent=3", tokens[httpFarmerID], "", "")
	if recRes.Code != http.StatusOK || !strings.Contains(recRes.Body.String(), `"Paddy"`) {
		t.Fatalf("GET recommendations = %d body=%s", recRes.Code, recRes.Body.String())
	}

	// Farmer requests lease; owner accepts
	leaseRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/agreements", tokens[httpFarmerID], testOrigin, `{
		"landId":"`+plotID+`",
		"agreementType":"fixed_lease",
		"requestedExtent":3,
		"leaseMonths":6,
		"startDate":"2026-12-10",
		"proposedCrop":"Paddy",
		"fixedAmountLkr":90000
	}`)
	if leaseRes.Code != http.StatusCreated {
		t.Fatalf("POST /api/cropland/agreements = %d body=%s", leaseRes.Code, leaseRes.Body.String())
	}
	var agreementResp struct {
		Agreement domain.LandAgreement `json:"agreement"`
	}
	_ = json.Unmarshal(leaseRes.Body.Bytes(), &agreementResp)

	decideRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/agreements/"+agreementResp.Agreement.ID+"/decision", tokens[httpOwnerID], testOrigin, `{"decision":"accept","notes":"Welcome aboard."}`)
	if decideRes.Code != http.StatusOK {
		t.Fatalf("POST agreement decision = %d body=%s", decideRes.Code, decideRes.Body.String())
	}

	// Farmer creates & submits plan; Agri Officer approves
	planRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plans", tokens[httpFarmerID], testOrigin, `{
		"landId":"`+plotID+`",
		"agreementId":"`+agreementResp.Agreement.ID+`",
		"title":"Maha Paddy Cycle",
		"season":"Maha",
		"selectedCropName":"Paddy",
		"selectedVariety":"Bg 352",
		"plantingStartDate":"2026-12-12",
		"plantingEndDate":"2026-12-18",
		"cultivableExtent":3,
		"irrigationPlan":"Canal schedule",
		"fertilizerPlan":"DOA paddy recommendation",
		"submitForReview":true
	}`)
	if planRes.Code != http.StatusCreated {
		t.Fatalf("POST /api/cropland/plans = %d body=%s", planRes.Code, planRes.Body.String())
	}
	var planBody struct {
		Plan domain.CultivationPlan `json:"plan"`
	}
	_ = json.Unmarshal(planRes.Body.Bytes(), &planBody)

	reviewRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plans/"+planBody.Plan.ID+"/review", tokens[httpAgriOffID], testOrigin, `{"decision":"approve","notes":"Approved."}`)
	if reviewRes.Code != http.StatusOK {
		t.Fatalf("POST plan review = %d body=%s", reviewRes.Code, reviewRes.Body.String())
	}

	// Farmer plants crop, uploads valid PNG leaf observation, and records harvest
	cropRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/crops", tokens[httpFarmerID], testOrigin, `{
		"planId":"`+planBody.Plan.ID+`",
		"plantedExtent":3,
		"plantedDate":"2026-12-14"
	}`)
	if cropRes.Code != http.StatusCreated {
		t.Fatalf("POST /api/cropland/crops = %d body=%s", cropRes.Code, cropRes.Body.String())
	}
	var cropBody struct {
		Crop domain.Crop `json:"crop"`
	}
	_ = json.Unmarshal(cropRes.Body.Bytes(), &cropBody)

	pngPayload := append([]byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}, bytes.Repeat([]byte{0x42}, 32)...)
	pngDataURL := "data:image/png;base64," + base64.StdEncoding.EncodeToString(pngPayload)
	obsRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/crops/"+cropBody.Crop.ID+"/observations", tokens[httpFarmerID], testOrigin, `{
		"stageObserved":"vegetative",
		"photoDataUrl":"`+pngDataURL+`",
		"leafDiscoloration":"brown_spots",
		"lesionCoveragePct":28,
		"canopyVigorPct":74,
		"notes":"Fungal spots after heavy rain."
	}`)
	if obsRes.Code != http.StatusCreated || !strings.Contains(obsRes.Body.String(), `"fungal_blight"`) {
		t.Fatalf("POST observation = %d body=%s", obsRes.Code, obsRes.Body.String())
	}

	// Soil reading endpoint
	soilRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots/"+plotID+"/soil-readings", tokens[httpFarmerID], testOrigin, `{
		"phLevel":6.3,"moisturePct":44.5,"npkNotes":"Optimal root moisture"
	}`)
	if soilRes.Code != http.StatusCreated {
		t.Fatalf("POST soil-readings = %d body=%s", soilRes.Code, soilRes.Body.String())
	}
	listSoilRes := doJSONRequest(t, router, http.MethodGet, "/api/cropland/plots/"+plotID+"/soil-readings", tokens[httpFarmerID], "", "")
	if listSoilRes.Code != http.StatusOK || !strings.Contains(listSoilRes.Body.String(), "Optimal root moisture") {
		t.Fatalf("GET soil-readings = %d body=%s", listSoilRes.Code, listSoilRes.Body.String())
	}

	// Seasonal tasks: auto-generated + custom + status transition
	tasksRes := doJSONRequest(t, router, http.MethodGet, "/api/cropland/crops/"+cropBody.Crop.ID+"/tasks", tokens[httpFarmerID], "", "")
	if tasksRes.Code != http.StatusOK || !strings.Contains(tasksRes.Body.String(), `"land_prep"`) {
		t.Fatalf("GET tasks = %d body=%s", tasksRes.Code, tasksRes.Body.String())
	}
	newTaskRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/crops/"+cropBody.Crop.ID+"/tasks", tokens[httpFarmerID], testOrigin, `{
		"taskType":"custom","title":"Inspect Canal Gate","dueDate":"2027-01-05"
	}`)
	if newTaskRes.Code != http.StatusCreated {
		t.Fatalf("POST task = %d body=%s", newTaskRes.Code, newTaskRes.Body.String())
	}
	var createdTask struct {
		Task domain.AgronomicTask `json:"task"`
	}
	_ = json.Unmarshal(newTaskRes.Body.Bytes(), &createdTask)

	patchTaskRes := doJSONRequest(t, router, http.MethodPatch, "/api/cropland/tasks/"+createdTask.Task.ID+"/status", tokens[httpFarmerID], testOrigin, `{"status":"completed"}`)
	if patchTaskRes.Code != http.StatusOK || !strings.Contains(patchTaskRes.Body.String(), `"completed"`) {
		t.Fatalf("PATCH task status = %d body=%s", patchTaskRes.Code, patchTaskRes.Body.String())
	}

	// Input application with 14-day PHI -> blocks early harvest with 409, permits post-PHI harvest
	inputRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/crops/"+cropBody.Crop.ID+"/inputs", tokens[httpFarmerID], testOrigin, `{
		"inputType":"pesticide","productName":"Mancozeb 80WP","quantity":1.5,"unit":"kg","appliedDate":"2027-03-20","preHarvestIntervalDays":14
	}`)
	if inputRes.Code != http.StatusCreated {
		t.Fatalf("POST inputs = %d body=%s", inputRes.Code, inputRes.Body.String())
	}

	earlyHarvestRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/crops/"+cropBody.Crop.ID+"/harvests", tokens[httpFarmerID], testOrigin, `{
		"batchReference":"RJ-EARLY","harvestDate":"2027-03-28","actualQtyKg":6100,"lossQtyKg":80,"qualityGrade":"A","harvestStatus":"completed","unit":"kg"
	}`)
	if earlyHarvestRes.Code != http.StatusConflict {
		t.Fatalf("early PHI harvest status = %d; want 409 body=%s", earlyHarvestRes.Code, earlyHarvestRes.Body.String())
	}

	timelineRes := doJSONRequest(t, router, http.MethodGet, "/api/cropland/crops/"+cropBody.Crop.ID+"/timeline", tokens[httpFarmerID], "", "")
	if timelineRes.Code != http.StatusOK || !strings.Contains(timelineRes.Body.String(), `"milestones"`) {
		t.Fatalf("GET timeline = %d body=%s", timelineRes.Code, timelineRes.Body.String())
	}

	harvestRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/crops/"+cropBody.Crop.ID+"/harvests", tokens[httpFarmerID], testOrigin, `{
		"batchReference":"RJ-BATCH-01",
		"harvestDate":"2027-04-05",
		"actualQtyKg":6100,
		"lossQtyKg":80,
		"qualityGrade":"A",
		"harvestStatus":"completed",
		"unit":"kg"
	}`)
	if harvestRes.Code != http.StatusCreated {
		t.Fatalf("POST harvest = %d body=%s", harvestRes.Code, harvestRes.Body.String())
	}
	var harvestBody struct {
		Harvest domain.Harvest `json:"harvest"`
	}
	_ = json.Unmarshal(harvestRes.Body.Bytes(), &harvestBody)

	// Downstream buyer can verify Harvest Batch Passport
	passportRes := doJSONRequest(t, router, http.MethodGet, "/api/cropland/harvests/"+harvestBody.Harvest.ID+"/passport", tokens[httpBuyerID], "", "")
	if passportRes.Code != http.StatusOK || !strings.Contains(passportRes.Body.String(), `"RJ-BATCH-01"`) {
		t.Fatalf("GET harvest passport = %d body=%s", passportRes.Code, passportRes.Body.String())
	}
}

func TestCroplandPlotDocumentUploadAutoApprovalAndSecurity(t *testing.T) {
	router, tokens := setupTestServer()

	// Register a pending plot as landowner
	createPlotRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots", tokens[httpOwnerID], testOrigin, `{
		"regionId":"`+httpRegionID+`",
		"title":"Mihintale Document Plot",
		"parcelReference":"ANP-DOC-88",
		"deedReference":"LR-DOC-88",
		"locationAddress":"Mihintale, Anuradhapura",
		"extent":3.5,
		"extentUnit":"acres",
		"soilType":"loamy",
		"irrigationSource":"canal",
		"leaseRateLkr":75000,
		"minLeaseMonths":4,
		"maxLeaseMonths":12
	}`)
	if createPlotRes.Code != http.StatusCreated {
		t.Fatalf("POST /api/cropland/plots = %d body=%s", createPlotRes.Code, createPlotRes.Body.String())
	}
	var created struct {
		Plot domain.LandPlot `json:"plot"`
	}
	_ = json.Unmarshal(createPlotRes.Body.Bytes(), &created)
	plotID := created.Plot.ID

	validPDFDataURL := "data:application/pdf;base64," + base64.StdEncoding.EncodeToString([]byte("%PDF-1.4 Title Deed Scan"))
	validBody := fmt.Sprintf(`{"documentType":"title_deed","fileName":"title-deed.pdf","mimeType":"application/pdf","fileDataUrl":%q}`, validPDFDataURL)

	// 1. Unauthenticated caller -> 401
	if res := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots/"+plotID+"/documents", "", testOrigin, validBody); res.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated upload = %d; want 401", res.Code)
	}

	// 2. Bad origin -> 403
	if res := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots/"+plotID+"/documents", tokens[httpOwnerID], "https://evil.example", validBody); res.Code != http.StatusForbidden {
		t.Fatalf("bad origin upload = %d; want 403", res.Code)
	}

	// 3. Non-landowner (farmer) -> 403
	if res := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots/"+plotID+"/documents", tokens[httpFarmerID], testOrigin, validBody); res.Code != http.StatusForbidden {
		t.Fatalf("farmer upload = %d; want 403", res.Code)
	}

	// 4. Unsupported MIME type -> 400
	badMime := `{"documentType":"title_deed","fileName":"notes.txt","mimeType":"text/plain","fileDataUrl":"data:text/plain;base64,aGVsbG8="}`
	if res := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots/"+plotID+"/documents", tokens[httpOwnerID], testOrigin, badMime); res.Code != http.StatusBadRequest {
		t.Fatalf("unsupported mime upload = %d; want 400 body=%s", res.Code, res.Body.String())
	}

	// 5. Oversized payload (> 5 MB decoded) -> 400 or 413
	hugeDataURL := "data:application/pdf;base64," + base64.StdEncoding.EncodeToString(make([]byte, domain.MaxLandDocumentBytes+1024))
	hugeBody := fmt.Sprintf(`{"documentType":"survey_plan","fileName":"huge.pdf","mimeType":"application/pdf","fileDataUrl":%q}`, hugeDataURL)
	if res := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots/"+plotID+"/documents", tokens[httpOwnerID], testOrigin, hugeBody); res.Code != http.StatusBadRequest && res.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized upload = %d; want 400 or 413", res.Code)
	}

	// 6. Valid landowner document upload -> 200 and dual-verified
	uploadRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots/"+plotID+"/documents", tokens[httpOwnerID], testOrigin, validBody)
	if uploadRes.Code != http.StatusOK {
		t.Fatalf("valid document upload = %d; want 200 body=%s", uploadRes.Code, uploadRes.Body.String())
	}
	var verified struct {
		Plot domain.LandPlot `json:"plot"`
	}
	_ = json.Unmarshal(uploadRes.Body.Bytes(), &verified)
	if verified.Plot.OwnershipStatus != "verified" || verified.Plot.SuitabilityStatus != "approved" || verified.Plot.VerificationStatus != "verified" {
		t.Fatalf("expected dual-verified plot, got ownership=%q suitability=%q verification=%q",
			verified.Plot.OwnershipStatus, verified.Plot.SuitabilityStatus, verified.Plot.VerificationStatus)
	}

	// 7. Verified plot can now be published for lease immediately
	publishRes := doJSONRequest(t, router, http.MethodPost, "/api/cropland/plots/"+plotID+"/availability", tokens[httpOwnerID], testOrigin, `{
		"available":true,"leaseRateLkr":75000,"minLeaseMonths":4,"maxLeaseMonths":12
	}`)
	if publishRes.Code != http.StatusOK {
		t.Fatalf("publish after document verification = %d; want 200 body=%s", publishRes.Code, publishRes.Body.String())
	}

	// 8. Owner can edit plot details via PATCH /api/cropland/plots/{plotId}
	patchRes := doJSONRequest(t, router, http.MethodPatch, "/api/cropland/plots/"+plotID, tokens[httpOwnerID], testOrigin, `{
		"regionId":"`+httpRegionID+`",
		"title":"Mihintale Edited Plot",
		"addressLine1":"No. 8, Main Canal Road",
		"addressCity":"Anuradhapura",
		"extent":4.0,
		"extentUnit":"acres",
		"soilType":"clay",
		"irrigationSource":"reservoir",
		"leaseRateLkr":82000,
		"minLeaseMonths":4,
		"maxLeaseMonths":18
	}`)
	if patchRes.Code != http.StatusOK || !strings.Contains(patchRes.Body.String(), `"Mihintale Edited Plot"`) {
		t.Fatalf("PATCH /api/cropland/plots/{id} = %d; want 200 body=%s", patchRes.Code, patchRes.Body.String())
	}
}
