package firebase

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
)

const testFirebaseProjectID = "agritech-test"
const testFirebaseUID = "firebase-user-123"
const testFirebasePhone = "+94771234567"

func TestVerifyIDTokenChecksClaimsAndUsesCachedPublicCertificates(t *testing.T) {
	key := newTestRSAKey(t)
	certificate := newTestCertificate(t, key)
	var requests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		requests.Add(1)
		w.Header().Set("Cache-Control", "public, max-age=3600")
		_ = json.NewEncoder(w).Encode(map[string]string{"test-key": certificate})
	}))
	defer server.Close()

	verifier := newTestVerifier(t, server.URL)
	authTime := time.Now().Add(-time.Minute).Truncate(time.Second)
	token := signFirebaseToken(t, key, "test-key", validFirebaseClaims(authTime))

	for i := 0; i < 2; i++ {
		identity, err := verifier.VerifyIDToken(context.Background(), token)
		if err != nil {
			t.Fatalf("VerifyIDToken() error = %v", err)
		}
		if identity.UID != testFirebaseUID || identity.Phone != testFirebasePhone || !identity.AuthTime.Equal(authTime) {
			t.Fatalf("VerifyIDToken() = %#v; want UID, normalized phone, and auth time", identity)
		}
	}
	if requests.Load() != 1 {
		t.Fatalf("certificate requests = %d; want one cached request", requests.Load())
	}
}

func TestVerifyIDTokenRefreshesCertificatesAfterKeyRotation(t *testing.T) {
	firstKey := newTestRSAKey(t)
	secondKey := newTestRSAKey(t)
	certificates := atomic.Value{}
	certificates.Store(map[string]string{"first-key": newTestCertificate(t, firstKey)})
	var requests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		requests.Add(1)
		w.Header().Set("Cache-Control", "public, max-age=3600")
		_ = json.NewEncoder(w).Encode(certificates.Load().(map[string]string))
	}))
	defer server.Close()

	verifier := newTestVerifier(t, server.URL)
	firstToken := signFirebaseToken(t, firstKey, "first-key", validFirebaseClaims(time.Now().Add(-time.Minute)))
	if _, err := verifier.VerifyIDToken(context.Background(), firstToken); err != nil {
		t.Fatalf("initial VerifyIDToken() error = %v", err)
	}

	certificates.Store(map[string]string{"second-key": newTestCertificate(t, secondKey)})
	verifier.mu.Lock()
	verifier.keyFetched = time.Now().Add(-unknownKeyRefreshInterval - time.Second)
	verifier.mu.Unlock()
	secondToken := signFirebaseToken(t, secondKey, "second-key", validFirebaseClaims(time.Now().Add(-time.Minute)))
	if _, err := verifier.VerifyIDToken(context.Background(), secondToken); err != nil {
		t.Fatalf("VerifyIDToken() after key rotation error = %v", err)
	}
	if requests.Load() != 2 {
		t.Fatalf("certificate requests = %d; want two after key rotation", requests.Load())
	}
}

func TestVerifyIDTokenRejectsInvalidSignatureAndClaims(t *testing.T) {
	key := newTestRSAKey(t)
	otherKey := newTestRSAKey(t)
	certificate := newTestCertificate(t, key)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]string{"test-key": certificate})
	}))
	defer server.Close()
	verifier := newTestVerifier(t, server.URL)

	now := time.Now().Truncate(time.Second)
	valid := validFirebaseClaims(now.Add(-time.Minute))
	cases := []struct {
		name   string
		key    *rsa.PrivateKey
		kid    string
		claims jwt.MapClaims
	}{
		{name: "invalid signature", key: otherKey, kid: "test-key", claims: valid},
		{name: "wrong issuer", key: key, kid: "test-key", claims: withClaim(valid, "iss", "https://wrong.test")},
		{name: "wrong audience", key: key, kid: "test-key", claims: withClaim(valid, "aud", "another-project")},
		{name: "multiple audiences", key: key, kid: "test-key", claims: withClaim(valid, "aud", []string{testFirebaseProjectID, "another-project"})},
		{name: "expired", key: key, kid: "test-key", claims: withClaim(valid, "exp", now.Add(-time.Hour).Unix())},
		{name: "missing authentication time", key: key, kid: "test-key", claims: withoutClaim(valid, "auth_time")},
		{name: "future authentication time", key: key, kid: "test-key", claims: withClaim(valid, "auth_time", now.Add(10*time.Minute).Unix())},
		{name: "stale authentication time", key: key, kid: "test-key", claims: withClaim(valid, "auth_time", now.Add(-10*time.Minute).Unix())},
		{name: "wrong phone provider", key: key, kid: "test-key", claims: withFirebaseProvider(valid, "password")},
		{name: "missing phone number", key: key, kid: "test-key", claims: withoutClaim(valid, "phone_number")},
		{name: "unsupported phone number", key: key, kid: "test-key", claims: withClaim(valid, "phone_number", "+12025550123")},
		{name: "unknown key id", key: key, kid: "unknown-key", claims: valid},
	}
	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			token := signFirebaseToken(t, testCase.key, testCase.kid, testCase.claims)
			if _, err := verifier.VerifyIDToken(context.Background(), token); !errors.Is(err, ports.ErrInvalidFirebaseIDToken) {
				t.Fatalf("VerifyIDToken() error = %v; want invalid Firebase ID token", err)
			}
		})
	}
}

