# Development setup

## Requirements

- Go 1.26.0 or newer, matching `backend/go.mod`
- Node.js 22+ and npm for the Next.js frontend, tests, and local frontend server
- PostgreSQL/Supabase credentials in the local environment only
- Firebase Phone Authentication enabled for the AgriTech Firebase project, with phone sign-in and the frontend's authorized domain configured

Docker is intentionally not used. The application runs as a Go API server plus a Next.js frontend server; the browser sees one origin through a reverse proxy in production.

## Repository layout after setup

```text
.env, .env.example                 root Go configuration; .env is Git-ignored
frontend/                          Next.js App Router client and npm tooling
frontend/.env.local                Next.js local configuration; Git-ignored
frontend/src/, frontend/public/    React source and preserved brand assets
backend/                           Go server and modules
database/                          migrations, verification, tests
docs/                              this documentation
```

## Environment

Copy `.env.example` to `.env` and set values locally. The Go API locates the root `.env` relative to its source/executable even when launched from `backend/`. Production skips `.env` and must receive configuration through the process environment or a secret manager. Process environment values take precedence in non-production.

The browser talks to Next.js on `APP_ORIGIN=http://localhost:3000`. Go runs on `API_HOST=127.0.0.1` and `API_PORT=8080`, and Next.js rewrites `/api/*` to it. `APP_ORIGIN` is the browser-facing origin, not the internal Go port, because Go validates the `Origin` header on state-changing requests.

Copy `frontend/.env.example` to `frontend/.env.local` and set `BACKEND_API_ORIGIN=http://127.0.0.1:8080` plus the public `NEXT_PUBLIC_FIREBASE_*` values. `BACKEND_API_ORIGIN` is server-only; never prefix it with `NEXT_PUBLIC_`.

Required Go values: `DATABASE_URL` for the restricted Supabase PostgreSQL runtime login and `FIREBASE_PROJECT_ID=agritech-area35`. `SUPABASE_DB_CA_CERT` is optional for local PostgreSQL; use the absolute path to the downloaded Supabase project CA when connecting to Supabase. TLS 1.2+, certificate and hostname verification are enforced for remote database connections. The backend verifies Firebase ID tokens with Google's public signing certificates and does not need a Firebase service-account key. The frontend Firebase web configuration is public client configuration; never put admin credentials in frontend files.

Development role testing is disabled unless `DEV_ROLE_ASSIGNMENT_ENABLED=true` and `DEV_ROLE_TESTER_FIREBASE_UIDS` contains comma-separated, explicitly approved Firebase UIDs. It is rejected in production, and administrative roles are authorized only for registration challenges created after the backend verifies an allowlisted Firebase UID. Do not enable this for ordinary users or rely on browser flags/localhost checks.

Use a dedicated database login that is a member of restricted `agritech_runtime`. Never use `postgres`, `service_role`, or another privileged role as the permanent backend identity. Do not put credentials in chat, commits, logs, or `.env.example`. Migrations 001–005 were already applied to the shared development project; do not rerun or modify them. Migration 005 adds registration availability and role authorization; its preflight, postflight, and integration scripts were executed previously. The API requires 005 to start.

## Exact Windows setup commands

From a PowerShell prompt in the repository root:

