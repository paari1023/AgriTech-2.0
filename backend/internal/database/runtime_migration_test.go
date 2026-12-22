package database

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestPendingIdentityMigrationsKeepRuntimeRolesRestricted(t *testing.T) {
	base := filepath.Join("..", "..", "..", "database", "migrations")
	runtimeSQL, err := os.ReadFile(filepath.Join(base, "002_identity_runtime.sql"))
	if err != nil {
		t.Fatal(err)
	}
	loginSQL, err := os.ReadFile(filepath.Join(base, "003_identity_api_login.sql"))
	if err != nil {
		t.Fatal(err)
	}
	firebaseSQL, err := os.ReadFile(filepath.Join(base, "004_firebase_go_auth.sql"))
	if err != nil {
		t.Fatal(err)
	}
	runtime := normalizeSQL(string(runtimeSQL))
	login := normalizeSQL(string(loginSQL))
	firebase := normalizeSQL(string(firebaseSQL))

	for _, required := range []string{
		"nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls noinherit",
		"account_type = 'person'",
		"status = 'active'",
		"assigned_by is null",
		"role_code in ('farmer', 'landowner', 'buyer', 'vehicle_owner', 'driver', 'warehouse_operator')",
		"grant select (user_id) on identity.persons, identity.farmer_profiles, identity.buyer_profiles, identity.driver_profiles",
		"grant insert (user_id) on identity.persons, identity.farmer_profiles, identity.buyer_profiles, identity.driver_profiles",
		"has_schema_privilege('public', app_schema.name, 'usage')",
		"has_any_column_privilege('public', c.oid, 'insert')",
		"has_function_privilege('public', p.oid, 'execute')",
		"from pg_default_acl d",
		"create policy agritech_runtime_insert_farmer_profile",
		"ur.role_code = 'farmer'",
		"create policy agritech_runtime_insert_buyer_profile",
		"ur.role_code = 'buyer'",
		"create policy agritech_runtime_insert_driver_profile",
		"ur.role_code = 'driver'",
	} {
		if !strings.Contains(runtime, required) {
			t.Errorf("002_identity_runtime.sql is missing security constraint %q", required)
		}
	}
	for _, statusPolicy := range []string{
		"create policy agritech_runtime_insert_own_profile",
		"create policy agritech_runtime_insert_own_person",
		"create policy agritech_runtime_insert_own_user_roles",
		"create policy agritech_runtime_insert_farmer_profile",
		"create policy agritech_runtime_insert_buyer_profile",
		"create policy agritech_runtime_insert_driver_profile",
	} {
		start := strings.Index(runtime, statusPolicy)
		if start < 0 {
			t.Errorf("002_identity_runtime.sql is missing policy %q", statusPolicy)
			continue
		}
		end := strings.Index(runtime[start+len(statusPolicy):], "create policy ")
		if end >= 0 {
			end += start + len(statusPolicy)
		} else {
			end = len(runtime)
		}
		if !strings.Contains(runtime[start:end], "p.status = 'active'") && !strings.Contains(runtime[start:end], "status = 'active'") {
			t.Errorf("policy %q does not require an active profile", statusPolicy)
		}
	}
	registrationStart := strings.Index(firebase, "create function identity.register_firebase_identity")
	recoveryStart := strings.Index(firebase, "create function identity.recover_password_with_firebase")
	if registrationStart < 0 || recoveryStart <= registrationStart {
		t.Fatal("migration 004 is missing the atomic registration function")
	}
	registration := firebase[registrationStart:recoveryStart]
	for _, required := range []string{
		"insert into identity.user_roles (user_id, role_code)",
		"insert into identity.persons",
		"insert into identity.farmer_profiles",
		"insert into identity.buyer_profiles",
		"insert into identity.driver_profiles",
		"insert into identity.sessions",
	} {
		if !strings.Contains(registration, required) {
			t.Errorf("atomic registration function is missing %q", required)
		}
	}
	for _, required := range []string{
		"interval '8 hours'",
		"auth_version",
		"for update",
		"enable row level security",
		"revoke all on table identity.users, identity.firebase_identities, identity.password_credentials",
		"set search_path = pg_catalog, identity, pg_temp",
		"set search_path = pg_catalog, pg_temp",
	} {
		if !strings.Contains(firebase, required) {
			t.Errorf("migration 004 is missing authentication security constraint %q", required)
		}
	}

	for _, unsafe := range []string{
		"grant select, insert, update, delete",
		"grant all on all tables",
		"grant insert on identity.profiles",
	} {
		if strings.Contains(runtime, unsafe) {
			t.Errorf("002_identity_runtime.sql contains broad privilege %q", unsafe)
		}
	}
	if !strings.Contains(login, "create role agritech_api login inherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls") {
		t.Error("003_identity_api_login.sql does not create a restricted login")
	}
	if !strings.Contains(login, "grant agritech_runtime to agritech_api") {
		t.Error("003_identity_api_login.sql does not grant runtime-role membership")
	}
	if strings.Contains(login, "password '") {
		t.Error("003_identity_api_login.sql must not embed a password")
	}
}