func TestVerifyIDTokenRejectsEmptyOrOversizedTokenBeforeNetwork(t *testing.T) {
	var requests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		requests.Add(1)
		_ = json.NewEncoder(w).Encode(map[string]string{})
	}))
	defer server.Close()
	verifier := newTestVerifier(t, server.URL)

	for _, rawToken := range []string{"", strings.Repeat("x", maxFirebaseIDTokenLength+1)} {
		if _, err := verifier.VerifyIDToken(context.Background(), rawToken); !errors.Is(err, ports.ErrInvalidFirebaseIDToken) {
			t.Errorf("VerifyIDToken() error = %v; want invalid token", err)
		}
	}
	if requests.Load() != 0 {
		t.Fatalf("invalid token caused %d certificate fetches", requests.Load())
	}
}

func TestVerifyIDTokenReportsSigningKeyProviderFailure(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "unavailable", http.StatusServiceUnavailable)
	}))
	defer server.Close()
	verifier := newTestVerifier(t, server.URL)
	token := signFirebaseToken(t, newTestRSAKey(t), "test-key", validFirebaseClaims(time.Now().Add(-time.Minute)))

	if _, err := verifier.VerifyIDToken(context.Background(), token); !errors.Is(err, ports.ErrProviderUnavailable) {
		t.Fatalf("VerifyIDToken() error = %v; want provider unavailable", err)
	}
}

func TestVerifyIDTokenRejectsOversizedSigningKeyDocument(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(strings.Repeat("x", maxCertificateDocumentSize+1)))
	}))
	defer server.Close()
	verifier := newTestVerifier(t, server.URL)
	token := signFirebaseToken(t, newTestRSAKey(t), "test-key", validFirebaseClaims(time.Now().Add(-time.Minute)))

	if _, err := verifier.VerifyIDToken(context.Background(), token); !errors.Is(err, ports.ErrProviderUnavailable) {
		t.Fatalf("VerifyIDToken() error = %v; want oversized provider document failure", err)
	}
}

func TestVerifierDoesNotFollowSigningCertificateRedirects(t *testing.T) {
	var redirected atomic.Int32
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		redirected.Add(1)
		_ = json.NewEncoder(w).Encode(map[string]string{})
	}))
	defer target.Close()
	source := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, target.URL, http.StatusFound)
	}))
	defer source.Close()

	verifier := newTestVerifier(t, source.URL)
	token := signFirebaseToken(t, newTestRSAKey(t), "test-key", validFirebaseClaims(time.Now().Add(-time.Minute)))
	if _, err := verifier.VerifyIDToken(context.Background(), token); !errors.Is(err, ports.ErrProviderUnavailable) {
		t.Fatalf("VerifyIDToken() error = %v; want redirect rejection", err)
	}
	if redirected.Load() != 0 {
		t.Fatalf("signing certificate redirect reached target %d times", redirected.Load())
	}
}

func TestNewVerifierRequiresProjectID(t *testing.T) {
	if _, err := NewVerifier(" "); err == nil {
		t.Fatal("NewVerifier() accepted an empty project ID")
	}
}

