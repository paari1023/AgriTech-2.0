package database

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Pool struct {
	*pgxpool.Pool
}

func Open(ctx context.Context, dsn, caCertPath string) (*Pool, error) {
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return nil, errors.New("invalid database configuration")
	}
	cfg.MaxConns = 10
	cfg.MinConns = 1
	cfg.MaxConnLifetime = 15 * time.Minute
	cfg.MaxConnLifetimeJitter = 2 * time.Minute
	cfg.MaxConnIdleTime = 2 * time.Minute
	cfg.HealthCheckPeriod = 15 * time.Second
	cfg.ConnConfig.ConnectTimeout = 5 * time.Second
	dialer := &net.Dialer{
		Timeout:   5 * time.Second,
		KeepAlive: 15 * time.Second,
	}
	cfg.ConnConfig.DialFunc = dialer.DialContext
	if !isLocal(cfg.ConnConfig.Host) {
		// Use unnamed extended-protocol execution for remote Supabase/Supavisor
		// compatibility while preserving binary parameter types (bytea, uuid, text[]).
		cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeExec
	}
	if cfg.ConnConfig.RuntimeParams == nil {
		cfg.ConnConfig.RuntimeParams = make(map[string]string)
	}
	if _, exists := cfg.ConnConfig.RuntimeParams["statement_timeout"]; !exists {
		cfg.ConnConfig.RuntimeParams["statement_timeout"] = "12000"
	}
	if err := configureTLS(cfg.ConnConfig, caCertPath); err != nil {
		return nil, err
	}
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, errors.New("could not initialize database pool")
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("database connectivity check failed (%s)", connectionFailureKind(err))
	}
	var status Connectivity
	err = pool.QueryRow(ctx, runtimeRoleStatusQuery).Scan(
		&status.NonSuperuser, &status.RLSNotBypassed, &status.RuntimeRoleReady,
		&status.DoesNotOwnTables, &status.NoRoleAdministration, &status.NoDatabaseCreation,
		&status.NoReplication, &status.NoPrivilegedMemberships, &status.RuntimeRoleRestricted)
	if err != nil {
		pool.Close()
		return nil, errors.New("could not verify database runtime role")
	}
	if !status.NonSuperuser {
		pool.Close()
		return nil, errors.New("database runtime role is a superuser; configure the restricted application role")
	}
	if !status.RLSNotBypassed {
		pool.Close()
		return nil, errors.New("database runtime role bypasses row-level security")
	}
	if !status.DoesNotOwnTables {
		pool.Close()
		return nil, errors.New("database runtime role owns application schemas or tables; configure a separate restricted login")
	}
	if !status.NoRoleAdministration || !status.NoDatabaseCreation || !status.NoReplication {
		pool.Close()
		return nil, errors.New("database runtime role has administrative privileges")
	}
	if !status.NoPrivilegedMemberships {
		pool.Close()
		return nil, errors.New("database runtime role has unexpected role memberships or membership administration")
	}
	if !status.RuntimeRoleRestricted {
		pool.Close()
		return nil, errors.New("agritech_runtime is missing or has unsafe attributes, memberships, or ownership")
	}
	if !status.RuntimeRoleReady {
		pool.Close()
		return nil, errors.New("database role is not a member of agritech_runtime; review and apply the approved migration")
	}
	slog.Info("database connection verified", "runtime_role_restricted", true, "rls_bypass", false)
	return &Pool{Pool: pool}, nil
}

type Connectivity struct {
	Reachable               bool
	NonSuperuser            bool
	RLSNotBypassed          bool
	RuntimeRoleReady        bool
	DoesNotOwnTables        bool
	NoRoleAdministration    bool
	NoDatabaseCreation      bool
	NoReplication           bool
	NoPrivilegedMemberships bool
	RuntimeRoleRestricted   bool
}

const runtimeRoleStatusQuery = `
	WITH login_role AS (
		SELECT oid, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolreplication
		FROM pg_roles WHERE rolname = current_user
	),
	runtime_role AS (
		SELECT oid, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, rolinherit
		FROM pg_roles WHERE rolname = 'agritech_runtime'
	)
	SELECT
		NOT r.rolsuper,
		NOT r.rolbypassrls,
		COALESCE(pg_has_role(r.oid, rt.oid, 'member') AND pg_has_role(r.oid, rt.oid, 'usage'), false),
		NOT EXISTS (
			SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
			WHERE n.nspname IN ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
				AND c.relkind IN ('r', 'p') AND c.relowner = r.oid
		) AND NOT EXISTS (
			SELECT 1 FROM pg_namespace n
			WHERE n.nspname IN ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
				AND n.nspowner = r.oid
		),
		NOT r.rolcreaterole,
		NOT r.rolcreatedb,
		NOT r.rolreplication,
		NOT EXISTS (
			SELECT 1 FROM pg_auth_members m JOIN pg_roles granted ON granted.oid = m.roleid
			WHERE m.member = r.oid AND (granted.rolname <> 'agritech_runtime' OR m.admin_option)
		),
		COALESCE((
			SELECT NOT rt.rolcanlogin AND NOT rt.rolsuper AND NOT rt.rolcreatedb
				AND NOT rt.rolcreaterole AND NOT rt.rolreplication AND NOT rt.rolbypassrls AND NOT rt.rolinherit
				AND NOT EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = rt.oid)
				AND NOT EXISTS (
					SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
					WHERE n.nspname IN ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
						AND c.relkind IN ('r', 'p') AND c.relowner = rt.oid
				)
				AND NOT EXISTS (
					SELECT 1 FROM pg_namespace n
					WHERE n.nspname IN ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
						AND n.nspowner = rt.oid
				)
			FROM runtime_role rt
		), false)
	FROM login_role r LEFT JOIN runtime_role rt ON true`