func TestIdentityRuntimeVerificationScriptsCoverSecurityBoundaries(t *testing.T) {
	base := filepath.Join("..", "..", "..", "database")
	preflightBytes, err := os.ReadFile(filepath.Join(base, "verification", "identity_runtime_preflight.sql"))
	if err != nil {
		t.Fatal(err)
	}
	postflightBytes, err := os.ReadFile(filepath.Join(base, "verification", "identity_runtime_postflight.sql"))
	if err != nil {
		t.Fatal(err)
	}
	integrationBytes, err := os.ReadFile(filepath.Join(base, "tests", "identity_runtime_integration.sql"))
	if err != nil {
		t.Fatal(err)
	}
	preflight := normalizeSQL(string(preflightBytes))
	postflight := normalizeSQL(string(postflightBytes))
	integration := normalizeSQL(string(integrationBytes))

	for name, query := range map[string]string{"preflight": preflight, "postflight": postflight} {
		for _, required := range []string{
			"pg_auth_members",
			"pg_default_acl",
			"has_database_privilege('public'",
			"has_column_privilege('public'",
			"has_function_privilege('public'",
		} {
			if !strings.Contains(query, required) {
				t.Errorf("%s query is missing effective privilege check %q", name, required)
			}
		}
	}
	for _, required := range []string{
		"cross-user profile access was not filtered",
		"cross-user role assignment unexpectedly succeeded",
		"privileged role assignment unexpectedly succeeded",
		"unsupported self-assigned role unexpectedly succeeded",
		"own profile status manipulation unexpectedly succeeded",
		"farmer subtype insert without farmer role unexpectedly succeeded",
		"buyer subtype insert without buyer role unexpectedly succeeded",
		"driver subtype insert without driver role unexpectedly succeeded",
		"suspended account role assignment unexpectedly succeeded",
		"deactivated account role assignment unexpectedly succeeded",
		"access to crop_land unexpectedly succeeded",
		"registration retry did not retain exactly one farmer role",
		"transaction_local_subject_cleared",
		"rollback;",
	} {
		if !strings.Contains(integration, required) {
			t.Errorf("integration SQL is missing security case %q", required)
		}
	}
}

