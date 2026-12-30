package config

import (
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
	"github.com/joho/godotenv"
)

type Config struct {
	Environment                       string
	APIHost                           string
	APIPort                           string
	AppOrigin                         string
	DatabaseURL                       string
	DatabaseCACert                    string
	FirebaseProjectID                 string
	FirebaseWebAPIKey                 string
	SupabaseURL                       string
	SupabaseSecretKey                 string
	GoogleMapsServerKey               string
	LogisticsDocumentsBucket          string
	InvitationDeliveryMode            string
	SMTPHost                          string
	SMTPPort                          string
	SMTPUsername                      string
	SMTPPassword                      string
	SMTPFrom                          string
	DevelopmentRoleAssignmentEnabled  bool
	DevelopmentRoleTesterFirebaseUIDs []string
	RequestTimeout                    time.Duration
	ShutdownTimeout                   time.Duration
}

func Load() (Config, error) {
	if strings.TrimSpace(os.Getenv("APP_ENV")) != "production" {
		if err := loadRootEnv(); err != nil {
			return Config{}, err
		}
	}
	cfg := Config{
		Environment:              env("APP_ENV", "development"),
		APIHost:                  env("API_HOST", "127.0.0.1"),
		APIPort:                  env("API_PORT", env("PORT", "8080")),
		AppOrigin:                env("APP_ORIGIN", "http://localhost:8080"),
		DatabaseURL:              strings.TrimSpace(os.Getenv("DATABASE_URL")),
		DatabaseCACert:           strings.TrimSpace(os.Getenv("SUPABASE_DB_CA_CERT")),
		FirebaseProjectID:        strings.TrimSpace(os.Getenv("FIREBASE_PROJECT_ID")),
		FirebaseWebAPIKey:        strings.TrimSpace(os.Getenv("FIREBASE_WEB_API_KEY")),
		SupabaseURL:              strings.TrimSpace(os.Getenv("SUPABASE_URL")),
		SupabaseSecretKey:        strings.TrimSpace(os.Getenv("SUPABASE_SECRET_KEY")),
		GoogleMapsServerKey:      strings.TrimSpace(os.Getenv("GOOGLE_MAPS_SERVER_KEY")),
		LogisticsDocumentsBucket: env("LOGISTICS_DOCUMENTS_BUCKET", "logistics-documents"),
		InvitationDeliveryMode:   strings.ToLower(env("INVITATION_DELIVERY_MODE", "auto")),
		SMTPHost:                 strings.TrimSpace(os.Getenv("SMTP_HOST")),
		SMTPPort:                 env("SMTP_PORT", "587"),
		SMTPUsername:             strings.TrimSpace(os.Getenv("SMTP_USERNAME")),
		SMTPPassword:             os.Getenv("SMTP_PASSWORD"),
		SMTPFrom:                 strings.TrimSpace(os.Getenv("SMTP_FROM")),
		RequestTimeout:           15 * time.Second,
		ShutdownTimeout:          10 * time.Second,
	}
	if cfg.Environment != "development" && cfg.Environment != "test" && cfg.Environment != "production" {
		return Config{}, errors.New("APP_ENV must be development, test, or production")
	}
	if cfg.InvitationDeliveryMode != "auto" && cfg.InvitationDeliveryMode != "smtp" && cfg.InvitationDeliveryMode != "firebase_email_link" {
		return Config{}, errors.New("INVITATION_DELIVERY_MODE must be auto, smtp, or firebase_email_link")
	}
	origin, err := url.ParseRequestURI(cfg.AppOrigin)
	if err != nil || (origin.Scheme != "http" && origin.Scheme != "https") || origin.Host == "" ||
		origin.Path != "" || origin.RawQuery != "" || origin.User != nil {
		return Config{}, errors.New("APP_ORIGIN must be an absolute origin URL")
	}
	if cfg.APIPort == "" {
		return Config{}, errors.New("API_PORT is required")
	}
	if cfg.DatabaseCACert != "" && !filepath.IsAbs(cfg.DatabaseCACert) {
		return Config{}, errors.New("SUPABASE_DB_CA_CERT must be an absolute path")
	}
	cfg.DevelopmentRoleAssignmentEnabled, err = strconv.ParseBool(env("DEV_ROLE_ASSIGNMENT_ENABLED", "false"))
	if err != nil {
		return Config{}, errors.New("DEV_ROLE_ASSIGNMENT_ENABLED must be true or false")
	}
	cfg.DevelopmentRoleTesterFirebaseUIDs, err = parseFirebaseUIDAllowlist(os.Getenv("DEV_ROLE_TESTER_FIREBASE_UIDS"))
	if err != nil {
		return Config{}, err
	}
	if cfg.DevelopmentRoleAssignmentEnabled {
		if cfg.Environment == "production" {
			return Config{}, errors.New("development role assignment is unavailable in production")
		}
		if len(cfg.DevelopmentRoleTesterFirebaseUIDs) == 0 {
			return Config{}, errors.New("DEV_ROLE_TESTER_FIREBASE_UIDS is required when development role assignment is enabled")
		}
	}
	if cfg.Environment == "production" && cfg.APIHost == "127.0.0.1" {
		cfg.APIHost = "0.0.0.0"
	}
	return cfg, nil
}