func CheckConnectivity(ctx context.Context, dsn, caCertPath string) (Connectivity, error) {
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return Connectivity{}, errors.New("invalid database configuration")
	}
	cfg.MaxConns = 1
	cfg.MinConns = 0
	cfg.ConnConfig.ConnectTimeout = 5 * time.Second
	if err := configureTLS(cfg.ConnConfig, caCertPath); err != nil {
		return Connectivity{}, err
	}
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return Connectivity{}, errors.New("could not initialize database connectivity check")
	}
	defer pool.Close()
	if err := pool.Ping(ctx); err != nil {
		return Connectivity{}, fmt.Errorf("database connectivity check failed (%s)", connectionFailureKind(err))
	}
	status := Connectivity{Reachable: true}
	err = pool.QueryRow(ctx, runtimeRoleStatusQuery).Scan(
		&status.NonSuperuser, &status.RLSNotBypassed, &status.RuntimeRoleReady,
		&status.DoesNotOwnTables, &status.NoRoleAdministration, &status.NoDatabaseCreation,
		&status.NoReplication, &status.NoPrivilegedMemberships, &status.RuntimeRoleRestricted)
	if err != nil {
		return status, errors.New("database is reachable but runtime-role status could not be verified")
	}
	return status, nil
}

func configureTLS(connConfig *pgx.ConnConfig, caCertPath string) error {
	if isLocal(connConfig.Host) {
		return nil
	}

	tlsConfig := connConfig.TLSConfig
	if tlsConfig == nil {
		tlsConfig = &tls.Config{}
	} else {
		tlsConfig = tlsConfig.Clone()
	}
	tlsConfig.MinVersion = tls.VersionTLS12
	tlsConfig.ServerName = connConfig.Host
	tlsConfig.InsecureSkipVerify = false

	if caCertPath != "" {
		certPEM, err := os.ReadFile(caCertPath)
		if err != nil {
			return errors.New("could not read SUPABASE_DB_CA_CERT")
		}
		roots := tlsConfig.RootCAs
		if roots == nil {
			roots, err = x509.SystemCertPool()
			if err != nil || roots == nil {
				return errors.New("could not load system CA certificates")
			}
		} else {
			roots = roots.Clone()
		}
		if !roots.AppendCertsFromPEM(certPEM) {
			return errors.New("SUPABASE_DB_CA_CERT contains no valid CA certificates")
		}
		tlsConfig.RootCAs = roots
	}

	connConfig.TLSConfig = tlsConfig
	for _, fallback := range connConfig.Fallbacks {
		fallbackTLS := tlsConfig.Clone()
		if fallback.Host != "" {
			fallbackTLS.ServerName = fallback.Host
		}
		fallback.TLSConfig = fallbackTLS
	}
	return nil
}

func connectionFailureKind(err error) string {
	var dnsError *net.DNSError
	if errors.As(err, &dnsError) {
		return "DNS resolution"
	}
	var postgresError *pgconn.PgError
	if errors.As(err, &postgresError) {
		if strings.HasPrefix(postgresError.Code, "28") {
			return "PostgreSQL authentication rejected"
		}
		if strings.HasPrefix(postgresError.Code, "3D") {
			return "PostgreSQL database name rejected"
		}
		return "PostgreSQL rejected the connection or authentication"
	}
	var unknownAuthority x509.UnknownAuthorityError
	if errors.As(err, &unknownAuthority) {
		return "TLS certificate verification (unknown authority; configure SUPABASE_DB_CA_CERT)"
	}
	var hostnameError x509.HostnameError
	if errors.As(err, &hostnameError) {
		return "TLS hostname verification (check the database endpoint hostname)"
	}
	var invalidCertificate x509.CertificateInvalidError
	if errors.As(err, &invalidCertificate) {
		return "TLS certificate verification (certificate is invalid or expired)"
	}
	var networkError net.Error
	if errors.As(err, &networkError) && networkError.Timeout() {
		return "network timeout"
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return "connection timeout"
	}
	return "network, TLS, or database authentication"
}

func isLocal(host string) bool {
	h := strings.ToLower(strings.Trim(host, "[]"))
	return h == "localhost" || h == "127.0.0.1" || h == "::1"
}

func (p *Pool) PingContext(ctx context.Context) error { return p.Ping(ctx) }

func ParseURLWithoutSecrets(raw string) (string, error) {
	u, err := url.Parse(raw)
	if err != nil {
		return "", errors.New("invalid database URL")
	}
	u.User = nil
	u.RawQuery = ""
	return fmt.Sprintf("%s://%s%s", u.Scheme, u.Host, u.Path), nil
}

type principalTransaction interface {
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
}

func WithPrincipal(ctx context.Context, tx principalTransaction, userID string) error {
	if userID == "" {
		return errors.New("database principal ID is required")
	}
	_, err := tx.Exec(ctx, `select set_config('request.jwt.claim.sub', $1, true)`, userID)
	return err
}
