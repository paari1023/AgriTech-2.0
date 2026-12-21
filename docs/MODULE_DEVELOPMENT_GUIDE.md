# Module development guide

Seven modules have the same Go scaffold under `backend/internal/modules/`: `identity`, `cropland`, `market`, `logistics`, `inventory`, `governance`, and `payment`. Do not implement another team's business logic inside `identity`, and never query or write another module's tables.

## Scaffold layout

```text
<module>/
  domain/
  application/
    ports/
  adapters/
    inbound/http/
    outbound/postgres/
  module.go
```

- `domain/`: entities, value objects, domain errors, and pure rules. No HTTP, SQL, or provider imports.
- `application/`: use cases that depend only on domain types and `application/ports` interfaces.
- `application/ports/`: persistence/provider interfaces owned by this module.
- `adapters/inbound/http/`: request decoding, authorization middleware, error translation, and route registration.
- `adapters/outbound/postgres/`: parameterized SQL and `context.Context` implementing this module's ports.
- `module.go`: construct dependencies and implement `server.Module`.

The reusable template and registration contract are documented in `backend/internal/modules/_template/README.md`. `backend/internal/modules/identity/module.go` is the working reference.

## Adding routes safely

1. Define domain rules/errors without infrastructure imports.
2. Define outbound repository interfaces in `application/ports`.
3. Implement use cases that receive those interfaces in constructors.
4. Implement HTTP adapters; validate request shape there and take actor identity from the authenticated principal, never from request-supplied user IDs.
5. Implement a module-owned Postgres adapter with parameterized SQL. Check ownership in the use case or module query.
6. Register only real handlers in `Module.Register`. Do not add fake endpoints; unimplemented module APIs already return `503` centrally.
7. Wire concrete dependencies only in `backend/cmd/api/main.go`.

`backend/internal/shared/server` defines the registration contract. `backend/internal/shared/moduledeps.Dependencies` gives each business module the shared `*database.Pool` and Go identity handler (`Authenticate`, `RequireRole`, `RequirePermission`, and `RequireOwnership`):

```go
type Module interface {
	Register(*http.ServeMux)
}
```

Minimal scaffold:

```go
package market

import (
    "net/http"

    "github.com/paari1023/AgriTech/backend/internal/shared/moduledeps"
)

type Module struct {
    dependencies moduledeps.Dependencies
}

func NewModule(dependencies moduledeps.Dependencies) *Module {
    return &Module{dependencies: dependencies}
}

func (m *Module) Register(_ *http.ServeMux) {}
```

Once handlers exist:

```go
func (m *Module) Register(mux *http.ServeMux) {
	m.HTTP.Register(mux)
}
```

`backend/cmd/api/main.go` builds one `moduledeps.Dependencies{Database: db, Identity: identityModule.HTTP}` value and passes it to all six business modules. Keep a module in the `server.New` list when replacing its scaffold.

## API conventions

- REST over HTTPS in production, local HTTP on `127.0.0.1:8080`; JSON request/response bodies.
- Same-origin relative paths: `/api/<module>/<resource>`; no separate frontend gateway.
- Use explicit method patterns such as `mux.HandleFunc("GET /api/crops", ...)`. Return `405` with `Allow` for unsupported methods on an existing path.
- Decode strictly, return `400` for malformed input, `401` for missing session, `403` for denied role/permission/ownership, and `503` only for genuinely unavailable dependencies or unimplemented modules.
- Use identity middleware and the trusted principal:

```go
protected := identityHTTP.RequireRole("farmer", handler)
mux.Handle("GET /api/crops", identityHTTPHandler.Authenticate(protected))
```

The composition root passes the same dependency value to each of the six business-module scaffolds. The identity module constructs these shared services. `RequirePermission` denies by default because no permissions are seeded. Use `RequireOwnership` with a module-owned ownership query. Obtain the principal with `identityhttp.CurrentPrincipal(r.Context())`; never accept an actor UUID from request data.