func (c Config) ValidateBackend() error {
	for _, entry := range []struct {
		key   string
		value string
		msg   string
	}{
		{"DATABASE_URL", c.DatabaseURL, "DATABASE_URL is required"},
		{"FIREBASE_PROJECT_ID", c.FirebaseProjectID, "FIREBASE_PROJECT_ID is required"},
		{"SUPABASE_URL", c.SupabaseURL, "SUPABASE_URL is required for private document storage"},
		{"SUPABASE_SECRET_KEY", c.SupabaseSecretKey, "SUPABASE_SECRET_KEY is required for private document storage"},
	} {
		if strings.TrimSpace(entry.value) == "" {
			return errors.New(entry.msg)
		}
	}
	return nil
}

func parseFirebaseUIDAllowlist(raw string) ([]string, error) {
	if strings.TrimSpace(raw) == "" {
		return nil, nil
	}
	seen := make(map[string]struct{})
	uids := make([]string, 0)
	for _, value := range strings.Split(raw, ",") {
		uid := strings.TrimSpace(value)
		if uid == "" || len(uid) > 128 || strings.IndexFunc(uid, unicode.IsControl) >= 0 {
			return nil, errors.New("DEV_ROLE_TESTER_FIREBASE_UIDS contains an invalid Firebase UID")
		}
		if _, exists := seen[uid]; exists {
			continue
		}
		seen[uid] = struct{}{}
		uids = append(uids, uid)
	}
	return uids, nil
}

func loadRootEnv() error {
	_, currentFile, _, ok := runtime.Caller(0)
	if !ok {
		return nil
	}
	starts := []string{filepath.Dir(currentFile)}
	if executable, err := os.Executable(); err == nil {
		starts = append(starts, filepath.Dir(executable))
	}
	starts = append(starts, ".")
	for _, start := range starts {
		dir, err := filepath.Abs(start)
		if err != nil {
			continue
		}
		for i := 0; i < 8; i++ {
			_, markerErr := os.Stat(filepath.Join(dir, ".env.example"))
			if markerErr == nil {
				envPath := filepath.Join(dir, ".env")
				values, readErr := godotenv.Read(envPath)
				if os.IsNotExist(readErr) {
					return nil
				}
				if readErr != nil {
					return errors.New("could not parse root .env")
				}
				if strings.TrimSpace(os.Getenv("APP_ENV")) == "" && strings.TrimSpace(values["APP_ENV"]) == "production" {
					return errors.New("APP_ENV=production must be set in the process environment; production does not load .env")
				}
				if err := godotenv.Load(envPath); err != nil {
					return errors.New("could not load root .env")
				}
				return nil
			}
			if !os.IsNotExist(markerErr) {
				return errors.New("could not locate the repository environment template")
			}
			parent := filepath.Dir(dir)
			if parent == dir {
				break
			}
			dir = parent
		}
	}
	return nil
}

func env(key, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}
	return fallback
}

func ParseDatabaseURL(raw string) (*pgx.ConnConfig, error) {
	cfg, err := pgx.ParseConfig(raw)
	if err != nil {
		return nil, errors.New("DATABASE_URL is invalid")
	}
	return cfg, nil
}
