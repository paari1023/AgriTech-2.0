package http_test

import (
	"bytes"
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/config"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	identityapp "github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	identityports "github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	identitydomain "github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	markethttp "github.com/paari1023/AgriTech/backend/internal/modules/market/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type stubCAIdentityRepo struct{ sessions map[string]string }

func (s *stubCAIdentityRepo) IsPhoneRegistered(context.Context, string) (bool, error) {
	return false, nil
}
func (s *stubCAIdentityRepo) CreateFirebaseChallenge(context.Context, string, string, string, []byte, bool) error {
	return nil
}
func (s *stubCAIdentityRepo) RegisterWithChallenge(context.Context, []byte, string, string, []identitydomain.Role, []byte) (identityports.RegistrationSession, error) {
	return identityports.RegistrationSession{}, nil
}
func (s *stubCAIdentityRepo) FindPasswordCredential(context.Context, string) (identityports.PasswordCredential, error) {
	return identityports.PasswordCredential{}, identityports.ErrInvalidCredentials
}
func (s *stubCAIdentityRepo) CreateSession(context.Context, string, int64, []byte) (time.Time, error) {
	return time.Now().Add(time.Hour), nil
}
func (s *stubCAIdentityRepo) LookupSession(_ context.Context, hash []byte) (string, time.Time, error) {
	if uid, ok := s.sessions[string(hash)]; ok {
		return uid, time.Now().Add(time.Hour), nil
	}
	return "", time.Time{}, identityports.ErrInvalidSession
}
func (s *stubCAIdentityRepo) RotateSession(context.Context, []byte, []byte) (time.Time, error) {
	return time.Now().Add(time.Hour), nil
}
func (s *stubCAIdentityRepo) RevokeSession(context.Context, []byte) error { return nil }
func (s *stubCAIdentityRepo) CompletePasswordRecovery(context.Context, []byte, string) (bool, error) {
	return false, nil
}

type stubCAProfileRepo struct {
	profiles map[string]identitydomain.Profile
}

func (s *stubCAProfileRepo) GetProfile(_ context.Context, id string) (identitydomain.Profile, error) {
	if p, ok := s.profiles[id]; ok {
		return p, nil
	}
	return identitydomain.Profile{}, identitydomain.ErrAccountUnavailable
}

type stubCAMarketRepo struct {
	created []domain.CreatePriceRecordInput
}

func (s *stubCAMarketRepo) ListPriceRecords(_ context.Context, _ string, _ ports.PriceRecordFilter) ([]domain.RegulatedPriceRecord, int, error) {
	return []domain.RegulatedPriceRecord{
		{ID: "pr-1", CropType: "Red Onion", Region: "Dambulla", FairPrice: 320, EffectiveFrom: time.Now().UTC()},
	}, 1, nil
}

func (s *stubCAMarketRepo) CreatePriceRecord(_ context.Context, officerID string, input domain.CreatePriceRecordInput) (domain.RegulatedPriceRecord, error) {
	s.created = append(s.created, input)
	return domain.RegulatedPriceRecord{
		ID:             "pr-2",
		CropType:       input.CropType,
		Region:         input.Region,
		FairPrice:      input.FairPrice,
		EffectiveFrom:  time.Now().UTC(),
		IsOverridden:   input.IsOverridden,
		OverridePrice:  input.OverridePrice,
		OverrideReason: input.OverrideReason,
		OverriddenBy:   officerID,
	}, nil
}

func (s *stubCAMarketRepo) UpdatePriceRecord(_ context.Context, officerID string, input domain.UpdatePriceRecordInput) (domain.RegulatedPriceRecord, error) {
	return domain.RegulatedPriceRecord{
		ID:             input.ID,
		CropType:       "Red Onion",
		FairPrice:      input.FairPrice,
		EffectiveFrom:  time.Now().UTC(),
		IsOverridden:   input.IsOverridden,
		OverridePrice:  input.OverridePrice,
		OverrideReason: input.OverrideReason,
		OverriddenBy:   officerID,
	}, nil
}

func (s *stubCAMarketRepo) CountPriceRecordsSummary(context.Context, string) (sharedports.MarketPriceSummary, error) {
	return sharedports.MarketPriceSummary{TotalPriceRecords: 4, ActivePriceOverrides: 1}, nil
}

func TestConsumerAffairsPriceRecordHandler(t *testing.T) {
	caToken := makeTestToken(21)
	auditorToken := makeTestToken(22)

	idRepo := &stubCAIdentityRepo{
		sessions: map[string]string{
			sha256String(caToken):      "ca-1",
			sha256String(auditorToken): "aud-1",
		},
	}
	profRepo := &stubCAProfileRepo{
		profiles: map[string]identitydomain.Profile{
			"ca-1": {
				ID:          "ca-1",
				DisplayName: "CA Officer",
				Status:      "active",
				Roles:       []string{"consumer_affairs_officer"},
				Permissions: []string{"records.read", "records.update", "requests.review"},
			},
			"aud-1": {
				ID:          "aud-1",
				DisplayName: "Auditor",
				Status:      "active",
				Roles:       []string{"auditor"},
				Permissions: []string{"records.read"},
			},
		},
	}
	authSvc := identityapp.New(nil, idRepo, profRepo, identityapp.DevelopmentRoleAuthorization{})
	idHandler := identityhttp.NewHandler(authSvc, config.Config{AppOrigin: "http://localhost:3000"}, slog.New(slog.NewTextHandler(io.Discard, nil)))

	repo := &stubCAMarketRepo{}
	svc := application.NewConsumerAffairsService(repo, nil, nil)
	handler := markethttp.NewConsumerAffairsHandler(svc, nil)

	mux := http.NewServeMux()
	handler.Register(mux, idHandler, "http://localhost:3000")

	// 1. Auditor cannot mutate market price records
	forbidReq := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/market/price-records",
		bytes.NewBufferString(`{"cropType":"Tomato","fairPrice":200,"isOverridden":false}`),
	)
	forbidReq.Header.Set("Authorization", "Bearer "+auditorToken)
	forbidReq.Header.Set("Origin", "http://localhost:3000")
	forbidRec := httptest.NewRecorder()
	mux.ServeHTTP(forbidRec, forbidReq)
	if forbidRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for auditor on POST price-records, got %d", forbidRec.Code)
	}

	// 2. Override without reason returns 400 Bad Request
	invalidReq := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/market/price-records",
		bytes.NewBufferString(`{"cropType":"Tomato","fairPrice":250,"isOverridden":true,"overridePrice":220,"overrideReason":""}`),
	)
	invalidReq.Header.Set("Authorization", "Bearer "+caToken)
	invalidReq.Header.Set("Origin", "http://localhost:3000")
	invalidRec := httptest.NewRecorder()
	mux.ServeHTTP(invalidRec, invalidReq)
	if invalidRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when overrideReason is missing, got %d", invalidRec.Code)
	}

	// 3. Valid regulated override succeeds with 201 Created
	validReq := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/market/price-records",
		bytes.NewBufferString(`{"cropType":"Tomato","region":"Dambulla","fairPrice":250,"isOverridden":true,"overridePrice":220,"overrideReason":"Gazette 2026/12 price ceiling"}`),
	)
	validReq.Header.Set("Authorization", "Bearer "+caToken)
	validReq.Header.Set("Origin", "http://localhost:3000")
	validRec := httptest.NewRecorder()
	mux.ServeHTTP(validRec, validReq)
	if validRec.Code != http.StatusCreated {
		t.Fatalf("expected 201 creating price record, got %d: %s", validRec.Code, validRec.Body.String())
	}
	if len(repo.created) != 1 || !repo.created[0].IsOverridden {
		t.Fatalf("expected created override record, got %+v", repo.created)
	}
}