func TestRegistrationRoleMigrationRestrictsAvailabilityAndDevelopmentRoles(t *testing.T) {
	base := filepath.Join("..", "..", "..", "database")
	migrationBytes, err := os.ReadFile(filepath.Join(base, "migrations", "005_registration_roles_and_availability.sql"))
	if err != nil {
		t.Fatal(err)
	}
	migration := normalizeSQL(string(migrationBytes))
	for _, required := range []string{
		"add column development_roles_authorized boolean not null default false",
		"create function identity.registration_mobile_available(p_phone text)",
		"create function identity.create_firebase_challenge_with_roles(",
		"security definer",
		"set search_path = pg_catalog, identity, pg_temp",
		"identity.registration_mobile_available(normalized_phone)",
		"development_roles_authorized is null",
		"errcode = 'ag001'",
		"if not verified_development_roles and exists",
		"revoke all on function identity.registration_mobile_available(text) from public, anon, authenticated, service_role, agritech_api",
		"revoke all on function identity.create_firebase_challenge_with_roles(text,text,text,bytea,boolean) from public, anon, authenticated, service_role, agritech_api",
		"grant execute on function identity.registration_mobile_available(text) to agritech_runtime",
		"grant execute on function identity.create_firebase_challenge_with_roles(text,text,text,bytea,boolean) to agritech_runtime",
		"insert into identity.exporter_profiles",
		"insert into identity.input_manufacturers",
		"insert into identity.gov_profiles",
	} {
		if !strings.Contains(migration, required) {
			t.Errorf("migration 005 is missing registration security constraint %q", required)
		}
	}
	registrationStart := strings.Index(migration, "create or replace function identity.register_firebase_identity")
	if registrationStart < 0 {
		t.Fatal("migration 005 is missing the replacement atomic registration function")
	}
	registrationEnd := strings.Index(migration[registrationStart:], "revoke all on function identity.registration_mobile_available")
	if registrationEnd < 0 {
		t.Fatal("migration 005 is missing the replacement atomic registration function")
	}
	registration := migration[registrationStart : registrationStart+registrationEnd]
	for _, role := range []string{
		"farmer", "landowner", "buyer", "seller", "transport_requester", "vehicle_owner",
		"driver", "warehouse_operator", "financial_institution", "regulatory_authority",
		"exporter", "input_manufacturer", "super_admin", "agriculture_officer",
		"land_registry_officer", "environmental_officer", "consumer_affairs_officer",
		"bank_officer", "auditor",
	} {
		if !strings.Contains(registration, "'"+role+"'") {
			t.Errorf("migration 005 registration function does not accept role %q", role)
		}
	}
	if strings.Contains(migration, "grant select, insert, update, delete on table identity.firebase_verification_challenges") ||
		strings.Contains(migration, "grant all on all tables in schema identity") {
		t.Error("migration 005 grants unrestricted access to protected authentication tables")
	}

	for _, name := range []string{"identity_roles_preflight.sql", "identity_roles_postflight.sql"} {
		script, err := os.ReadFile(filepath.Join(base, "tests", name))
		if err != nil {
			t.Fatal(err)
		}
		scriptText := normalizeSQL(string(script))
		if !strings.Contains(scriptText, "set transaction read only") {
			t.Errorf("%s is not explicitly read-only", name)
		}
		if name == "identity_roles_postflight.sql" {
			for _, required := range []string{
				"not p.prosecdef",
				"search_path=pg_catalog, identity, pg_temp",
				"p.proowner in (select oid from pg_roles where rolname in ('agritech_runtime', 'agritech_api'))",
				"has_function_privilege('agritech_runtime', p.oid, 'execute')",
			} {
				if !strings.Contains(scriptText, required) {
					t.Errorf("migration 005 postflight is missing function security check %q", required)
				}
			}
		}
	}
	integrationBytes, err := os.ReadFile(filepath.Join(base, "tests", "identity_roles_integration.sql"))
	if err != nil {
		t.Fatal(err)
	}
	integration := normalizeSQL(string(integrationBytes))
	for _, required := range []string{"begin;", "rollback;", "sqlstate 'ag001'", "temporary_api_membership_rolled_back", "direct password credential access unexpectedly succeeded"} {
		if !strings.Contains(integration, required) {
			t.Errorf("migration 005 rollback integration is missing %q", required)
		}
	}
}

func normalizeSQL(sql string) string {
	return strings.Join(strings.Fields(strings.ToLower(sql)), " ")
}

