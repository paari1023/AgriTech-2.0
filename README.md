# AgriTech

An agricultural stakeholder platform connecting farmers, markets, transport, storage, and governance.

## Final architecture

```text
frontend/   Next.js App Router client (React + TypeScript + Tailwind); separate frontend service
backend/    Go modular monolith; the only API and security boundary
database/   Supabase/PostgreSQL migrations and verification SQL (001–013; see docs/DATABASE_MIGRATIONS.md)
docs/       architecture, setup, module, database, and authentication guides
.github/    CI workflows
.env / .env.example                     configure the Go server (repository root)
frontend/.env.local / .env.example      configure the Next.js client
```

In production the browser talks to one public origin. A reverse proxy sends `/api/*` to the Go
server and every other request to the Next.js server. The browser never calls a different origin,
so no CORS or cross-site cookie setup is required. Locally, Next.js rewrites `/api/*` to the Go
server, which keeps the same-origin model while the two services run on different ports.

The Go server owns all implemented REST APIs, Firebase ID-token verification, Argon2id passwords,
opaque sessions, authorization, and PostgreSQL access. Next.js owns rendering, routing, the CSP
nonce, and a convenience `/dashboard` session guard. Next.js route handlers are not a second
backend: do not put business logic, database access, or replacements for Go APIs in them.

`identity` (including the Super Admin portal and invitation onboarding), `cropland` (Crop & Land
Management), `logistics` (Driver and Vehicle Owner), and `inventory` (Warehouse Operator) are
implemented in Go. `market`, `governance`, and `payment` remain consistent hexagonal scaffolds on
local `develop`. See [docs/MODULE_DEVELOPMENT_GUIDE.md](./docs/MODULE_DEVELOPMENT_GUIDE.md).

Migrations 001–005 are applied to the shared development database, including migration 005's
registration availability and expanded role support; its preflight, postflight, and integration
scripts have been executed. Do not recreate the database, rerun applied migrations, change
RLS/roles, or connect with a privileged role. Read
[docs/DATABASE_MIGRATIONS.md](./docs/DATABASE_MIGRATIONS.md) before any database work.

## Frontend structure

```text
frontend/src/app/                  App Router routes (/, /login, /register, /dashboard/<module>, /super-admin/*, /invite/accept) and CSS
frontend/src/components/           shared UI, including the preserved landing page
frontend/src/features/identity/    auth UI, Zod schemas, API services, Firebase phone helper
frontend/src/features/super-admin/ Super Admin portal UI, directory/invitations/requests hub, sectors/units/roles/audit views
frontend/src/features/<module>/    feature-owned UI, schemas, types, and services for seven modules
frontend/src/lib/                  environment parsing, typed API client, utilities
frontend/src/types/                shared API contracts
frontend/src/proxy.ts              CSP nonce and /dashboard + /super-admin session guard
frontend/public/assets/            original brand images
frontend/tests/                    Vitest unit and component tests
frontend/e2e/                      Playwright end-to-end tests
```

The landing page and auth screens preserve the existing AgriTech branding. The authenticated
dashboard loads the real user and assigned roles from Go's `/api/auth/me`; switching roles only
exposes modules mapped to those assigned role codes. The Super Admin control centre lives under
`/super-admin/login` and `/super-admin/*` (with onboarding acceptance at `/invite/accept`), while
implemented Crop & Land, Logistics (Driver, Vehicle Owner), and Inventory (Warehouse Operator)
workspaces render under `/dashboard/cropland`, `/dashboard/logistics`, and `/dashboard/inventory`.
Remaining unimplemented `/dashboard/<module>` routes render simple "Coming soon" placeholders. The
seven module teams own their implementations under `frontend/src/features/<module>/`; no fake API
responses or legacy prototype JavaScript are part of the active frontend. Tailwind is available for
new UI, with Preflight disabled to preserve the existing brand reset.

## Start locally on Windows

Use Go 1.26.0+, Node.js 22+, and local credentials. Keep `.env` and `frontend/.env.local` out of
Git and never paste credentials into chat, issues, or commits.

### 1. Configure the Go server

```powershell
cd C:\Users\ASUS\Documents\agritech
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Set `APP_ORIGIN=http://localhost:3000`, `API_HOST=127.0.0.1`, `API_PORT=8080`, `DATABASE_URL`,
`FIREBASE_PROJECT_ID`, and (when required) the Supabase PostgreSQL CA path in `.env`.

`APP_ORIGIN` must match the browser-facing Next.js origin, not the internal Go port, because
state-changing requests are checked against the `Origin` header that the browser sends through the
Next.js rewrite. Restart the Go process after changing `APP_ORIGIN`; an already-running server keeps
its startup value. Keep development role assignment disabled unless approved Firebase UIDs are
explicitly allowlisted. Do not add Supabase Auth credentials or development OTP codes.

