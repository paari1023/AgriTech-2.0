package firebase

import (
	"context"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

const signingCertificatesURL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
const defaultCertificateCacheTTL = 5 * time.Minute
const maxCertificateDocumentSize = 1 << 20
const maxFirebaseIDTokenLength = 16 << 10
const firebaseClockSkew = 5 * time.Minute
const maxAuthenticationAge = 5 * time.Minute
const unknownKeyRefreshInterval = time.Minute

type Verifier struct {
	projectID             string
	certURL               string
	expectedEmailProvider string
	client                *http.Client
	mu                    sync.RWMutex
	keys                  map[string]*rsa.PublicKey
	keyExpiry             time.Time
	keyFetched            time.Time
}

func NewVerifier(projectID string) (*Verifier, error) {
	projectID = strings.TrimSpace(projectID)
	if projectID == "" {
		return nil, errors.New("Firebase project ID is required")
	}

	return &Verifier{
		projectID: projectID,
		certURL:   signingCertificatesURL,
		client: &http.Client{
			Timeout:       8 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
	}, nil
}

type firebaseClaims struct {
	AuthTime      int64  `json:"auth_time"`
	PhoneNumber   string `json:"phone_number"`
	Email         string `json:"email"`
	EmailVerified bool   `json:"email_verified"`
	Firebase      struct {
		SignInProvider string `json:"sign_in_provider"`
	} `json:"firebase"`
	jwt.RegisteredClaims
}

func (v *Verifier) parseAndValidateBaseClaims(ctx context.Context, rawToken string) (firebaseClaims, time.Time, error) {
	if rawToken == "" || len(rawToken) > maxFirebaseIDTokenLength {
		return firebaseClaims{}, time.Time{}, ports.ErrInvalidFirebaseIDToken
	}
	claims := firebaseClaims{}
	parsed, err := jwt.ParseWithClaims(rawToken, &claims, func(token *jwt.Token) (any, error) {
		if token.Method.Alg() != jwt.SigningMethodRS256.Alg() {
			return nil, errors.New("unsupported Firebase token signing algorithm")
		}
		kid, ok := token.Header["kid"].(string)
		if !ok || kid == "" {
			return nil, errors.New("Firebase token is missing its signing key ID")
		}
		return v.key(ctx, kid)
	},
		jwt.WithValidMethods([]string{jwt.SigningMethodRS256.Alg()}),
		jwt.WithIssuer("https://securetoken.google.com/"+v.projectID),
		jwt.WithAudience(v.projectID),
		jwt.WithExpirationRequired(),
		jwt.WithIssuedAt(),
		jwt.WithLeeway(firebaseClockSkew),
	)
	if errors.Is(err, ports.ErrProviderUnavailable) {
		return firebaseClaims{}, time.Time{}, err
	}
	if err != nil || parsed == nil || !parsed.Valid {
		return firebaseClaims{}, time.Time{}, ports.ErrInvalidFirebaseIDToken
	}

	now := time.Now()
	authTime := time.Unix(claims.AuthTime, 0)
	if len(claims.Audience) != 1 || claims.Audience[0] != v.projectID ||
		claims.Subject == "" || len(claims.Subject) > 128 ||
		claims.IssuedAt == nil || claims.AuthTime <= 0 ||
		authTime.After(now.Add(firebaseClockSkew)) ||
		now.Sub(authTime) > maxAuthenticationAge ||
		authTime.After(claims.IssuedAt.Time.Add(firebaseClockSkew)) {
		return firebaseClaims{}, time.Time{}, ports.ErrInvalidFirebaseIDToken
	}
	return claims, authTime, nil
}

func (v *Verifier) VerifyIDToken(ctx context.Context, rawToken string) (ports.FirebasePhoneIdentity, error) {
	claims, authTime, err := v.parseAndValidateBaseClaims(ctx, rawToken)
	if err != nil {
		return ports.FirebasePhoneIdentity{}, err
	}
	if claims.Firebase.SignInProvider != "phone" || claims.PhoneNumber == "" {
		return ports.FirebasePhoneIdentity{}, ports.ErrInvalidFirebaseIDToken
	}
	phone, err := domain.NormalizePhone(claims.PhoneNumber)
	if err != nil {
		return ports.FirebasePhoneIdentity{}, ports.ErrInvalidFirebaseIDToken
	}

	return ports.FirebasePhoneIdentity{
		UID: claims.Subject, Phone: phone, AuthTime: authTime,
	}, nil
}

// VerifyEmailLinkIDToken verifies a fresh Firebase ID token proving verified
// email inbox ownership for Super Admin invitation acceptance.
//
// Existing Phone OTP authentication uses VerifyIDToken strictly and never
// accepts email tokens. Firebase Email Link sign-in runs under Firebase's
// Email/Password provider infrastructure and emits either "emailLink" or
// "password" as firebase.sign_in_provider depending on Identity Platform / SDK
// behavior; email_verified MUST be true and non-email providers (phone,
// anonymous, custom, federated OAuth) are always rejected. Once confirmed via
// TestLiveVerifyEmailLinkIDToken against the target Firebase project, an exact
// provider string can optionally be pinned with SetExpectedEmailSignInProvider.
func (v *Verifier) VerifyEmailLinkIDToken(ctx context.Context, rawToken string) (ports.FirebaseEmailIdentity, error) {
	claims, authTime, err := v.parseAndValidateBaseClaims(ctx, rawToken)
	if err != nil {
		return ports.FirebaseEmailIdentity{}, err
	}
	if !claims.EmailVerified || strings.TrimSpace(claims.Email) == "" {
		return ports.FirebaseEmailIdentity{}, ports.ErrInvalidFirebaseIDToken
	}
	provider := strings.TrimSpace(claims.Firebase.SignInProvider)
	if !v.isAllowedEmailLinkProvider(provider) {
		return ports.FirebaseEmailIdentity{}, ports.ErrInvalidFirebaseIDToken
	}
	email, err := domain.NormalizeWorkEmail(claims.Email)
	if err != nil {
		return ports.FirebaseEmailIdentity{}, ports.ErrInvalidFirebaseIDToken
	}

	return ports.FirebaseEmailIdentity{
		UID:            claims.Subject,
		Email:          email,
		EmailVerified:  true,
		SignInProvider: provider,
		AuthTime:       authTime,
	}, nil
}

func (v *Verifier) SetExpectedEmailSignInProvider(provider string) {
	v.mu.Lock()
	defer v.mu.Unlock()
	v.expectedEmailProvider = strings.TrimSpace(provider)
}

func (v *Verifier) isAllowedEmailLinkProvider(provider string) bool {
	v.mu.RLock()
	pinned := v.expectedEmailProvider
	v.mu.RUnlock()
	if pinned != "" {
		return provider == pinned
	}
	return provider == "emailLink" || provider == "password"
}

func (v *Verifier) key(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	v.mu.RLock()
	key, found := v.keys[kid]
	fresh := time.Now().Before(v.keyExpiry)
	lastFetched := v.keyFetched
	v.mu.RUnlock()
	if found && fresh {
		return key, nil
	}
	if !found && !lastFetched.IsZero() && time.Since(lastFetched) < unknownKeyRefreshInterval {
		return nil, errors.New("unknown Firebase signing key")
	}
	if err := v.refreshKeys(ctx, !found); err != nil {
		return nil, err
	}
	v.mu.RLock()
	key, found = v.keys[kid]
	v.mu.RUnlock()
	if !found {
		return nil, errors.New("unknown Firebase signing key")
	}
	return key, nil
}

func (v *Verifier) refreshKeys(ctx context.Context, force bool) error {
	v.mu.Lock()
	defer v.mu.Unlock()
	if !force && len(v.keys) > 0 && time.Now().Before(v.keyExpiry) {
		return nil
	}
	if force && len(v.keys) > 0 && time.Since(v.keyFetched) < unknownKeyRefreshInterval {
		return nil
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, v.certURL, nil)
	if err != nil {
		return fmt.Errorf("%w: could not prepare Firebase signing-key request", ports.ErrProviderUnavailable)
	}
	response, err := v.client.Do(req)
	if err != nil {
		return fmt.Errorf("%w: could not fetch Firebase signing keys", ports.ErrProviderUnavailable)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("%w: Firebase signing-key endpoint returned status %d", ports.ErrProviderUnavailable, response.StatusCode)
	}

	document, err := io.ReadAll(io.LimitReader(response.Body, maxCertificateDocumentSize+1))
	if err != nil || len(document) > maxCertificateDocumentSize {
		return fmt.Errorf("%w: Firebase signing-key document is invalid", ports.ErrProviderUnavailable)
	}
	var certificates map[string]string
	if err := json.Unmarshal(document, &certificates); err != nil {
		return fmt.Errorf("%w: Firebase signing-key document is invalid", ports.ErrProviderUnavailable)
	}
	keys := make(map[string]*rsa.PublicKey, len(certificates))
	for kid, certificate := range certificates {
		if kid == "" {
			continue
		}
		block, _ := pem.Decode([]byte(certificate))
		if block == nil || block.Type != "CERTIFICATE" {
			continue
		}
		parsedCertificate, err := x509.ParseCertificate(block.Bytes)
		if err != nil || time.Now().Before(parsedCertificate.NotBefore) || time.Now().After(parsedCertificate.NotAfter) {
			continue
		}
		publicKey, ok := parsedCertificate.PublicKey.(*rsa.PublicKey)
		if !ok || publicKey.N.BitLen() < 2048 {
			continue
		}
		keys[kid] = publicKey
	}
	if len(keys) == 0 {
		return fmt.Errorf("%w: Firebase provided no usable signing keys", ports.ErrProviderUnavailable)
	}

	v.keys = keys
	v.keyFetched = time.Now()
	v.keyExpiry = v.keyFetched.Add(certificateCacheTTL(response.Header.Get("Cache-Control")))
	return nil
}

func certificateCacheTTL(cacheControl string) time.Duration {
	for _, directive := range strings.Split(cacheControl, ",") {
		key, value, found := strings.Cut(strings.TrimSpace(directive), "=")
		if !found || !strings.EqualFold(key, "max-age") {
			continue
		}
		seconds, err := strconv.Atoi(strings.Trim(value, `"`))
		if err == nil && seconds >= 0 {
			return time.Duration(seconds) * time.Second
		}
	}
	return defaultCertificateCacheTTL
}

var (
	_ ports.FirebaseIDTokenVerifier   = (*Verifier)(nil)
	_ ports.FirebaseEmailLinkVerifier = (*Verifier)(nil)
)