func TestSuperAdminPortalMigrationMaintainsRLSAndLeastPrivilege(t *testing.T) {
	base := filepath.Join("..", "..", "..", "database")
	migrationBytes, err := os.ReadFile(filepath.Join(base, "migrations", "007_super_admin_portal.sql"))
	if err != nil {
		t.Fatal(err)
	}
	migration := normalizeSQL(string(migrationBytes))
	for _, required := range []string{
		"alter table identity.admin_sectors enable row level security",
		"alter table identity.admin_sector_roles enable row level security",
		"alter table identity.admin_units enable row level security",
		"alter table identity.admin_assignments enable row level security",
		"alter table identity.admin_invitations enable row level security",
		"alter table identity.admin_access_requests enable row level security",
		"revoke all on table identity.admin_sectors",
		"create function identity.assert_super_admin(p_actor_id uuid)",
		"create function identity.lookup_super_admin_credential(p_identifier text)",
		"create function identity.provision_super_admin(",
		"revoke all on function identity.provision_super_admin(text,text,text,text) from public, anon, authenticated, service_role, agritech_runtime, agritech_api",
		"set auth_version = auth_version + 1",
		"set revoked_at = pg_catalog.statement_timestamp()",
		"insert into governance.audit_logs",
		"role_code <> 'super_admin'",
		"requested_role_code <> 'super_admin'",
		"('department_admin', 'department admin')",
		"(coalesce(sector_id, '00000000-0000-0000-0000-000000000000'::uuid))",
		"(coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid))",
		"if session_user in ('agritech_runtime', 'agritech_api'",
		"errcode = 'ag002'",
		"cannot modify super admin accounts via standard status change",
	} {
		if !strings.Contains(migration, required) {
			t.Errorf("migration 007 is missing security constraint %q", required)
		}
	}
	for _, forbidden := range []string{
		"grant select, insert, update, delete on table identity.admin_",
		"grant execute on function identity.provision_super_admin(text,text,text,text) to agritech_runtime",
		"grant execute on function identity.assert_super_admin(uuid) to agritech_runtime",
		"bank a",
		"bank b",
	} {
		if strings.Contains(migration, forbidden) {
			t.Errorf("migration 007 contains forbidden clause or hardcoded demo unit %q", forbidden)
		}
	}
}

