package email

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/config"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
)

const (
	defaultFirebaseSendOobURL    = "https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode"
	maxFirebaseEmailResponseSize = 16 << 10
)

type FirebaseEmailLinkSender struct {
	apiKey   string
	endpoint string
	client   *http.Client
}

func NewFirebaseEmailLinkSender(cfg config.Config) *FirebaseEmailLinkSender {
	return &FirebaseEmailLinkSender{
		apiKey:   strings.TrimSpace(cfg.FirebaseWebAPIKey),
		endpoint: defaultFirebaseSendOobURL,
		client: &http.Client{
			Timeout:       10 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
	}
}

// NewInvitationSender selects the invitation delivery adapter according to INVITATION_DELIVERY_MODE:
//   - "smtp": SMTP only (fallback disabled)
//   - "firebase_email_link": Firebase Authentication Email Link only
//   - "auto" (default): SMTP when configured, otherwise Firebase Email Link when configured
func NewInvitationSender(cfg config.Config) ports.EmailSender {
	smtpSender := NewSMTPSender(cfg)
	firebaseSender := NewFirebaseEmailLinkSender(cfg)
	switch strings.ToLower(strings.TrimSpace(cfg.InvitationDeliveryMode)) {
	case ports.DeliveryChannelSMTP:
		return smtpSender
	case ports.DeliveryChannelFirebaseEmailLink:
		return firebaseSender
	default:
		if smtpSender.Configured() {
			return smtpSender
		}
		if firebaseSender.Configured() {
			return firebaseSender
		}
		return smtpSender
	}
}

func (s *FirebaseEmailLinkSender) Configured() bool {
	return s.apiKey != ""
}

func (s *FirebaseEmailLinkSender) Channel() string {
	return ports.DeliveryChannelFirebaseEmailLink
}

func (s *FirebaseEmailLinkSender) RequiresEmailVerification() bool {
	return true
}

func (s *FirebaseEmailLinkSender) SendInvitation(ctx context.Context, msg ports.InvitationEmail) error {
	if !s.Configured() {
		return errors.New("firebase email-link delivery is not configured")
	}
	to := strings.TrimSpace(msg.To)
	if to == "" || strings.ContainsAny(to, "\r\n") {
		return errors.New("invalid invitation email recipient")
	}
	parsedContinue, err := url.ParseRequestURI(strings.TrimSpace(msg.OnboardingURL))
	if err != nil || (parsedContinue.Scheme != "http" && parsedContinue.Scheme != "https") || parsedContinue.Host == "" {
		return errors.New("invalid invitation onboarding URL")
	}

	payload, err := json.Marshal(struct {
		RequestType      string `json:"requestType"`
		Email            string `json:"email"`
		ContinueURL      string `json:"continueUrl"`
		CanHandleCodeApp bool   `json:"canHandleCodeInApp"`
	}{
		RequestType:      "EMAIL_SIGNIN",
		Email:            to,
		ContinueURL:      msg.OnboardingURL,
		CanHandleCodeApp: true,
	})
	if err != nil {
		return errors.New("could not encode firebase email-link request")
	}

	endpointURL, err := url.Parse(s.endpoint)
	if err != nil {
		return fmt.Errorf("%w: invalid firebase endpoint", ports.ErrEmailProviderUnavailable)
	}
	query := endpointURL.Query()
	query.Set("key", s.apiKey)
	endpointURL.RawQuery = query.Encode()

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpointURL.String(), bytes.NewReader(payload))
	if err != nil {
		return fmt.Errorf("%w: could not prepare firebase email-link request", ports.ErrEmailProviderUnavailable)
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := s.client.Do(req)
	if err != nil {
		// Never wrap raw url.Error directly because it embeds the query string containing the API key.
		return fmt.Errorf("%w: could not reach firebase email-link service", ports.ErrEmailProviderUnavailable)
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(io.LimitReader(resp.Body, maxFirebaseEmailResponseSize))
	if resp.StatusCode == http.StatusOK {
		return nil
	}

	code := parseFirebaseErrorCode(body)
	if resp.StatusCode == http.StatusTooManyRequests ||
		code == "QUOTA_EXCEEDED" ||
		code == "TOO_MANY_ATTEMPTS_TRY_LATER" {
		return ports.ErrEmailQuotaExceeded
	}
	if code != "" {
		return fmt.Errorf("%w: firebase email-link rejected (%s)", ports.ErrEmailProviderUnavailable, code)
	}
	return fmt.Errorf("%w: firebase email-link failed with status %d", ports.ErrEmailProviderUnavailable, resp.StatusCode)
}

func parseFirebaseErrorCode(body []byte) string {
	var parsed struct {
		Error struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return ""
	}
	raw := strings.TrimSpace(parsed.Error.Message)
	if raw == "" {
		return ""
	}
	// Identity Toolkit messages are structured like "QUOTA_EXCEEDED" or "OPERATION_NOT_ALLOWED : details".
	head, _, _ := strings.Cut(raw, ":")
	head = strings.TrimSpace(head)
	switch head {
	case "QUOTA_EXCEEDED",
		"TOO_MANY_ATTEMPTS_TRY_LATER",
		"OPERATION_NOT_ALLOWED",
		"UNAUTHORIZED_DOMAIN",
		"INVALID_CONTINUE_URI",
		"MISSING_CONTINUE_URI",
		"INVALID_EMAIL",
		"API_KEY_INVALID":
		return head
	default:
		return ""
	}
}

var _ ports.EmailSender = (*FirebaseEmailLinkSender)(nil)
