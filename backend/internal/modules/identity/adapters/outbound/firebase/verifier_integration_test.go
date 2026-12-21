package firebase

import (
	"context"
	"os"
	"strings"
	"testing"
)

// TestLiveVerifyEmailLinkIDToken verifies a real Firebase Email Link ID token
// against Google's live signing certificates and reports the exact
// firebase.sign_in_provider claim emitted by the configured Firebase project.
//
// Run manually after enabling Email Link in Firebase Console:
//
//	FIREBASE_PROJECT_ID=agritech-area35 \
//	FIREBASE_EMAIL_LINK_INTEGRATION_TOKEN="<fresh-id-token-from-signInWithEmailLink>" \
//	go test -v ./internal/modules/identity/adapters/outbound/firebase -run TestLiveVerifyEmailLinkIDToken
//
// Never commit or log the raw ID token.
func TestLiveVerifyEmailLinkIDToken(t *testing.T) {
	rawToken := strings.TrimSpace(os.Getenv("FIREBASE_EMAIL_LINK_INTEGRATION_TOKEN"))
	if rawToken == "" {
		t.Skip("set FIREBASE_EMAIL_LINK_INTEGRATION_TOKEN to run live Firebase Email Link claim verification")
	}
	projectID := strings.TrimSpace(os.Getenv("FIREBASE_PROJECT_ID"))
	if projectID == "" {
		projectID = "agritech-area35"
	}

	verifier, err := NewVerifier(projectID)
	if err != nil {
		t.Fatalf("NewVerifier(%q) error = %v", projectID, err)
	}
	identity, err := verifier.VerifyEmailLinkIDToken(context.Background(), rawToken)
	if err != nil {
		t.Fatalf("VerifyEmailLinkIDToken() error = %v", err)
	}
	if !identity.EmailVerified || identity.Email == "" {
		t.Fatalf("expected verified email identity, got email_verified=%v", identity.EmailVerified)
	}
	// Report only non-secret claim metadata so operators can confirm the exact
	// firebase.sign_in_provider string emitted by this Firebase project.
	t.Logf("verified live Firebase email-link token: sign_in_provider=%q email_verified=%v", identity.SignInProvider, identity.EmailVerified)
}
