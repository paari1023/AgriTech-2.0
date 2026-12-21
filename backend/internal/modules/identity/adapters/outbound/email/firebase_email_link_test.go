package email

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/config"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
)

func TestFirebaseEmailLinkSenderDispatchesValidOobRequest(t *testing.T) {
	const testKey = "AIzaSyTestSecretKeyNeverLog"
	const rawToken = "super-secret-invitation-token-12345"

	var gotKey string
	var gotBody struct {
		RequestType      string `json:"requestType"`
		Email            string `json:"email"`
		ContinueURL      string `json:"continueUrl"`
		CanHandleCodeApp bool   `json:"canHandleCodeInApp"`
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotKey = r.URL.Query().Get("key")
		if err := json.NewDecoder(r.Body).Decode(&gotBody); err != nil {
			t.Errorf("decode request body: %v", err)
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"email":"admin@bank.example"}`))
	}))
	defer server.Close()

	sender := NewFirebaseEmailLinkSender(config.Config{FirebaseWebAPIKey: testKey})
	sender.endpoint = server.URL

	err := sender.SendInvitation(context.Background(), ports.InvitationEmail{
		To:            "admin@bank.example",
		RoleCode:      "department_admin",
		SectorName:    "Banking",
		OnboardingURL: "http://localhost:3000/invite/accept?token=" + rawToken,
		ExpiresAt:     time.Now().Add(48 * time.Hour),
	})
	if err != nil {
		t.Fatalf("SendInvitation() error = %v", err)
	}
	if gotKey != testKey {
		t.Fatalf("query key = %q; want %q", gotKey, testKey)
	}
	if gotBody.RequestType != "EMAIL_SIGNIN" || gotBody.Email != "admin@bank.example" ||
		!strings.Contains(gotBody.ContinueURL, "/invite/accept?token="+rawToken) || !gotBody.CanHandleCodeApp {
		t.Fatalf("unexpected sendOobCode payload: %#v", gotBody)
	}
}

func TestFirebaseEmailLinkSenderMapsQuotaAndRedactsSecretsInErrors(t *testing.T) {
	const testKey = "AIzaSyLeakCheckKey987654"
	const rawToken = "raw-token-must-never-leak-abcdef"

	cases := []struct {
		name    string
		status  int
		body    string
		wantErr error
	}{
		{
			name:    "spark quota exceeded",
			status:  http.StatusBadRequest,
			body:    `{"error":{"code":400,"message":"QUOTA_EXCEEDED : Exceeded quota."}}`,
			wantErr: ports.ErrEmailQuotaExceeded,
		},
		{
			name:    "too many attempts",
			status:  http.StatusTooManyRequests,
			body:    `{"error":{"code":429,"message":"TOO_MANY_ATTEMPTS_TRY_LATER"}}`,
			wantErr: ports.ErrEmailQuotaExceeded,
		},
		{
			name:    "unauthorized domain",
			status:  http.StatusBadRequest,
			body:    `{"error":{"code":400,"message":"UNAUTHORIZED_DOMAIN : Domain not whitelisted: http://localhost:3000/invite/accept?token=` + rawToken + `"}}`,
			wantErr: ports.ErrEmailProviderUnavailable,
		},
		{
			name:    "provider 500",
			status:  http.StatusInternalServerError,
			body:    `internal error containing ` + rawToken + ` and ` + testKey,
			wantErr: ports.ErrEmailProviderUnavailable,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.body))
			}))
			defer server.Close()

			sender := NewFirebaseEmailLinkSender(config.Config{FirebaseWebAPIKey: testKey})
			sender.endpoint = server.URL

			err := sender.SendInvitation(context.Background(), ports.InvitationEmail{
				To:            "admin@bank.example",
				OnboardingURL: "http://localhost:3000/invite/accept?token=" + rawToken,
			})
			if !errors.Is(err, tc.wantErr) {
				t.Fatalf("SendInvitation() error = %v; want %v", err, tc.wantErr)
			}
			msg := err.Error()
			if strings.Contains(msg, testKey) || strings.Contains(msg, rawToken) {
				t.Fatalf("error leaked secret material: %q", msg)
			}
		})
	}
}

func TestFirebaseEmailLinkSenderDoesNotLeakAPIKeyOnNetworkError(t *testing.T) {
	const testKey = "AIzaSyNetworkErrorKey12345"
	const rawToken = "raw-token-network-error-999"

	sender := NewFirebaseEmailLinkSender(config.Config{FirebaseWebAPIKey: testKey})
	sender.endpoint = "http://127.0.0.1:1/accounts:sendOobCode"

	err := sender.SendInvitation(context.Background(), ports.InvitationEmail{
		To:            "admin@bank.example",
		OnboardingURL: "http://localhost:3000/invite/accept?token=" + rawToken,
	})
	if !errors.Is(err, ports.ErrEmailProviderUnavailable) {
		t.Fatalf("SendInvitation() error = %v; want ErrEmailProviderUnavailable", err)
	}
	if strings.Contains(err.Error(), testKey) || strings.Contains(err.Error(), rawToken) {
		t.Fatalf("network error leaked API key or raw token: %q", err.Error())
	}
}

func TestNewInvitationSenderSelectionModes(t *testing.T) {
	t.Run("auto prefers SMTP when configured", func(t *testing.T) {
		s := NewInvitationSender(config.Config{
			InvitationDeliveryMode: "auto",
			SMTPHost:               "smtp.example.com",
			SMTPFrom:               "no-reply@agritech.example",
			FirebaseWebAPIKey:      "AIzaTest",
		})
		if s.Channel() != ports.DeliveryChannelSMTP || !s.Configured() || s.RequiresEmailVerification() {
			t.Fatalf("got channel=%q configured=%v reqVerify=%v; want smtp", s.Channel(), s.Configured(), s.RequiresEmailVerification())
		}
	})

	t.Run("auto falls back to Firebase Email Link when SMTP unconfigured", func(t *testing.T) {
		s := NewInvitationSender(config.Config{
			InvitationDeliveryMode: "auto",
			FirebaseWebAPIKey:      "AIzaTest",
		})
		if s.Channel() != ports.DeliveryChannelFirebaseEmailLink || !s.Configured() || !s.RequiresEmailVerification() {
			t.Fatalf("got channel=%q configured=%v reqVerify=%v; want firebase_email_link", s.Channel(), s.Configured(), s.RequiresEmailVerification())
		}
	})

	t.Run("firebase_email_link forces Firebase even when SMTP is configured", func(t *testing.T) {
		s := NewInvitationSender(config.Config{
			InvitationDeliveryMode: "firebase_email_link",
			SMTPHost:               "smtp.example.com",
			SMTPFrom:               "no-reply@agritech.example",
			FirebaseWebAPIKey:      "AIzaTest",
		})
		if s.Channel() != ports.DeliveryChannelFirebaseEmailLink || !s.Configured() || !s.RequiresEmailVerification() {
			t.Fatalf("got channel=%q configured=%v reqVerify=%v; want firebase_email_link", s.Channel(), s.Configured(), s.RequiresEmailVerification())
		}
	})

	t.Run("smtp forces SMTP even when Firebase is configured", func(t *testing.T) {
		s := NewInvitationSender(config.Config{
			InvitationDeliveryMode: "smtp",
			FirebaseWebAPIKey:      "AIzaTest",
		})
		if s.Channel() != ports.DeliveryChannelSMTP || s.Configured() {
			t.Fatalf("got channel=%q configured=%v; want unconfigured smtp", s.Channel(), s.Configured())
		}
	})
}