func TestLogisticsDriverMigrationMaintainsRLSAndLeastPrivilege(t *testing.T) {
	base := filepath.Join("..", "..", "..", "database")
	migrationBytes, err := os.ReadFile(filepath.Join(base, "migrations", "008_logistics_driver.sql"))
	if err != nil {
		t.Fatal(err)
	}
	migration := normalizeSQL(string(migrationBytes))
	for _, required := range []string{
		"if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then",
		"alter table logistics.driver_job_declines enable row level security",
		"alter table logistics.gps_issue_reports enable row level security",
		"revoke all on table logistics.driver_job_declines from public, anon, authenticated",
		"revoke all on table logistics.gps_issue_reports from public, anon, authenticated",
		"create or replace function logistics.is_active_driver(p_user_id uuid)",
		"create or replace function logistics.accept_driver_offer(p_delivery_id uuid)",
		"create or replace function logistics.update_driver_delivery_status(",
		"set search_path = pg_catalog, pg_temp",
		"nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid",
		"(select logistics.is_active_driver(",
		"if p_received_qty is not null and p_received_qty <= 0 then",
		"and route_status <> 'cancelled' and (driver_id is null or driver_id = v_driver_id)",
		"(r.driver_id is not null and r.driver_id <> v_driver_id) or r.route_status = 'cancelled'",
		"pg_catalog.left(pg_catalog.btrim(p_note), 240)",
		"for update",
		"insert into logistics.handovers",
		"revoke insert on table logistics.handovers from agritech_runtime",
		"revoke all on function logistics.is_active_driver(uuid) from public, anon, authenticated, service_role, agritech_api",
		"grant execute on function logistics.is_active_driver(uuid) to agritech_runtime",
		"revoke all on function logistics.accept_driver_offer(uuid) from public, anon, authenticated, service_role, agritech_api",
		"grant execute on function logistics.accept_driver_offer(uuid) to agritech_runtime",
		"revoke all on function logistics.update_driver_delivery_status(uuid, text, numeric, text) from public, anon, authenticated, service_role, agritech_api",
		"grant execute on function logistics.update_driver_delivery_status(uuid, text, numeric, text) to agritech_runtime",
	} {
		if !strings.Contains(migration, required) {
			t.Errorf("migration 008 is missing security constraint %q", required)
		}
	}
	for _, forbidden := range []string{
		"grant all on",
		"grant delete on",
		"grant select, insert, update, delete on",
		"grant update (verification_status",
		"verification_status, verified_at) on identity.driver_profiles to agritech_runtime",
		"grant insert (delivery_id, confirmed_by, event_type, confirmed_at, received_qty) on logistics.handovers",
		"create policy agritech_runtime_driver_insert_handovers",
	} {
		if strings.Contains(migration, forbidden) {
			t.Errorf("migration 008 contains overly broad or unsafe privilege %q", forbidden)
		}
	}

	postflightBytes, err := os.ReadFile(filepath.Join(base, "verification", "logistics_driver_postflight.sql"))
	if err != nil {
		t.Fatal(err)
	}
	postflight := normalizeSQL(string(postflightBytes))
	for _, required := range []string{
		"set transaction read only",
		"owner_is_not_runtime",
		"runtime_can_direct_insert_handovers",
		"has_function_privilege('agritech_runtime', p.oid, 'execute')",
		"has_function_privilege('agritech_api', p.oid, 'execute')",
		"has_function_privilege('service_role', p.oid, 'execute')",
		"api_direct_grant",
	} {
		if !strings.Contains(postflight, required) {
			t.Errorf("migration 008 postflight is missing verification check %q", required)
		}
	}

	repoBytes, err := os.ReadFile(filepath.Join("..", "modules", "logistics", "adapters", "outbound", "postgres", "driver_repository.go"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(repoBytes), `logistics.update_driver_delivery_status($1::uuid, $2::text, $3::numeric, NULLIF($4, ''))`) {
		t.Error("driver_repository.go must explicitly cast receivedQty to ::numeric when invoking update_driver_delivery_status")
	}
}

func TestLogisticsVehicleOwnerMigrationMaintainsRLSAndLeastPrivilege(t *testing.T) {
	base := filepath.Join("..", "..", "..", "database")
	migrationBytes, err := os.ReadFile(filepath.Join(base, "migrations", "009_logistics_vehicle_owner.sql"))
	if err != nil {
		t.Fatal(err)
	}
	migration := normalizeSQL(string(migrationBytes))
	for _, required := range []string{
		"if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then",
		"alter table logistics.vehicle_rentals enable row level security",
		"revoke all on table logistics.vehicle_rentals from public, anon, authenticated",
		"revoke insert, update, delete on table logistics.vehicle_rentals from agritech_runtime",
		"create or replace function logistics.is_active_vehicle_owner(p_user_id uuid)",
		"create or replace function logistics.get_owner_renter_summary(p_renter_id uuid)",
		"create or replace function logistics.approve_vehicle_rental(p_rental_id uuid)",
		"create or replace function logistics.decline_vehicle_rental(",
		"create or replace function logistics.complete_vehicle_rental_return(",
		"create or replace function logistics.set_vehicle_owner_driver_mode(p_enabled boolean)",
		"set search_path = pg_catalog, pg_temp",
		"and verification_status = 'pending'",
		"if p_odometer_km is not null and p_odometer_km < 0 then",
		"revoke all on function logistics.is_active_vehicle_owner(uuid) from public, anon, authenticated, service_role, agritech_api",
		"revoke all on function logistics.approve_vehicle_rental(uuid) from public, anon, authenticated, service_role, agritech_api",
		"revoke all on function logistics.complete_vehicle_rental_return(uuid, numeric, text) from public, anon, authenticated, service_role, agritech_api",
		"revoke all on function logistics.set_vehicle_owner_driver_mode(boolean) from public, anon, authenticated, service_role, agritech_api",
	} {
		if !strings.Contains(migration, required) {
			t.Errorf("migration 009 is missing security constraint %q", required)
		}
	}
	for _, forbidden := range []string{
		"grant all on",
		"grant delete on",
		"grant update (verification_status",
		"verification_status) on logistics.vehicles to agritech_runtime",
	} {
		if strings.Contains(migration, forbidden) {
			t.Errorf("migration 009 contains overly broad or unsafe privilege %q", forbidden)
		}
	}

	postflightBytes, err := os.ReadFile(filepath.Join(base, "verification", "logistics_vehicle_owner_postflight.sql"))
	if err != nil {
		t.Fatal(err)
	}
	postflight := normalizeSQL(string(postflightBytes))
	for _, required := range []string{
		"set transaction read only",
		"owner_is_not_runtime",
		"runtime_can_update_vehicle_verification",
		"runtime_can_direct_insert_rentals",
		"has_function_privilege('agritech_runtime', p.oid, 'execute')",
		"has_function_privilege('service_role', p.oid, 'execute')",
		"api_direct_grant",
	} {
		if !strings.Contains(postflight, required) {
			t.Errorf("migration 009 postflight is missing verification check %q", required)
		}
	}

	repoBytes, err := os.ReadFile(filepath.Join("..", "modules", "logistics", "adapters", "outbound", "postgres", "vehicle_owner_repository.go"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(repoBytes), `logistics.complete_vehicle_rental_return($1::uuid, $2::numeric, NULLIF($3::text, ''))`) {
		t.Error("vehicle_owner_repository.go must explicitly cast odometerKm to ::numeric")
	}
}

func TestInventoryWarehouseMigrationMaintainsRLSAndLeastPrivilege(t *testing.T) {
	base := filepath.Join("..", "..", "..", "database")
	migrationBytes, err := os.ReadFile(filepath.Join(base, "migrations", "010_inventory_warehouse_operator.sql"))
	if err != nil {
		t.Fatal(err)
	}
	migration := normalizeSQL(string(migrationBytes))
	for _, required := range []string{
		"if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then",
		"create or replace function inventory.is_active_warehouse_operator(p_user_id uuid)",
		"create or replace function inventory.save_warehouse_settings(",
		"create or replace function inventory.record_warehouse_stock_movement(",
		"set search_path = pg_catalog, pg_temp",
		"revoke insert, update, delete on table inventory.warehouses from agritech_runtime",
		"revoke insert, update, delete on table inventory.stock_movements from agritech_runtime",
		"revoke insert, update, delete on table inventory.storage_bookings from agritech_runtime",
		"revoke all on function inventory.is_active_warehouse_operator(uuid) from public, anon, authenticated, service_role, agritech_api",
		"revoke all on function inventory.save_warehouse_settings(text, text, text, text, numeric, numeric, text) from public, anon, authenticated, service_role, agritech_api",
		"revoke all on function inventory.record_warehouse_stock_movement(text, text, numeric, text, text, text, text, text, text, text) from public, anon, authenticated, service_role, agritech_api",
		"posting_status = 'posted'",
	} {
		if !strings.Contains(migration, required) {
			t.Errorf("migration 010 is missing security constraint %q", required)
		}
	}
	for _, forbidden := range []string{
		"grant all on",
		"grant delete on",
		"grant update (verification_status",
		"grant insert (",
	} {
		if strings.Contains(migration, forbidden) {
			t.Errorf("migration 010 contains overly broad or unsafe privilege %q", forbidden)
		}
	}

	postflightBytes, err := os.ReadFile(filepath.Join(base, "verification", "inventory_warehouse_operator_postflight.sql"))
	if err != nil {
		t.Fatal(err)
	}
	postflight := normalizeSQL(string(postflightBytes))
	for _, required := range []string{
		"set transaction read only",
		"owner_is_not_runtime",
		"runtime_can_update_warehouse_verification",
		"runtime_can_direct_insert_movements",
		"has_function_privilege('agritech_runtime', p.oid, 'execute')",
		"has_function_privilege('service_role', p.oid, 'execute')",
		"api_direct_grant",
	} {
		if !strings.Contains(postflight, required) {
			t.Errorf("migration 010 postflight is missing verification check %q", required)
		}
	}

	repoBytes, err := os.ReadFile(filepath.Join("..", "modules", "inventory", "adapters", "outbound", "postgres", "repository.go"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(repoBytes), `$5::numeric, $6::numeric, $7::text`) ||
		!strings.Contains(string(repoBytes), `$1::text, $2::text, $3::numeric`) {
		t.Error("inventory repository must explicitly cast numeric/text RPC arguments")
	}
}

func TestAcceptAdminInvitationAmbiguityFixMigration(t *testing.T) {
	base := filepath.Join("..", "..", "..", "database")
	migrationBytes, err := os.ReadFile(filepath.Join(base, "migrations", "011_fix_accept_admin_invitation_ambiguity.sql"))
	if err != nil {
		t.Fatal(err)
	}
	migration := normalizeSQL(string(migrationBytes))

	for _, required := range []string{
		"if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then",
		"c.conname = 'user_roles_pkey'",
		"create or replace function identity.accept_admin_invitation_new_user(",
		"returns table (user_id uuid, expires_at timestamptz)",
		"security definer",
		"set search_path = pg_catalog, identity, governance, pg_temp",
		"returning identity.users.id into new_user_id",
		"insert into identity.user_roles (user_id, role_code, assigned_by)",
		"on conflict on constraint user_roles_pkey do nothing",
		"insert into identity.gov_profiles (user_id) values (new_user_id) on conflict do nothing",
		"insert into identity.admin_assignments (",
		"update identity.admin_invitations i",
		"where i.id = inv.id",
		"returning identity.sessions.expires_at into expires_at",
		"revoke all on function identity.accept_admin_invitation_new_user(bytea,text,bytea,text,text,bytea) from public, anon, authenticated, service_role, agritech_api",
		"grant execute on function identity.accept_admin_invitation_new_user(bytea,text,bytea,text,text,bytea) to agritech_runtime",
	} {
		if !strings.Contains(migration, required) {
			t.Errorf("migration 011 is missing required clause %q", required)
		}
	}

	// Regression check: the unqualified ON CONFLICT (user_id, role_code) clause
	// collided with RETURNS TABLE (user_id uuid, expires_at timestamptz) (SQLSTATE 42702).
	fnStart := strings.Index(migration, "create or replace function identity.accept_admin_invitation_new_user")
	if fnStart < 0 {
		t.Fatal("migration 011 is missing accept_admin_invitation_new_user function body")
	}
	fnBody := migration[fnStart:]
	if strings.Contains(fnBody, "on conflict (user_id, role_code)") {
		t.Error("migration 011 function body still contains ambiguous on conflict (user_id, role_code) clause")
	}

	postflightBytes, err := os.ReadFile(filepath.Join(base, "verification", "super_admin_invitation_fix_postflight.sql"))
	if err != nil {
		t.Fatal(err)
	}
	postflight := normalizeSQL(string(postflightBytes))
	for _, required := range []string{
		"set transaction read only",
		"user_roles_pkey",
		"uses_pk_constraint_conflict",
		"has_ambiguous_on_conflict",
		"has_function_privilege('agritech_runtime', p.oid, 'execute')",
		"has_function_privilege('agritech_api', p.oid, 'execute')",
	} {
		if !strings.Contains(postflight, required) {
			t.Errorf("migration 011 postflight is missing check %q", required)
		}
	}

	integrationBytes, err := os.ReadFile(filepath.Join(base, "tests", "super_admin_invitation_acceptance_integration.sql"))
	if err != nil {
		t.Fatal(err)
	}
	integration := normalizeSQL(string(integrationBytes))
	for _, required := range []string{
		"begin;",
		"rollback;",
		"accept_admin_invitation_new_user",
		"agriculture_officer",
		"gov_profiles",
		"28000",
		"23505",
		"ag002",
	} {
		if !strings.Contains(integration, required) {
			t.Errorf("migration 011 integration SQL is missing scenario %q", required)
		}
	}
}

func TestCroplandMigrationRestrictsRuntimeGrantsAndRLS(t *testing.T) {
	base := filepath.Join("..", "..", "..", "database")
	migrationBytes, err := os.ReadFile(filepath.Join(base, "migrations", "012_cropland_runtime_and_workflows.sql"))
	if err != nil {
		t.Fatal(err)
	}
	migration := normalizeSQL(string(migrationBytes))

	for _, required := range []string{
		"create function crop_land.current_actor_uuid()",
		"create function crop_land.current_actor_has_role(p_roles text[])",
		"create function crop_land.ensure_actor_farmer_profile()",
		"security definer",
		"set search_path = pg_catalog, crop_land, identity, pg_temp",
		"set search_path = pg_catalog, crop_land, pg_temp",
		"revoke all on function crop_land.current_actor_uuid() from public, anon, authenticated, service_role, agritech_api",
		"grant execute on function crop_land.current_actor_uuid() to agritech_runtime",
		"grant usage on schema crop_land to agritech_runtime",
		"revoke all on all tables in schema crop_land from agritech_runtime",
		"create policy agritech_runtime_select_land_plots on crop_land.land_plots",
		"create policy agritech_runtime_insert_land_plots on crop_land.land_plots",
		"create policy agritech_runtime_update_land_plots on crop_land.land_plots",
		"create policy agritech_runtime_select_land_agreements on crop_land.land_agreements",
		"create policy agritech_runtime_select_cultivation_plans on crop_land.cultivation_plans",
		"create policy agritech_runtime_select_crops on crop_land.crops",
		"create policy agritech_runtime_select_crop_observations on crop_land.crop_observations",
		"create policy agritech_runtime_select_harvests on crop_land.harvests",
		"land_plots_availability_verified_chk",
	} {
		if !strings.Contains(migration, required) {
			t.Errorf("migration 012 is missing cropland security constraint %q", required)
		}
	}

	for _, unsafe := range []string{
		"grant select, insert, update, delete",
		"grant all on all tables",
		"grant delete",
		"grant truncate",
	} {
		if strings.Contains(migration, unsafe) {
			t.Errorf("migration 012 contains broad or destructive privilege %q", unsafe)
		}
	}

	for _, name := range []string{"cropland_preflight.sql", "cropland_postflight.sql"} {
		script, err := os.ReadFile(filepath.Join(base, "tests", name))
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(normalizeSQL(string(script)), "set transaction read only") {
			t.Errorf("%s is not explicitly read-only", name)
		}
	}

	integrationBytes, err := os.ReadFile(filepath.Join(base, "tests", "cropland_integration.sql"))
	if err != nil {
		t.Fatal(err)
	}
	integration := normalizeSQL(string(integrationBytes))
	for _, required := range []string{
		"begin;",
		"rollback;",
		"publishing an unverified plot unexpectedly succeeded",
		"cross-farmer lease agreement access was not filtered",
		"crop insert against unapproved plan unexpectedly succeeded",
		"cross-farmer agronomic task access was not filtered",
		"harvest violating active PHI unexpectedly succeeded",
		"access to market schema unexpectedly succeeded",
	} {
		if !strings.Contains(integration, normalizeSQL(required)) {
			t.Errorf("cropland integration SQL is missing security case %q", required)
		}
	}

	extBytes, err := os.ReadFile(filepath.Join(base, "migrations", "013_cropland_extensions.sql"))
	if err != nil {
		t.Fatal(err)
	}
	ext := normalizeSQL(string(extBytes))
	for _, required := range []string{
		"create table crop_land.agronomic_tasks",
		"create table crop_land.soil_readings",
		"create table crop_land.input_applications",
		"alter table crop_land.agronomic_tasks enable row level security",
		"alter table crop_land.soil_readings enable row level security",
		"alter table crop_land.input_applications enable row level security",
		"create function crop_land.max_safe_harvest_date(p_crop_id uuid)",
		"create function crop_land.can_read_harvest_passport(p_crop_id uuid, p_actor_id uuid)",
		"set search_path = pg_catalog, crop_land, pg_temp",
		"revoke all on function crop_land.max_safe_harvest_date(uuid) from public, anon, authenticated, service_role, agritech_api",
		"harvest_date >= coalesce(crop_land.max_safe_harvest_date(crop_id), harvest_date)",
	} {
		if !strings.Contains(ext, required) {
			t.Errorf("migration 013 is missing security constraint %q", required)
		}
	}
	for _, unsafe := range []string{
		"grant select, insert, update, delete",
		"grant all on all tables",
		"grant delete",
		"grant truncate",
	} {
		if strings.Contains(ext, unsafe) {
			t.Errorf("migration 013 contains broad or destructive privilege %q", unsafe)
		}
	}
	for _, name := range []string{"cropland_013_preflight.sql", "cropland_013_postflight.sql"} {
		script, err := os.ReadFile(filepath.Join(base, "tests", name))
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(normalizeSQL(string(script)), "set transaction read only") {
			t.Errorf("%s is not explicitly read-only", name)
		}
	}
}
