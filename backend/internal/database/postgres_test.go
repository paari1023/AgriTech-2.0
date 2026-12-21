package database

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"errors"
	"math/big"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type principalExecRecorder struct {
	query string
	args  []any
	err   error
}

func (r *principalExecRecorder) Exec(_ context.Context, query string, args ...any) (pgconn.CommandTag, error) {
	r.query = query
	r.args = args
	return pgconn.CommandTag{}, r.err
}

func TestWithPrincipalSetsSubjectTransactionLocally(t *testing.T) {
	recorder := &principalExecRecorder{}
	const userID = "8a49fe07-4d39-42c5-9653-0927e0ec3e41"
	if err := WithPrincipal(context.Background(), recorder, userID); err != nil {
		t.Fatal(err)
	}
	if recorder.query != `select set_config('request.jwt.claim.sub', $1, true)` {
		t.Fatalf("principal setting query is not transaction-local: %q", recorder.query)
	}
	if len(recorder.args) != 1 || recorder.args[0] != userID {
		t.Fatalf("principal setting arguments = %#v", recorder.args)
	}
}

func TestWithPrincipalRejectsEmptySubjectAndPropagatesDatabaseErrors(t *testing.T) {
	recorder := &principalExecRecorder{err: errors.New("database error")}
	if err := WithPrincipal(context.Background(), recorder, ""); err == nil || recorder.query != "" {
		t.Fatalf("empty subject should be rejected before SQL execution: err=%v query=%q", err, recorder.query)
	}
	if err := WithPrincipal(context.Background(), recorder, "subject"); err == nil {
		t.Fatal("database execution error was not propagated")
	}
}

func TestConfigureTLSVerifiesRemoteConnectionsAndAddsProjectCA(t *testing.T) {
	caPEM, caCert, caKey := makeTestCA(t)
	caPath := filepath.Join(t.TempDir(), "supabase-ca.crt")
	if err := os.WriteFile(caPath, caPEM, 0600); err != nil {
		t.Fatal(err)
	}

	cfg, err := pgx.ParseConfig("postgres://db.example.com:5432/postgres?sslmode=prefer&user=test")
	if err != nil {
		t.Fatal(err)
	}
	if len(cfg.Fallbacks) == 0 {
		t.Fatal("test setup did not create an sslmode=prefer fallback")
	}
	if err := configureTLS(cfg, caPath); err != nil {
		t.Fatal(err)
	}

	if cfg.TLSConfig == nil || cfg.TLSConfig.InsecureSkipVerify {
		t.Fatal("remote database TLS must verify the server certificate")
	}
	if cfg.TLSConfig.MinVersion != tls.VersionTLS12 {
		t.Fatalf("minimum TLS version = %v, want TLS 1.2", cfg.TLSConfig.MinVersion)
	}
	if cfg.TLSConfig.ServerName != "db.example.com" {
		t.Fatalf("server name = %q, want database hostname", cfg.TLSConfig.ServerName)
	}
	if cfg.TLSConfig.RootCAs == nil {
		t.Fatal("custom CA must be added alongside system roots")
	}
	foundCA := false
	for _, subject := range cfg.TLSConfig.RootCAs.Subjects() {
		if bytes.Equal(subject, caCert.RawSubject) {
			foundCA = true
			break
		}
	}
	if !foundCA {
		t.Fatal("configured project CA was not added to trusted roots")
	}
	serverCert := makeTestServerCertificate(t, caCert, caKey)
	if _, err := serverCert.Verify(x509.VerifyOptions{
		Roots: cfg.TLSConfig.RootCAs, DNSName: cfg.TLSConfig.ServerName,
	}); err != nil {
		t.Fatalf("valid database certificate was not trusted: %v", err)
	}
	if _, err := serverCert.Verify(x509.VerifyOptions{
		Roots: cfg.TLSConfig.RootCAs, DNSName: "wrong.example.com",
	}); err == nil {
		t.Fatal("database certificate must be rejected when the endpoint hostname does not match")
	}
	for _, fallback := range cfg.Fallbacks {
		if fallback.TLSConfig == nil || fallback.TLSConfig.InsecureSkipVerify {
			t.Fatal("TLS fallback must not permit plaintext or skip certificate verification")
		}
	}
}

func TestConfigureTLSRejectsInvalidProjectCA(t *testing.T) {
	caPath := filepath.Join(t.TempDir(), "invalid-ca.crt")
	if err := os.WriteFile(caPath, []byte("not a certificate"), 0600); err != nil {
		t.Fatal(err)
	}
	cfg, err := pgx.ParseConfig("postgres://db.example.com:5432/postgres?sslmode=require&user=test")
	if err != nil {
		t.Fatal(err)
	}
	err = configureTLS(cfg, caPath)
	if err == nil || !strings.Contains(err.Error(), "no valid CA certificates") {
		t.Fatalf("expected a safe invalid-CA error, got %v", err)
	}
}

func TestConfigureTLSForcesTLSWhenConnectionStringDisablesIt(t *testing.T) {
	cfg, err := pgx.ParseConfig("postgres://db.example.com:5432/postgres?sslmode=disable&user=test")
	if err != nil {
		t.Fatal(err)
	}
	if err := configureTLS(cfg, ""); err != nil {
		t.Fatal(err)
	}
	if cfg.TLSConfig == nil || cfg.TLSConfig.InsecureSkipVerify {
		t.Fatal("remote database must use verified TLS regardless of the connection URL mode")
	}
}

func TestConnectionFailureKindExplainsUntrustedDatabaseCA(t *testing.T) {
	err := x509.UnknownAuthorityError{Cert: &x509.Certificate{}}
	got := connectionFailureKind(err)
	if !strings.Contains(got, "unknown authority") || !strings.Contains(got, "SUPABASE_DB_CA_CERT") {
		t.Fatalf("unexpected TLS diagnostic: %q", got)
	}
}

func makeTestCA(t *testing.T) ([]byte, *x509.Certificate, *ecdsa.PrivateKey) {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	template := &x509.Certificate{
		SerialNumber:          big.NewInt(1),
		Subject:               pkix.Name{CommonName: "AgriTech test Supabase CA"},
		NotBefore:             time.Now().Add(-time.Hour),
		NotAfter:              time.Now().Add(time.Hour),
		IsCA:                  true,
		BasicConstraintsValid: true,
		KeyUsage:              x509.KeyUsageCertSign | x509.KeyUsageCRLSign,
	}
	der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	cert, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatal(err)
	}
	return pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), cert, key
}

func makeTestServerCertificate(t *testing.T, issuer *x509.Certificate, issuerKey *ecdsa.PrivateKey) *x509.Certificate {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	template := &x509.Certificate{
		SerialNumber: big.NewInt(2),
		Subject:      pkix.Name{CommonName: "db.example.com"},
		DNSNames:     []string{"db.example.com"},
		NotBefore:    time.Now().Add(-time.Hour),
		NotAfter:     time.Now().Add(time.Hour),
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	der, err := x509.CreateCertificate(rand.Reader, template, issuer, &key.PublicKey, issuerKey)
	if err != nil {
		t.Fatal(err)
	}
	cert, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatal(err)
	}
	return cert
}