If `go` is not on PATH, add the installed toolchain for the current PowerShell session:

```powershell
$env:Path += ";C:\Program Files\Go\bin"
```

### 2. Configure the Next.js client

```powershell
cd C:\Users\ASUS\Documents\agritech\frontend
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
notepad .env.local
```

`BACKEND_API_ORIGIN` is server-only and points at Go (`http://127.0.0.1:8080`). The
`NEXT_PUBLIC_FIREBASE_*` values are public browser configuration by design. Never add a Firebase
service-account key, Supabase key, or database URL to this file.

### 3. Run both services

Terminal A — Go API:

```powershell
cd C:\Users\ASUS\Documents\agritech\backend
go run ./cmd/api
```

Terminal B — Next.js:

```powershell
cd C:\Users\ASUS\Documents\agritech\frontend
npm ci
npm run dev
```

Open <http://localhost:3000>. `/api/auth/config`, `/health`, and `/ready` are proxied to Go.
Unauthenticated `/dashboard` requests redirect to `/login?next=%2Fdashboard`. Unimplemented
`/api/<module>/*` routes return `503`.

### Frontend checks

```powershell
cd C:\Users\ASUS\Documents\agritech\frontend
npm run check        # TypeScript, ESLint, Prettier check
npm test             # Vitest unit/component tests
npm run test:e2e:install   # once per machine
npm run test:e2e     # Playwright; starts `next dev` unless E2E_BASE_URL is set
npm run build        # production build
```

`npm run test:e2e` can also target an already-running deployment with
`$env:E2E_BASE_URL = "https://your-preview-host"; npm run test:e2e`.

### Backend checks

```powershell
cd C:\Users\ASUS\Documents\agritech\backend
go test ./...
go vet ./...
go build ./...
go run ./cmd/dbcheck
```

### Production frontend

`npm run build` emits a standalone Next.js server. Route `/api/*`, `/health`, and `/ready` to Go
and all other paths to Next.js on the same public origin. Keep `BACKEND_API_ORIGIN` set only when
Next.js itself should proxy those paths through its rewrites; otherwise the reverse proxy can route
them directly to Go. In both cases the browser only sees the public origin. For a manual standalone
run, copy `.next/static` to `.next/standalone/.next/static` and `public` to
`.next/standalone/public`, then run `node .next/standalone/server.js` from `frontend/`.

## Local authentication

Firebase Phone Authentication is used only to verify a phone during registration and password
recovery. Registration checks mobile availability through Go before sending OTP, and repeats
duplicate checks after verification and during atomic registration. Go verifies Firebase ID
tokens, manages Argon2id passwords and eight-hour sessions, and supplies authentication and
authorization middleware. The browser receives only an HttpOnly Go session cookie. Supabase is used
only for PostgreSQL; no Supabase Auth credentials or local OTP bypass are part of the active flow.
Existing Supabase Auth accounts are retained but are not silently linked; existing phone numbers
remain reserved until an explicit migration process is approved. See
[docs/AUTHENTICATION.md](./docs/AUTHENTICATION.md).

## Team workflow and migration notes

Start from current `develop`, create `module/<module-name>` for module work, keep it updated with
`git fetch origin` and `git merge origin/develop`, run the checks above, and open a PR to `develop`.
Do not push directly to `main`. Do not commit `.env`, `frontend/.env.local`, generated builds, or
credentials.

When migrating a page or module:

1. Add React code under `src/app/` and `src/features/<module>/`; reuse `src/lib/api.ts` for every
   API call and keep Go contracts unchanged.
2. Add new Go endpoints in the owning module and expose them through the existing module
   registration. Do not add a parallel Next.js API implementation.
3. Keep brand class names and markup when moving existing screens so the preserved CSS stays
   valid; add Tailwind for genuinely new UI.
4. Add Vitest coverage for pure logic/components and Playwright coverage for user-visible flows.
5. Keep module pages as explicit placeholders until their Go APIs and authorization are ready;
   never add fabricated business records or imply that a module is operational.

More detail: [docs/DEVELOPMENT_SETUP.md](./docs/DEVELOPMENT_SETUP.md),
[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md), [docs/API.md](./docs/API.md),
[docs/MODULE_DEVELOPMENT_GUIDE.md](./docs/MODULE_DEVELOPMENT_GUIDE.md),
[docs/DATABASE_MIGRATIONS.md](./docs/DATABASE_MIGRATIONS.md),
[docs/AUTHENTICATION.md](./docs/AUTHENTICATION.md).
