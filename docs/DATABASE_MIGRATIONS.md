# Database migrations

## Current shared Supabase database state (Updated 2026-12-20)

All 16 existing migration files in `database/migrations/` have been **applied** to the shared Supabase development database (confirmed by project lead/DBA). **Never modify, rename, delete, or rerun any of the applied files below.**

### Applied migration inventory

1. `001_initial_schema.sql` — baseline schemas, tables, PostGIS extension, and RLS enablement (applied)
2. `002_identity_runtime.sql` — restricted `agritech_runtime` role and identity RLS (applied)
3. `003_identity_api_login.sql` — `agritech_api` login role (applied)
4. `004_firebase_go_auth.sql` — Firebase/Go authentication and sessions (applied)
5. `005_registration_roles_and_availability.sql` — registration availability and dev roles (applied)
6. `006_public_registration_roles.sql` — 7-role public registration allowlist (applied)
7. `007_super_admin_portal.sql` — Super Admin portal, invitations, assignments, and audit logs (applied)
8. `007_buyer_workspace.sql` — Buyer workspace runtime grants, workflows, and RLS (applied — historical duplicate `007` prefix from PR #9; retained verbatim)
9. `008_logistics_driver.sql` — Logistics Driver workflows and RLS (applied)
10. `008_shared_marketplace_and_seller_workspace.sql` — Shared marketplace & Seller workspace workflows and RLS (applied — historical duplicate `008` prefix from PR #9; retained verbatim)
11. `009_logistics_vehicle_owner.sql` — Logistics Vehicle Owner workflows and RLS (applied)
12. `009_fix_rls_recursion_and_cropland_policies.sql` — RLS recursion fix & cropland policy updates (applied — historical duplicate `009` prefix from PR #9; retained verbatim)
13. `010_inventory_warehouse_operator.sql` — Inventory Warehouse Operator workflows and RLS (applied)
14. `011_fix_accept_admin_invitation_ambiguity.sql` — fixes SQLSTATE `42702` in `identity.accept_admin_invitation_new_user` (applied)
15. `012_cropland_runtime_and_workflows.sql` — Crop & Land runtime grants, workflows, and RLS (applied)
16. `013_cropland_extensions.sql` — Crop & Land tasks, soil readings, input/PHI ledger, and harvest passport (applied)

> **Important rules for all future migrations (`014+`):**
> - All new schema changes MUST start sequentially at **`014_<module>_<short_description>.sql`** (next available prefix).
> - **Reserve the next migration number** in the team Jira/tracker before creating a new SQL file so two developers never produce duplicate prefixes again.
> - Never run new migrations or fixture SQL tests against the shared Supabase database without explicit DBA/owner approval. Test against an isolated local/disposable PostgreSQL + PostGIS instance first.
> - Review preflight/postflight scripts in `database/tests/` and `database/verification/` before applying any new migration to shared environments.

## Historical deployment notes (`001`–`006`)

The sections below preserve the original verification and deployment record for `001`–`006` (retained as a runbook for provisioning fresh/staging environments). Do not rerun any already-applied migration on the shared development Supabase project.

## Restricted identity runtime deployment

`database/migrations/002_identity_runtime.sql` and `database/migrations/003_identity_api_login.sql` were applied separately to the shared Supabase development project on 2026-11-25 after the database owner approved proceeding without disposable-PostgreSQL validation. Do not rerun them there. They are retained as migration history for other environments. Migration 001 remains the established baseline; never rerun it on the shared project. Do not use the project owner, `postgres`, Supabase `service_role`, or another privileged role as the permanent backend identity.

002 creates `agritech_runtime` as `NOLOGIN`, `NOINHERIT`, `NOBYPASSRLS`, without administrative attributes or parent memberships. It grants the identity columns and operations used by the current Go repository only. Its policies permit active person accounts to create their own profile and the supported public registration roles; farmer, buyer, and driver subtype inserts also require the corresponding role row. It grants no schema access to the other six modules. The migration fails closed if it finds effective `PUBLIC` privileges on application schemas, tables/columns, functions, or relevant default ACLs.

003 creates a passwordless `agritech_api` login and grants membership in `agritech_runtime`. It refuses pre-existing roles or an unsafe runtime group. No password is stored in either migration.

## Preflight and development deployment results

The read-only preflight ran in a read-only PostgreSQL transaction before either migration. It reported PostgreSQL 17.12; `postgres` was not a superuser and could create roles; all seven application schemas and all 16 expected identity tables existed; RLS was enabled on each identity table; neither runtime role existed; and there were no application schema/table/column/function grants or relevant default ACLs for `PUBLIC`. Database-level `PUBLIC CONNECT` and `TEMPORARY` were present, while `CREATE` was not. The `service_role` grants reported by preflight are expected and were not changed.

Both migrations committed successfully. The postflight queries then confirmed the restricted role attributes, exactly one membership from `agritech_api` to `agritech_runtime`, no application objects owned by either runtime role, API schema `USAGE` only on `identity`, all expected identity column grants effective, no extra table/column grants, no application functions executable by `PUBLIC`, and RLS still enabled. Supabase reports `postgres` as an administrator member of the created roles; the membership direction is from the administrator into the app roles, not from either app role into a privileged role. The migrations contain only role, grant, and policy DDL; they did not modify or delete existing application rows.

The rollback identity authorization integration SQL was also executed against the shared development project after confirming its fixture UUIDs were absent and `auth.users` had no non-internal triggers. It passed the own/cross-user, role-assignment, status, subtype-role, module-isolation, retry, and transaction-local subject checks. The final rollback verification found zero fixture rows and confirmed the temporary administrator-to-API `SET` membership option was restored to `false`.

The `agritech_api` role was created without a password. The restricted login password and runtime connection string must be configured only in the local root `.env` or a managed secret store. Verify the connection with `go -C backend run ./cmd/dbcheck`; do not paste, print, or commit the URL. The restructure did not change database credentials or Supabase configuration.

## Firebase/Go authentication migration 004 (applied)

`database/migrations/004_firebase_go_auth.sql` has been applied successfully to the shared Supabase development database and its postflight checks passed. Do not rerun it. Its migration history is preserved unchanged.

The migration adds `identity.users` and backfills every existing `identity.profiles.id` unchanged. It replaces only the profile primary-key FK to `auth.users` with an FK to the internal identity table; child-table foreign keys to profiles, roles, and role-specific profiles remain unchanged. Existing `auth.users` records are not deleted or rewritten. Profiles without a corresponding Supabase Auth user are reported by preflight and must be investigated rather than repaired automatically.

No Supabase user is silently linked to Firebase: the migration creates no Firebase UID, password hash, or session for legacy accounts. New registration is rejected if its normalized phone already appears in `auth.users.phone` or an existing profile contact number. A legacy user must complete a future explicit account-migration process, including fresh phone verification and conflict resolution, before a Firebase identity or Go password is attached. Profileless Supabase Auth users remain only in `auth.users`.

The Firebase UID mapping, Argon2id credential, session, and verification-challenge tables all have RLS enabled, no direct runtime table grants, and no direct-access policies. Pinned-search-path `SECURITY DEFINER` functions put `pg_temp` last and are the only runtime entry points; they are executable through `agritech_runtime`, not directly by `PUBLIC`, Supabase client roles, or `agritech_api`. Firebase challenges store only SHA-256 digests, are purpose-bound (`registration` or `recovery`), expire after five minutes, and are consumed transactionally. Registration creates the internal UUID, verified mapping, credential, profile, requested public roles/subprofiles, and initial session in one function transaction. Sessions store only SHA-256 token digests and expire absolutely eight hours after creation; token rotation does not extend that lifetime.

The Go service verifies Firebase tokens and computes Argon2id hashes; the database validates the encoded hash format but does not verify tokens or hash passwords. The Go implementation uses Argon2id v=19 with `m=65536 KiB`, `t=3`, `p=1`, a 16-byte random salt, and a 32-byte digest. The database bounds accepted parameters to memory 19,456–99,999 KiB, time cost 2–10, parallelism 1–8, salt at least 16 bytes, and digest at least 32 bytes.

Preflight reports malformed or colliding legacy phone values without returning phone values. Registration reserves normalized numbers found on legacy Auth users or profiles; it does not link them. The Go API startup check now also requires migration 005's availability/challenge functions, challenge authorization column, and expanded role registration support. Password-hash parameter upgrades and the explicit legacy-account migration flow still need separate design and approval. The current Go request limiter is process-local; production deployments with multiple replicas need an additional shared/edge rate limit.

The existing 004 integration SQL is fixture-only: it tests atomic registration/role assignment, purpose and single-use challenges, login lookup, password recovery, auth-version race protection, eight-hour sessions/rotation, restricted grants, and rollback cleanup. Run it only on a disposable migrated database or an explicitly approved fresh development database. No destructive down migration is provided. If the Go deployment must be rolled back, disable the new auth path while retaining these tables/data; do not drop credentials or sessions.

## Registration/role migration 005 (applied)

`database/migrations/005_registration_roles_and_availability.sql` adds the missing canonical role codes, a default-false development-role authorization field on protected Firebase challenges, a non-cacheable account-availability function, and a challenge-creation function that checks duplicates again after OTP. Historically, its atomic registration function accepted all 19 defined role codes, with privileged roles requiring a development-authorized challenge. Migration 005 has been applied to the shared development database together with its preflight, postflight, and integration verification. Migration 006 narrows that registration function to the public allowlist. Do not reapply or modify migration 005.

`database/migrations/006_public_registration_roles.sql` replaces only the atomic registration function's accepted-role policy. It permits exactly `farmer`, `landowner`, `seller`, `buyer`, `vehicle_owner`, `driver`, and `warehouse_operator`, even when a registration challenge carries development-role authorization. It does not remove role definitions, change existing assignments, alter table grants or RLS, or change privileged accounts. This migration has not been applied to shared Supabase; it must be reviewed and applied by an approved database administrator in each target environment before deploying the updated Go application. The Go identity module readiness check refuses to start until it sees the restricted registration function.

The updated `database/tests/identity_auth_integration.sql` adds database regression assertions for every non-public role, an unknown role, mixed public/privileged roles, and a development-authorized challenge. It also confirms that all seven public roles can still be assigned together. Run it only on a disposable migrated database or an explicitly approved fresh development database; never run it against shared Supabase without approval.

The role-specific subtype mapping is intentionally conservative: Farmer, Buyer, Driver, Exporter, and Input Manufacturer use their existing subtype tables; Regulatory Authority and the Agriculture, Land Registry, Environmental, and Consumer Affairs officers use the existing generic government profile. Landowner, Seller, Transport Requester, Vehicle Owner, Warehouse Operator, Financial Institution, Bank Officer, Super Admin, and Auditor have no dedicated identity subtype tables. Financial Institution remains a distinct role from Bank Officer; no speculative cross-mapping or permission grants are made.

## Exact execution and verification order for another environment

1. **Keep the database administrator identity separate.** Use a database owner/admin account only to review and apply the migrations. Keep its credentials out of application configuration and source control.
2. **Run the read-only preflight** in `database/verification/identity_runtime_preflight.sql` using a PostgreSQL client or Supabase SQL Editor. Do not proceed if required schemas/tables are missing, expected identity tables do not have RLS enabled, the requested role names already exist, application objects are owned by either runtime-role name, or unexpected `PUBLIC`/role grants appear. Review database-level `CONNECT`, `CREATE`, and `TEMPORARY` privileges separately; PostgreSQL commonly grants `CONNECT` and `TEMPORARY` to `PUBLIC`, which do not give access to application schemas or tables.
3. **Review the administrator results.** The executing role must be able to create roles, and it must own the relevant identity tables (or otherwise have the authority required to create policies and grant privileges). Stop if role ownership, grants, or schema state differs from the reviewed baseline; do not make cleanup changes automatically.
4. **Apply 002 once** with the approved administrative identity. It is transactional. A failed statement aborts the migration; do not retry until the cause and any pre-existing objects are reviewed.
5. **Apply 003 once** only after 002 succeeds. It is also transactional and creates the login without a password.
6. **Set the `agritech_api` password interactively** as described below. Do not place it in SQL, a shell command, command-line argument, SQL Editor history, or source control.
7. **Run the read-only postflight** in `database/verification/identity_runtime_postflight.sql`. Expected results: `agritech_runtime` is `NOLOGIN`, `NOINHERIT`, and `NOBYPASSRLS`; `agritech_api` can log in, has no administrative attributes, and has only `agritech_runtime` membership; neither owns application objects; API `USAGE` is true only for `identity`; no unexpected table-level or column-level privileges appear; the expected identity column grants are effective; RLS is enabled; and no application-schema function is executable by `PUBLIC`.
8. **Only after reviewing postflight**, update the local root `.env` or managed secret store to use the restricted login and verify it with `go -C backend run ./cmd/dbcheck`. Never paste or print the connection URL. The backend requires TLS verification and the configured Supabase CA certificate.

Use the Supabase shared Session pooler on port `5432`. For a custom PostgreSQL role, the username format is `agritech_api.<project-ref>`; use the hostname and database name shown by the Supabase Dashboard's Connect panel. URL-encode password characters in `DATABASE_URL`. See [Supabase: Connect to Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres).

## Secure password setup in Supabase

The Supabase Dashboard's Database Settings password control changes the project `postgres` role password; it is not the control for this custom runtime login. After 003 creates `agritech_api`, use a trusted `psql` client over the TLS-verified Supabase Session pooler and connect as an authorized administrator without putting that administrator password in the URI or command line. Supply the verified Supabase CA certificate using `PGSSLROOTCERT` and set `PGSSLMODE=verify-full`. When connected, run:

```text
\password agritech_api
```

`psql` prompts for the new password twice and avoids placing the cleartext password in command history or server logs. Generate a unique password in a password manager and keep it there. If `psql` is not installed on the operator's machine, install/use a trusted PostgreSQL client before proceeding; the SQL Editor cannot run this `psql` meta-command. See [PostgreSQL `psql` password command](https://www.postgresql.org/docs/current/app-psql.html) and [Supabase Postgres roles](https://supabase.com/docs/guides/database/postgres/roles).

On Windows, install the PostgreSQL 17-or-newer client tools from the [official PostgreSQL Windows downloads](https://www.postgresql.org/download/windows/) page. In the installer, select **Command Line Tools** only; do not install the server, pgAdmin, or Stack Builder. Then use PowerShell, substituting the pooler host, project ref, and local CA path from the existing setup:

```powershell
$env:PGSSLMODE = "verify-full"
$env:PGSSLROOTCERT = "C:\path\to\supabase-ca.crt"
& "C:\Program Files\PostgreSQL\17\bin\psql.exe" -W "host=<session-pooler-host> port=5432 dbname=postgres user=postgres.<project-ref>"
```

`-W` prompts for the administrator connection password. At the `psql` prompt, run `\password agritech_api`, enter the new password when prompted, then `\q`. Do not put either password in the command. Clear the temporary client settings afterward with `Remove-Item Env:PGSSLMODE, Env:PGSSLROOTCERT`.

Configure the local root `.env` `DATABASE_URL` with the Session pooler username `agritech_api.<project-ref>` and the password URL-encoded locally, for example `postgresql://agritech_api.<project-ref>:<url-encoded-password>@<session-pooler-host>:5432/postgres?sslmode=verify-full`. Leave the existing `SUPABASE_DB_CA_CERT` value unchanged. Then, from `backend`, run `go run ./cmd/dbcheck`; it must report all runtime-role checks true. Never paste or print the connection URL. `DATABASE_URL` is the only application database credential. Keep `.env.example` placeholders only and do not use administrator credentials for the backend.

## Migration 005 deployment sequence (completed on shared development)

Migration 004 is already applied; do not rerun it. Migration 005 is also applied to the shared development database and must not be re-executed there. The sequence below is retained for deploying to another environment. From the repository root, run its read-only preflight as an authorized administrator:

```powershell
psql -W "host=<session-pooler-host> port=5432 dbname=postgres user=<approved-admin>" -v ON_ERROR_STOP=1 -f database/tests/identity_roles_preflight.sql
```

Stop and investigate any unexpected schema, RLS, grant, runtime-role, or migration-object result. First test 005 on a disposable PostgreSQL/Supabase-local database:

```powershell
psql -W "host=<disposable-db-host> port=<port> dbname=<disposable-db> user=<disposable-admin>" -v ON_ERROR_STOP=1 -f database/migrations/005_registration_roles_and_availability.sql
psql -W "host=<disposable-db-host> port=<port> dbname=<disposable-db> user=<disposable-admin>" -v ON_ERROR_STOP=1 -f database/tests/identity_roles_postflight.sql
psql -W "host=<disposable-db-host> port=<port> dbname=<disposable-db> user=<disposable-admin>" -v ON_ERROR_STOP=1 -f database/tests/identity_roles_integration.sql
```

The rollback integration must pass all assertions, report fixture rollback, and restore temporary API-role membership. For another environment, after explicit owner approval, apply 005 once to the intended database, then immediately run its postflight:

```powershell
psql -W "host=<session-pooler-host> port=5432 dbname=postgres user=<approved-admin>" -v ON_ERROR_STOP=1 -f database/migrations/005_registration_roles_and_availability.sql
psql -W "host=<session-pooler-host> port=5432 dbname=postgres user=<approved-admin>" -v ON_ERROR_STOP=1 -f database/tests/identity_roles_postflight.sql
```

Do not run the fixture integration test against the shared development database again; its earlier execution already passed. The Go API's startup check requires migration 005 and its restricted grants; the shared development database already satisfies this requirement. For another environment, only start/deploy the updated API after postflight succeeds. Keep the existing restricted `DATABASE_URL` for the application. Do not use the admin connection for application runtime.

## Offline authorization test

`database/tests/identity_runtime_integration.sql` is intended for a disposable PostgreSQL/Supabase-local database. A shared development project may be used only with explicit owner approval, after confirming its fixture UUIDs are absent and `auth.users` has no non-internal triggers; never run it against production. It wraps fixtures and a temporary `SET ROLE` membership-option change in one transaction and rolls everything back. It tests own/cross-user profile access, privileged and cross-user role assignment, the three role-gated subtype inserts, suspended/deactivated account restrictions, module-schema isolation, retry behavior, and transaction-local subject cleanup. It requires `psql` unless run by an equivalent client that removes the psql meta-command while retaining the same transaction. Static Go checks for the scripts are not a substitute for executing this SQL against PostgreSQL.

## Recovery

If either migration fails before commit, its transaction rolls back; save the error, inspect the preflight output, and stop. Do not rerun after an ambiguous connection loss until role and object state are checked with the read-only preflight.

If 003 has committed but the application is not enabled, disable the login with `ALTER ROLE agritech_api NOLOGIN` until review is complete. For an approved rollback, first stop backend instances and inspect active sessions/dependencies, then revoke `agritech_runtime` membership from `agritech_api` and drop the login only after confirming it owns no objects and has no other dependencies. Reverting 002 requires removing only its named policies and exact grants, then dropping `agritech_runtime` after 003 has been removed and dependencies have been inspected. Do not drop or recreate baseline tables, reset the database, or automatically roll back unrelated grants/policies.

## Identity and future module access

The API sets `request.jwt.claim.sub` with `set_config(..., true)` inside each database transaction using the user UUID loaded from a valid Go-managed session. The value expires at transaction end, preventing pooled-connection subject leakage. A compromised trusted API process can set this custom claim, so RLS is defense-in-depth; authorization and ownership checks still belong in the application. Organization-account creation is unsupported: self-registration is restricted to `account_type='person'`; institutional and organization roles require a future controlled workflow. Registration challenges are consumed only when the atomic registration succeeds; successful challenges cannot be replayed.

The seven modules share one backend and one runtime group, so every new grant expands the capabilities of the whole API process. As each module is implemented, add a reviewed, module-owned migration with only concrete schema/table/column operations and actor/tenant RLS policies; never grant schema-wide CRUD or table ownership. Verify inherited access through `PUBLIC`, default ACLs, and role memberships, including function `EXECUTE` (PostgreSQL grants this to `PUBLIC` by default). Revoke `PUBLIC` function access for any new application-schema functions unless public execution is explicitly reviewed. Add offline authorization tests for permitted access, cross-user/tenant denial, and cross-module denial before requesting approval.

Modules and schemas: `identity`, `crop_land`, `market`, `logistics`, `inventory`, `governance`, and `payment`. Never amend migration 001. Ordinary CI must not connect to production.