The Go-managed `/api/auth/me` endpoint returns the authenticated internal UUID, assigned database role codes, and effective permissions. Use canonical role codes from [AUTHENTICATION.md](./AUTHENTICATION.md) with `RequireRole`; do not infer a role from a frontend label. Permission grants are not implicit when a role is assigned: add narrowly scoped permissions and RLS in a reviewed module migration before enabling permission-protected operations. Development-only administrative role assignment is controlled by the backend Firebase UID allowlist and migration 005, not by module or browser code.

Inside a module-owned PostgreSQL transaction, set the verified principal for RLS before issuing queries:

```go
principal, ok := identityhttp.CurrentPrincipal(ctx)
if !ok {
    return ErrUnauthenticated
}
if err := database.WithPrincipal(ctx, tx, principal.UserID); err != nil {
    return err
}
```

The shared runtime role has no direct credential/session/challenge-table access. Authentication state is available only through the restricted identity functions. Do not query another module's tables or request broad grants.

## Database permissions by module

The API uses one `agritech_api` login with membership in shared `agritech_runtime`. Grant access incrementally as each repository is implemented; never grant `ALL`, schema-wide CRUD, or ownership. Add only required schema `USAGE`, table/column operations, and actor/tenant RLS policies. Keep rows invisible without a transaction-local verified principal. Add an offline test for denied cross-user/tenant access before requesting migration approval.

| Module | Schema |
|---|---|
| Identity | `identity` |
| Crop and land | `crop_land` |
| Market | `market` |
| Logistics | `logistics` |
| Inventory | `inventory` |
| Governance | `governance` |
| Payment | `payment` |

Create a new sequential SQL file in `database/migrations/`. Never edit or rerun an applied migration, never weaken RLS/roles, and request owner approval before applying anything to shared Supabase. Because all modules share one backend login, every grant expands the whole API process. Cross-module workflows use explicit application interfaces or events, not direct table access.

## Frontend feature conventions

Each module gets one folder under `frontend/src/features/<module>/`. Keep its components, Zod
schemas, types, and API service wrappers together, mirroring the existing
`frontend/src/features/identity/` layout:

```text
frontend/src/features/<module>/
  components/      React UI for this module only
  schemas.ts       form/payload validation shared with the API contract
  services/        typed calls through `src/lib/api.ts`
  constants.ts     labels and module-owned constants
```

Rules:

- Call Go through `src/lib/api.ts`; keep the OpenAPI/Go response contract unchanged.
- Do not add Next.js route handlers for business actions, and do not connect to PostgreSQL from
  the frontend.
- Do not import another feature's internals. Promote genuinely shared contracts to `src/types/` or
  `src/lib/`.
- Add React routes under `src/app/` only when the page is user-visible; keep authorization checks
  in Go and treat the Next.js `/dashboard` guard as navigation convenience.
- Preserve existing brand class names when migrating a legacy screen; use Tailwind for new UI.
- Add Go handlers, authorization, and RLS in the backend module first, then call them from the
  feature. Dashboard routes at `/dashboard/<module>` are shared placeholders until that work is
  ready. Replace the placeholder through your module-owned `src/features/<module>/` code; do not
  add fabricated records or present local examples as saved account data.

## Verification commands on Windows

```powershell
cd C:\Users\ASUS\Documents\agritech\backend
go fmt ./...
go vet ./...
go test ./...
go build ./...
```

Run module tests from their package when present:

```powershell
go test ./internal/modules/<module>/...
```

Frontend checks remain separate:

```powershell
cd C:\Users\ASUS\Documents\agritech\frontend
npm test
npm run check
npm run build
```

Environment values, Firebase test-phone setup, and the backend startup sequence are in [DEVELOPMENT_SETUP.md](./DEVELOPMENT_SETUP.md). Use only the restricted runtime `DATABASE_URL`; never pass service-role or administrator credentials to a module.

## Branch workflow

Start from current `develop`, create `module/<module-name>`, periodically run `git fetch origin` then `git merge origin/develop` (or rebase only if your team agrees). Resolve conflicts without discarding other work, run the checks above, and open a PR targeting `develop`. Do not push directly to `main`, and never commit `.env`, generated bundles, or credentials.
