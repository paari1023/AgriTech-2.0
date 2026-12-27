package config

import (
	"path/filepath"
	"testing"
)

func TestProcessEnvironmentOverridesRootEnvironmentFile(t *testing.T) {
	caPath := filepath.Join(t.TempDir(), "supabase-ca.crt")
	t.Setenv("APP_ENV", "test")
	t.Setenv("API_HOST", "127.0.0.1")
	t.Setenv("API_PORT", "8080")
	t.Setenv("APP_ORIGIN", "http://localhost:5173")
	t.Setenv("DATABASE_URL", "postgres://localhost:5432/env-db")
	t.Setenv("SUPABASE_DB_CA_CERT", caPath)
	t.Setenv("FIREBASE_PROJECT_ID", "agritech-area35")
	t.Setenv("DEV_ROLE_ASSIGNMENT_ENABLED", "false")
	t.Setenv("DEV_ROLE_TESTER_FIREBASE_UIDS", "")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.DatabaseURL != "postgres://localhost:5432/env-db" {
		t.Fatal("DATABASE_URL from the process environment did not take precedence")
	}
	if cfg.DatabaseCACert != caPath {
		t.Fatal("SUPABASE_DB_CA_CERT was not loaded from the process environment")
	}
	if cfg.FirebaseProjectID != "agritech-area35" {
		t.Fatalf("FIREBASE_PROJECT_ID = %q; want agritech-area35", cfg.FirebaseProjectID)
	}
}

func TestDevelopmentRoleAssignmentRequiresExplicitNonProductionAllowlist(t *testing.T) {
	setMinimalConfigEnvironment(t, "development", "true", "firebase-tester-1, firebase-tester-2")
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if !cfg.DevelopmentRoleAssignmentEnabled || len(cfg.DevelopmentRoleTesterFirebaseUIDs) != 2 {
		t.Fatalf("development role settings = %#v", cfg)
	}

	setMinimalConfigEnvironment(t, "production", "true", "firebase-tester-1")
	if _, err := Load(); err == nil || err.Error() != "development role assignment is unavailable in production" {
		t.Fatalf("production role assignment error = %v", err)
	}

	setMinimalConfigEnvironment(t, "test", "true", "")
	if _, err := Load(); err == nil || err.Error() != "DEV_ROLE_TESTER_FIREBASE_UIDS is required when development role assignment is enabled" {
		t.Fatalf("missing tester allowlist error = %v", err)
	}
}

func TestDevelopmentRoleAssignmentDefaultsDisabledAndRejectsInvalidUIDs(t *testing.T) {
	setMinimalConfigEnvironment(t, "development", "false", "")
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.DevelopmentRoleAssignmentEnabled || len(cfg.DevelopmentRoleTesterFirebaseUIDs) != 0 {
		t.Fatalf("development role assignment was not disabled by default: %#v", cfg)
	}

	if _, err := parseFirebaseUIDAllowlist("valid-uid,,other-uid"); err == nil {
		t.Fatal("empty Firebase UID in allowlist was accepted")
	}
}

func setMinimalConfigEnvironment(t *testing.T, environment, enabled, uids string) {
	t.Helper()
	t.Setenv("APP_ENV", environment)
	t.Setenv("API_HOST", "127.0.0.1")
	t.Setenv("API_PORT", "8080")
	t.Setenv("APP_ORIGIN", "http://localhost:5173")
	t.Setenv("DEV_ROLE_ASSIGNMENT_ENABLED", enabled)
	t.Setenv("DEV_ROLE_TESTER_FIREBASE_UIDS", uids)
	t.Setenv("SUPABASE_DB_CA_CERT", "")
}

func TestBackendRequiresOnlyDatabaseAndFirebaseProjectConfiguration(t *testing.T) {
	cfg := Config{
		DatabaseURL:       "postgres://db",
		FirebaseProjectID: "agritech-area35",
		SupabaseURL:       "https://example.supabase.co",
		SupabaseSecretKey: "sb_secret_test",
	}
	if err := cfg.ValidateBackend(); err != nil {
		t.Fatalf("valid backend configuration rejected without Supabase Auth credentials: %v", err)
	}
	cfg.FirebaseProjectID = ""
	if err := cfg.ValidateBackend(); err == nil || err.Error() != "FIREBASE_PROJECT_ID is required" {
		t.Fatalf("missing Firebase project error = %v", err)
	}
}

func TestLoadRejectsRelativeDatabaseCACertPath(t *testing.T) {
	t.Setenv("APP_ENV", "test")
	t.Setenv("API_HOST", "127.0.0.1")
	t.Setenv("APP_ORIGIN", "http://localhost:5173")
	t.Setenv("SUPABASE_DB_CA_CERT", filepath.Join("certs", "supabase-ca.crt"))

	_, err := Load()
	if err == nil || err.Error() != "SUPABASE_DB_CA_CERT must be an absolute path" {
		t.Fatalf("expected a clear absolute-path error, got %v", err)
	}
}

func TestLoadValidatesInvitationDeliveryMode(t *testing.T) {
	t.Setenv("APP_ENV", "production")
	t.Setenv("APP_ORIGIN", "https://agritech.example")
	t.Setenv("INVITATION_DELIVERY_MODE", "firebase_email_link")
	t.Setenv("FIREBASE_WEB_API_KEY", "AIzaTestWebKey")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.InvitationDeliveryMode != "firebase_email_link" || cfg.FirebaseWebAPIKey != "AIzaTestWebKey" {
		t.Fatalf("unexpected invitation delivery config: mode=%q key=%q", cfg.InvitationDeliveryMode, cfg.FirebaseWebAPIKey)
	}

	t.Setenv("INVITATION_DELIVERY_MODE", "invalid_mode")
	if _, err := Load(); err == nil {
		t.Fatal("Load() accepted invalid INVITATION_DELIVERY_MODE")
	}
}
