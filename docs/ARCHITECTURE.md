# Architecture

AgriTech uses a Go modular monolith under `backend/` as the only API and security boundary, plus a
Next.js App Router client under `frontend/` as the browser-facing application server.

## Runtime topology

```text
Browser ── same-origin HTTP ──> reverse proxy / Next.js frontend
                                   ├─ public pages, auth screens, dashboard shell
                                   ├─ CSP nonce + session cookie guard
                                   └─ /api/* ──────────────────────────────┐
                                                                           v
                                                       Go server (127.0.0.1:8080)
                                                         ├─ /api/auth/* (identity & invitation acceptance)
                                                         ├─ /api/super-admin/* (Super Admin portal APIs)
                                                         ├─ /api/cropland/* (Crop & Land Management APIs)
                                                         ├─ /api/logistics/* (Driver & Vehicle Owner APIs)
                                                         ├─ /api/inventory/* (Warehouse Operator APIs)
                                                         ├─ future module /api/<module>/*
                                                         ├─ /health, /ready
                                                         ├─ Firebase public-key ID-token verifier
                                                         └─ Supabase PostgreSQL (Go-owned identity/auth)
```

Production exposes one origin. The reverse proxy sends `/api/*`, `/health`, and `/ready` to Go and
other requests to Next.js, or Next.js can proxy those paths itself with `BACKEND_API_ORIGIN`; either
way the browser never calls a different origin. Cookies are therefore host-scoped to the public
origin and Go keeps its exact `Origin` check.

Local development mirrors that shape: Next.js runs on `http://localhost:3000` and rewrites `/api/*`
to `http://127.0.0.1:8080` using `BACKEND_API_ORIGIN`. The Go `APP_ORIGIN` value must therefore be
`http://localhost:3000`, because the `Origin` header seen by Go is the browser's Next.js origin.

## Frontend architecture

```text
frontend/src/app/                  App Router routes and global/preserved CSS
  layout.tsx                       fonts, metadata, brand CSS imports
  page.tsx                         landing page
  login/page.tsx                   login and recovery entry
  register/page.tsx                multi-step registration entry
  dashboard/page.tsx               authenticated dashboard entry point
  dashboard/[module]/page.tsx      validated module placeholder routes
  super-admin/login/page.tsx       dedicated Super Admin authentication route
  super-admin/(portal)/*           Super Admin control centre (dashboard, administrators, sectors, units, roles, audit logs)
  invite/accept/page.tsx           administrator invitation onboarding route
  not-found.tsx, error.tsx         branded fallbacks
frontend/src/components/           shared UI and landing sections
frontend/src/features/identity/    identity feature (components, schemas, services, constants)
frontend/src/features/super-admin/ Super Admin portal components and workflows
frontend/src/features/<module>/    feature ownership for identity, cropland, market, logistics, inventory, governance, payment
frontend/src/lib/                  environment parsing, typed API client, utilities
frontend/src/types/                shared API contracts
frontend/src/proxy.ts              CSP nonce and /dashboard + /super-admin cookie guard
frontend/public/assets/            preserved brand images
frontend/tests/                    Vitest unit/component tests
frontend/e2e/                      Playwright user-visible flows
```

Feature modules own their UI, schemas, and API service wrappers. They must not import another
feature's internals; shared contracts belong in `src/types/` or `src/lib/`. All calls go through
`src/lib/api.ts`, which keeps same-origin cookies, typed responses, error normalization, and the
existing Go error contract in one place. Do not store passwords, Firebase ID tokens, or application
session tokens in `localStorage`/`sessionStorage`.

The dashboard is a React client shell inside `.dashboard-app`, with its own responsive scoped CSS.
It loads the real user and assigned role codes from `/api/auth/me`, supports switching only among
those roles, renders role-scoped links to `/dashboard/<module>`, and provides logout and mobile
navigation. Implemented Crop & Land, Logistics (Driver, Vehicle Owner), and Inventory (Warehouse
Operator) workspaces render directly inside `/dashboard/cropland`, `/dashboard/logistics`, and
`/dashboard/inventory`, while unimplemented module routes display a simple "Coming soon"
placeholder. Teams own module implementations under `src/features/<module>/` and must keep Go
authoritative for access.