```powershell
cd C:\Users\ASUS\Documents\agritech
git status --short
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

If `go` is not on PATH for this session:

```powershell
$env:Path += ";C:\Program Files\Go\bin"
```

Install the Next.js dependencies and run its checks:

```powershell
cd C:\Users\ASUS\Documents\agritech\frontend
npm ci
npm run check
npm test
npm run build
```

Start the Go API in one terminal:

```powershell
cd C:\Users\ASUS\Documents\agritech\backend
go test ./...
go vet ./...
go build ./...
go run ./cmd/dbcheck
go run ./cmd/api
```

Start Next.js in a second terminal:

```powershell
cd C:\Users\ASUS\Documents\agritech\frontend
npm run dev
```

Open <http://localhost:3000>. `GET /health` and `GET /ready` on Go are proxied through `/health` and `/ready`; the same applies to `/api/*`. Unauthenticated `/dashboard` redirects to `/login?next=%2Fdashboard`. Unimplemented module APIs return `503`; unknown paths return `404`. Stop each server with `Ctrl+C`.

## Frontend workflow

The Next.js server is a real part of the local and production runtime, but it is not a business backend. Page routes render React; `src/lib/api.ts` calls same-origin `/api/*`; Go owns business logic and authorization.

```powershell
cd C:\Users\ASUS\Documents\agritech\frontend
npm run dev            # local server on :3000
npm run check          # TypeScript + ESLint + Prettier check
npm test               # Vitest
npm run test:e2e:install   # once per machine
npm run test:e2e       # Playwright; starts `next dev` unless E2E_BASE_URL is set
npm run build          # production build (standalone output)
```

The checked-in Playwright suite stubs Go API responses for isolated UI coverage; it does not send
SMS, create shared database records, or validate live Firebase/Go integration.

`output: 'standalone'` means `next start` is not supported. For a local production smoke
test, follow the standalone copy-and-run steps in the README production section instead.

Every API call must go through `src/lib/api.ts` and keep the existing Go contract. Feature code belongs under `src/features/<module>/`; do not import another feature's internals or create Next.js API routes that duplicate Go behaviour. The authenticated dashboard gets the user and assigned roles from `/api/auth/me`; role switching only shows assigned roles, and the selected role controls the visible module links. Implemented Crop & Land, Logistics, and Inventory workspaces render under `/dashboard/cropland`, `/dashboard/logistics`, and `/dashboard/inventory`, while remaining module areas render a shared "Coming soon" placeholder.

## Firebase test phones and local authentication

In Firebase Console, open **Authentication → Sign-in method → Phone** and configure a Firebase test phone number and test code for `agritech-area35` when SMS delivery is not appropriate. Use only a test number/code registered in that project; do not add codes to source, `.env.example`, or frontend logic. For live SMS, enable Phone Authentication and configure the authorized browser domain. There is no fixed-code or development OTP bypass in AgriTech.

Registration checks the number through Go before sending OTP. The availability endpoint is same-origin, non-cacheable, and rate-limited to reduce account-enumeration abuse; availability still reveals whether an account exists, so production deployments with multiple replicas also need a trusted gateway/shared limiter. Duplicate checks remain after OTP and in the atomic database registration.

The Firebase ID token is sent to Go, verified against Google's signing certificates, and exchanged for a five-minute, single-use, purpose-bound challenge. Registration creates the internal UUID, verified phone mapping, Argon2id password hash, selected roles, and initial eight-hour session atomically. Recovery changes the password, increments the authentication version, and revokes existing sessions atomically. Go session cookies are HttpOnly, SameSite=Strict, and Secure in production; session tokens are stored only as SHA-256 digests in PostgreSQL.

Existing Supabase Auth users and profile UUIDs are preserved by migration 004. No identity is automatically linked to Firebase and phone numbers belonging to legacy accounts cannot be registered. A separately approved account-migration process is required. Migration 005 is applied to the shared development database; do not reapply or modify it. See [docs/AUTHENTICATION.md](./AUTHENTICATION.md) and [docs/DATABASE_MIGRATIONS.md](./DATABASE_MIGRATIONS.md).

### Authorized development role testing

Migration 005 is already applied to the shared development database. An administrator can obtain each tester's Firebase UID from Firebase Authentication users and explicitly add it to the local `.env` allowlist. Set `APP_ENV=development`, `DEV_ROLE_ASSIGNMENT_ENABLED=true`, and `DEV_ROLE_TESTER_FIREBASE_UIDS=<approved-uid[,approved-uid...]>`, then restart the Go API. Only a verified ID token for an allowlisted UID receives an administrative-role-enabled registration challenge. Do not copy the toggle into frontend settings, use localhost as authorization, or enable this in production; return the toggle to `false` when testing is complete. Permission grants are not created by registration, so role-specific module operations still require their separately reviewed permission/RLS setup.
