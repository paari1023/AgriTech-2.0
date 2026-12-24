package http_test

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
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
	paymenthttp "github.com/paari1023/AgriTech/backend/internal/modules/payment/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/payment/domain"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type stubPayIdentityRepo struct{ sessions map[string]string }

func (s *stubPayIdentityRepo) IsPhoneRegistered(context.Context, string) (bool, error) {
	return false, nil
}
func (s *stubPayIdentityRepo) CreateFirebaseChallenge(context.Context, string, string, string, []byte, bool) error {
	return nil
}
func (s *stubPayIdentityRepo) RegisterWithChallenge(context.Context, []byte, string, string, []identitydomain.Role, []byte) (identityports.RegistrationSession, error) {
	return identityports.RegistrationSession{}, nil
}
func (s *stubPayIdentityRepo) FindPasswordCredential(context.Context, string) (identityports.PasswordCredential, error) {
	return identityports.PasswordCredential{}, identityports.ErrInvalidCredentials
}
func (s *stubPayIdentityRepo) CreateSession(context.Context, string, int64, []byte) (time.Time, error) {
	return time.Now().Add(time.Hour), nil
}
func (s *stubPayIdentityRepo) LookupSession(_ context.Context, hash []byte) (string, time.Time, error) {
	if uid, ok := s.sessions[string(hash)]; ok {
		return uid, time.Now().Add(time.Hour), nil
	}
	return "", time.Time{}, identityports.ErrInvalidSession
}
func (s *stubPayIdentityRepo) RotateSession(context.Context, []byte, []byte) (time.Time, error) {
	return time.Now().Add(time.Hour), nil
}
func (s *stubPayIdentityRepo) RevokeSession(context.Context, []byte) error { return nil }
func (s *stubPayIdentityRepo) CompletePasswordRecovery(context.Context, []byte, string) (bool, error) {
	return false, nil
}

type stubPayProfileRepo struct {
	profiles map[string]identitydomain.Profile
}

func (s *stubPayProfileRepo) GetProfile(_ context.Context, id string) (identitydomain.Profile, error) {
	if p, ok := s.profiles[id]; ok {
		return p, nil
	}
	return identitydomain.Profile{}, identitydomain.ErrAccountUnavailable
}

type stubAuditorLedgerRepo struct{}

func (stubAuditorLedgerRepo) ListLedgerTransactions(context.Context, string, ports.AuditorTransactionFilter) ([]domain.AuditorLedgerTransaction, int, error) {
	return []domain.AuditorLedgerTransaction{
		{
			ID:            "tx-100",
			PayerID:       "buyer-1",
			PayeeID:       "seller-1",
			Amount:        18500,
			Currency:      "LKR",
			Status:        "settled",
			PaymentMethod: "card",
			ReferenceType: "harvest_order",
			ReferenceID:   "ord-1",
			ReceiptNumber: "RCP-2026-001",
			Timestamp:     time.Now().UTC(),
		},
	}, 1, nil
}

func (stubAuditorLedgerRepo) GetLedgerSummary(context.Context, string) (sharedports.PaymentLedgerSummary, error) {
	return sharedports.PaymentLedgerSummary{TotalTransactions: 1, SettledVolumeLKR: 18500}, nil
}

func TestAuditorPaymentLedgerIsReadOnlyAndRoleProtected(t *testing.T) {
	audToken := base64.RawURLEncoding.EncodeToString([]byte("aud-ledger-token-1234567890abcde"))
	buyerToken := base64.RawURLEncoding.EncodeToString([]byte("buy-ledger-token-1234567890abcde"))
	audHash := sha256.Sum256([]byte(audToken))
	buyerHash := sha256.Sum256([]byte(buyerToken))

	idRepo := &stubPayIdentityRepo{
		sessions: map[string]string{
			string(audHash[:]):   "aud-1",
			string(buyerHash[:]): "buyer-1",
		},
	}
	profRepo := &stubPayProfileRepo{
		profiles: map[string]identitydomain.Profile{
			"aud-1": {
				ID:          "aud-1",
				DisplayName: "Gov Auditor",
				Status:      "active",
				Roles:       []string{"auditor"},
				Permissions: []string{"records.read"},
			},
			"buyer-1": {
				ID:          "buyer-1",
				DisplayName: "Buyer",
				Status:      "active",
				Roles:       []string{"buyer"},
				Permissions: []string{"buyer.payment.read"},
			},
		},
	}
	authSvc := identityapp.New(nil, idRepo, profRepo, identityapp.DevelopmentRoleAuthorization{})
	idHandler := identityhttp.NewHandler(authSvc, config.Config{AppOrigin: "http://localhost:3000"}, slog.New(slog.NewTextHandler(io.Discard, nil)))

	svc := application.NewAuditorLedgerService(stubAuditorLedgerRepo{}, nil)
	handler := paymenthttp.NewAuditorHandler(svc, nil)

	mux := http.NewServeMux()
	handler.Register(mux, idHandler)

	// 1. Buyer is forbidden from platform-wide auditor transaction ledger
	buyerReq := httptest.NewRequest(http.MethodGet, "/api/v1/payment/transactions", nil)
	buyerReq.Header.Set("Authorization", "Bearer "+buyerToken)
	buyerRec := httptest.NewRecorder()
	mux.ServeHTTP(buyerRec, buyerReq)
	if buyerRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for buyer on /api/v1/payment/transactions, got %d", buyerRec.Code)
	}

	// 2. Auditor reads paginated ledger transactions
	audReq := httptest.NewRequest(http.MethodGet, "/api/v1/payment/transactions?page=1&limit=20", nil)
	audReq.Header.Set("Authorization", "Bearer "+audToken)
	audRec := httptest.NewRecorder()
	mux.ServeHTTP(audRec, audReq)
	if audRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for auditor on /api/v1/payment/transactions, got %d", audRec.Code)
	}

	// 3. POST / PATCH / DELETE are not allowed (405 Method Not Allowed)
	for _, method := range []string{http.MethodPost, http.MethodPatch, http.MethodDelete} {
		mutReq := httptest.NewRequest(method, "/api/v1/payment/transactions", nil)
		mutReq.Header.Set("Authorization", "Bearer "+audToken)
		mutRec := httptest.NewRecorder()
		mux.ServeHTTP(mutRec, mutReq)
		if mutRec.Code != http.StatusMethodNotAllowed {
			t.Fatalf("expected 405 for %s /api/v1/payment/transactions, got %d", method, mutRec.Code)
		}
	}
}