### Styling

`src/app/brand.css` and `src/app/auth.css` preserve the public and authentication design.
`src/app/dashboard.css` provides the clean dashboard foundation using the same palette and
typography. Tailwind is configured for new UI with Preflight disabled, leaving the brand reset
authoritative. Dashboard CSS is scoped under `.dashboard-app`.

### Security boundary in Next.js

`src/proxy.ts` adds a per-request CSP nonce with `strict-dynamic` and only the Firebase/reCAPTCHA
origins the phone flow needs. It also performs a cheap `/dashboard` cookie-presence redirect and,
when `BACKEND_API_ORIGIN` is configured, confirms the cookie with Go `/api/auth/me`; only an explicit
`401` clears cookies and redirects. This is a navigation convenience. Go remains authoritative for
every API call and every role/ownership decision.

## Dependency rules

Each business module owns its domain, application use cases, ports, and adapters. Domain code must
not import HTTP, database, or provider packages. Application code depends on domain types and ports
only. Inbound HTTP adapters decode/validate requests and translate errors; outbound adapters
implement ports. `backend/cmd/api` is the only composition root.

Shared module registration contract in `backend/internal/shared/server`:

```go
type Module interface {
	Register(*http.ServeMux)
}
```

`backend/cmd/api/main.go` constructs every module and passes it to `server.New`.
`backend/internal/modules/identity/module.go` is the reference implementation; the other six
modules register nothing until real handlers exist. The reusable template is
`backend/internal/modules/_template/README.md`.

Cross-module calls should use a public application interface or explicit event contract. Do not
query another module's repository or write its tables. Keep resource ownership checks in each
module's application use case, using the trusted identity principal supplied by middleware.

## Current identity contract

`identity` exposes an authenticated principal from request context with internal user UUID,
database-backed roles, permissions, and account status. Each business module receives the shared
database pool and identity handler through `internal/shared/moduledeps`. Import
`internal/modules/identity/adapters/inbound/http` from another package inside the backend to wrap a
route:

```go
protected := identityHTTP.RequireRole("farmer", handler)
mux.Handle("GET /api/crops", identityHTTPHandler.Authenticate(protected))
```

`RequirePermission` is deny-by-default; the initial migration seeds no permissions. `RequireOwnership`
delegates the resource-scoped ownership query to the module's application/repository adapter while
supplying the authenticated user UUID. The domain role selection is not professional verification.
Do not infer verification from a selected role.

## Backend layout

```text
backend/cmd/api/                         composition root
backend/cmd/dbcheck/                     read-only runtime-role check
backend/internal/config/                 root .env and environment configuration
backend/internal/database/               pgxpool and identity transaction context
backend/internal/modules/identity/
  domain/                                phone/profile/role rules
  application/                           use cases and ports
  adapters/inbound/http/                 REST, cookies, auth middleware
  adapters/outbound/firebase/             Firebase ID-token verification
  adapters/outbound/postgres/             identity repository
  module.go                              Module registration reference
backend/internal/modules/{cropland,market,logistics,inventory,governance,payment}/
  domain/, application/ports/, adapters/inbound/http/, adapters/outbound/postgres/, module.go
backend/internal/shared/                 JSON, middleware, module dependencies, static server
```

## Database identity and RLS

The Go API connects directly to PostgreSQL using `DATABASE_URL`; the URL must use a non-superuser
login that is a member of the restricted `agritech_runtime` role. The API refuses superuser
connections. For each profile transaction, it sets the verified Go-managed user UUID as a
transaction-local claim. Application checks remain authoritative; RLS is additional defense, not a
substitute for application authorization.

Migration 002 (runtime role/policies) and 003 (`agritech_api` login) were applied to the shared
development project on 2026-11-25. They were not rerun or changed during this migration. Read
[DATABASE_MIGRATIONS.md](./DATABASE_MIGRATIONS.md) before any database work.

## Ownership and migration

The former Node gateway and the vanilla frontend prototype have been removed from the repository.
Next.js serves the browser client, while Go keeps every authorization and data boundary.
Unimplemented business APIs fail explicitly with `503` rather than silently falling back to
fabricated saved data.