func TestVerifyEmailLinkIDTokenValidatesClaimsAndIsolatesPhoneAuth(t *testing.T) {
	key := newTestRSAKey(t)
	certificate := newTestCertificate(t, key)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Cache-Control", "public, max-age=3600")
		_ = json.NewEncoder(w).Encode(map[string]string{"test-key": certificate})
	}))
	defer server.Close()
	verifier := newTestVerifier(t, server.URL)

	now := time.Now().Truncate(time.Second)
	authTime := now.Add(-time.Minute)

	for _, provider := range []string{"emailLink", "password"} {
		claims := validEmailLinkClaims(authTime, provider)
		token := signFirebaseToken(t, key, "test-key", claims)

		identity, err := verifier.VerifyEmailLinkIDToken(context.Background(), token)
		if err != nil {
			t.Fatalf("VerifyEmailLinkIDToken(%q) error = %v", provider, err)
		}
		if identity.UID != testFirebaseUID || identity.Email != "admin@bank.example" || !identity.EmailVerified || identity.SignInProvider != provider {
			t.Fatalf("unexpected email identity: %#v", identity)
		}
		// Existing Phone OTP verifier MUST reject email-link tokens.
		if _, err := verifier.VerifyIDToken(context.Background(), token); !errors.Is(err, ports.ErrInvalidFirebaseIDToken) {
			t.Fatalf("VerifyIDToken() accepted email-link token (%q): err=%v", provider, err)
		}
	}

	// Pinning an exact provider after live verification rejects other providers.
	verifier.SetExpectedEmailSignInProvider("emailLink")
	if _, err := verifier.VerifyEmailLinkIDToken(context.Background(), signFirebaseToken(t, key, "test-key", validEmailLinkClaims(authTime, "password"))); !errors.Is(err, ports.ErrInvalidFirebaseIDToken) {
		t.Fatalf("pinned provider accepted mismatched provider: err=%v", err)
	}
	verifier.SetExpectedEmailSignInProvider("")

	invalidCases := []struct {
		name   string
		claims jwt.MapClaims
	}{
		{name: "unverified email", claims: withClaim(validEmailLinkClaims(authTime, "emailLink"), "email_verified", false)},
		{name: "missing email", claims: withoutClaim(validEmailLinkClaims(authTime, "emailLink"), "email")},
		{name: "malformed email", claims: withClaim(validEmailLinkClaims(authTime, "emailLink"), "email", "not-an-email")},
		{name: "phone provider rejected", claims: validEmailLinkClaims(authTime, "phone")},
		{name: "anonymous provider rejected", claims: validEmailLinkClaims(authTime, "anonymous")},
		{name: "google provider rejected", claims: validEmailLinkClaims(authTime, "google.com")},
		{name: "stale auth_time", claims: withClaim(validEmailLinkClaims(authTime, "emailLink"), "auth_time", now.Add(-10*time.Minute).Unix())},
	}
	for _, tc := range invalidCases {
		t.Run(tc.name, func(t *testing.T) {
			token := signFirebaseToken(t, key, "test-key", tc.claims)
			if _, err := verifier.VerifyEmailLinkIDToken(context.Background(), token); !errors.Is(err, ports.ErrInvalidFirebaseIDToken) {
				t.Fatalf("VerifyEmailLinkIDToken() error = %v; want ErrInvalidFirebaseIDToken", err)
			}
		})
	}
}

func validEmailLinkClaims(authTime time.Time, provider string) jwt.MapClaims {
	now := time.Now()
	return jwt.MapClaims{
		"iss":            "https://securetoken.google.com/" + testFirebaseProjectID,
		"aud":            testFirebaseProjectID,
		"sub":            testFirebaseUID,
		"iat":            now.Unix(),
		"exp":            now.Add(time.Hour).Unix(),
		"auth_time":      authTime.Unix(),
		"email":          "Admin@Bank.Example",
		"email_verified": true,
		"firebase":       map[string]string{"sign_in_provider": provider},
	}
}

func newTestVerifier(t *testing.T, certURL string) *Verifier {
	t.Helper()
	verifier, err := NewVerifier(testFirebaseProjectID)
	if err != nil {
		t.Fatal(err)
	}
	verifier.certURL = certURL
	return verifier
}

func newTestRSAKey(t *testing.T) *rsa.PrivateKey {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	return key
}

func newTestCertificate(t *testing.T, key *rsa.PrivateKey) string {
	t.Helper()
	now := time.Now()
	template := &x509.Certificate{
		SerialNumber: big.NewInt(1),
		NotBefore:    now.Add(-time.Hour),
		NotAfter:     now.Add(time.Hour),
		KeyUsage:     x509.KeyUsageDigitalSignature,
	}
	der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	return string(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}))
}

func validFirebaseClaims(authTime time.Time) jwt.MapClaims {
	now := time.Now()
	return jwt.MapClaims{
		"iss":          "https://securetoken.google.com/" + testFirebaseProjectID,
		"aud":          testFirebaseProjectID,
		"sub":          testFirebaseUID,
		"iat":          now.Unix(),
		"exp":          now.Add(time.Hour).Unix(),
		"auth_time":    authTime.Unix(),
		"phone_number": testFirebasePhone,
		"firebase":     map[string]string{"sign_in_provider": "phone"},
	}
}

func signFirebaseToken(t *testing.T, key *rsa.PrivateKey, kid string, claims jwt.MapClaims) string {
	t.Helper()
	token := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	token.Header["kid"] = kid
	signed, err := token.SignedString(key)
	if err != nil {
		t.Fatal(err)
	}
	return signed
}

func withClaim(claims jwt.MapClaims, key string, value any) jwt.MapClaims {
	copy := cloneClaims(claims)
	copy[key] = value
	return copy
}

func withoutClaim(claims jwt.MapClaims, key string) jwt.MapClaims {
	copy := cloneClaims(claims)
	delete(copy, key)
	return copy
}

func withFirebaseProvider(claims jwt.MapClaims, provider string) jwt.MapClaims {
	copy := cloneClaims(claims)
	copy["firebase"] = map[string]string{"sign_in_provider": provider}
	return copy
}

func cloneClaims(claims jwt.MapClaims) jwt.MapClaims {
	copy := make(jwt.MapClaims, len(claims))
	for key, value := range claims {
		copy[key] = value
	}
	return copy
}
