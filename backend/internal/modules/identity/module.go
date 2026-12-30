package identity

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/config"
	"github.com/paari1023/AgriTech/backend/internal/database"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/outbound/email"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/outbound/firebase"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/outbound/postgres"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type Module struct {
	HTTP          *identityhttp.Handler
	Actors        sharedports.ActorDirectory
	Notifications *application.NotificationService
}

func NewModule(cfg config.Config, db *database.Pool, logger *slog.Logger) (*Module, error) {
	verifier, err := firebase.NewVerifier(cfg.FirebaseProjectID)
	if err != nil {
		return nil, errors.New("configure Firebase identity verification")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	var authSchemaReady bool
	if err := db.QueryRow(ctx, identityAuthReadinessQuery).Scan(&authSchemaReady); err != nil || !authSchemaReady {
		return nil, errors.New("Go authentication migrations 005-006 or their restricted database grants are unavailable")
	}
	repository := postgres.New(db)
	service := application.New(verifier, repository, repository, application.DevelopmentRoleAuthorization{
		Enabled: cfg.DevelopmentRoleAssignmentEnabled, FirebaseUIDs: cfg.DevelopmentRoleTesterFirebaseUIDs,
	})
	emailSender := email.NewInvitationSender(cfg)
	superAdminService := application.NewSuperAdminService(
		repository, repository, repository, emailSender, cfg.AppOrigin, cfg.Environment,
	)
	superAdminService.SetEmailLinkVerifier(verifier)
	departmentAdminService := application.NewDepartmentAdminService(repository)
	notificationService := application.NewNotificationService(repository)
	handler := identityhttp.NewHandler(service, cfg, logger)
	handler.SetSuperAdminService(superAdminService)
	handler.SetDepartmentAdminService(departmentAdminService)
	handler.SetNotificationService(notificationService)
	handler.SetProfileUpdater(repository)
	return &Module{HTTP: handler, Actors: departmentAdminService, Notifications: notificationService}, nil
}

const identityAuthReadinessQuery = `
	SELECT
		(SELECT count(*) = 5 AND bool_and(c.relrowsecurity)
		 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		 WHERE n.nspname = 'identity'
		   AND c.relname IN ('users', 'firebase_identities', 'password_credentials', 'sessions', 'firebase_verification_challenges'))
		AND (SELECT count(*) = 10 AND bool_and(
			p.prosecdef
			AND p.proconfig IS NOT NULL
			AND array_to_string(p.proconfig, ',') LIKE '%search_path%'
			AND has_function_privilege(current_user, p.oid, 'EXECUTE')
			AND NOT EXISTS (
				SELECT 1
				FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
				WHERE acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'))
		 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
		 WHERE n.nspname = 'identity'
		   AND p.proname IN (
		     'create_firebase_challenge', 'create_firebase_challenge_with_roles',
		     'registration_mobile_available', 'register_firebase_identity',
		     'lookup_password_credential', 'recover_password_with_firebase',
		     'create_session', 'lookup_session', 'rotate_session', 'revoke_session'))
		AND (SELECT count(*) FILTER (WHERE
			has_table_privilege(current_user, c.oid, 'SELECT')
			OR has_table_privilege(current_user, c.oid, 'INSERT')
			OR has_table_privilege(current_user, c.oid, 'UPDATE')
			OR has_table_privilege(current_user, c.oid, 'DELETE')
			OR has_table_privilege(current_user, c.oid, 'TRUNCATE')
			OR has_table_privilege(current_user, c.oid, 'REFERENCES')
			OR has_table_privilege(current_user, c.oid, 'TRIGGER')) = 0
		 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		 WHERE n.nspname = 'identity'
		   AND c.relname IN ('users', 'firebase_identities', 'password_credentials', 'sessions', 'firebase_verification_challenges'))
		AND EXISTS (
			SELECT 1
			FROM pg_attribute a
			JOIN pg_class c ON c.oid = a.attrelid
			JOIN pg_namespace n ON n.oid = c.relnamespace
			WHERE n.nspname = 'identity'
			  AND c.relname = 'firebase_verification_challenges'
			  AND a.attname = 'development_roles_authorized'
			  AND a.atttypid = 'boolean'::regtype
			  AND a.attnotnull
			  AND EXISTS (
				SELECT 1 FROM pg_attrdef d
				WHERE d.adrelid = a.attrelid
				  AND d.adnum = a.attnum
				  AND pg_get_expr(d.adbin, d.adrelid) = 'false')
			  AND NOT a.attisdropped)
		AND (SELECT count(*) FILTER (WHERE
			has_any_column_privilege(current_user, c.oid, 'SELECT')
			OR has_any_column_privilege(current_user, c.oid, 'INSERT')
			OR has_any_column_privilege(current_user, c.oid, 'UPDATE')
			OR has_any_column_privilege(current_user, c.oid, 'REFERENCES')) = 0
		 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		 WHERE n.nspname = 'identity'
		   AND c.relname IN ('users', 'firebase_identities', 'password_credentials', 'sessions', 'firebase_verification_challenges'))
		AND EXISTS (
			SELECT 1
			FROM pg_proc p
			WHERE p.oid = to_regprocedure('identity.register_firebase_identity(bytea,text,text,text[],bytea)')
			  AND pg_get_functiondef(p.oid) LIKE '%not between 1 and 7%'
			  AND pg_get_functiondef(p.oid) LIKE ALL (ARRAY[
			    '%farmer%', '%landowner%', '%seller%', '%buyer%',
			    '%vehicle_owner%', '%driver%', '%warehouse_operator%'
			  ])
			  AND NOT (pg_get_functiondef(p.oid) LIKE ANY (ARRAY[
			    '%transport_requester%', '%financial_institution%', '%regulatory_authority%',
			    '%exporter%', '%input_manufacturer%', '%super_admin%',
			    '%agriculture_officer%', '%land_registry_officer%', '%environmental_officer%',
			    '%consumer_affairs_officer%', '%bank_officer%', '%auditor%'
			  ]))
		)`

// Register mounts the identity API. It is the reference implementation of the
// shared Module registration contract in internal/shared/server.
func (m *Module) Register(mux *http.ServeMux) {
	m.HTTP.Register(mux)
}
