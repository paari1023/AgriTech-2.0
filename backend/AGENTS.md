# Backend Engineering Instructions (`backend/`)

Read root [../AGENTS.md](../AGENTS.md) and [../docs/API_STANDARDS.md](../docs/API_STANDARDS.md) before modifying Go code.

## Architecture (Modular Monolith + Hexagonal)

Every business module lives under `backend/internal/modules/<module>/` with strict inward dependency direction:

```text
domain/                   Pure Go stdlib only. Zero net/http, pgx, database, or external imports.
application/              Use cases depending ONLY on domain/ and application/ports/.
application/ports/        Outbound & inbound interfaces owned by this module.
adapters/inbound/http/    Request decoding, auth/origin middleware, error mapping, route registration.
adapters/outbound/        PostgreSQL repositories and external provider adapters implementing ports.
module.go                 Wires module dependencies and implements server.Module.
```

## Non-Negotiable Backend Rules

1. **No cross-module table access:** A module must only read/write its own PostgreSQL schema (`identity`, `crop_land`, `market`, `logistics`, `inventory`, `governance`, `payment`). Communicate across modules via Go application ports in `internal/shared/ports/`.
2. **Fail-closed security:**
   - Every protected route must wrap `Authenticate` + `RequireRole` (and `RequirePermission` for privileged/admin actions).
   - Every state-changing route (`POST`/`PUT`/`PATCH`/`DELETE`) must enforce fail-closed same-origin validation (`middleware.RequireSameOrigin` or `identity.RequireSameOrigin`).
   - Never trust actor/user IDs from request bodies; always read `identityhttp.CurrentPrincipal(r.Context())` and call `database.WithPrincipal(ctx, tx, principal.UserID)`.
3. **Parameterized SQL & safe exports:** Never interpolate user input into SQL; escape `LIKE`/`ILIKE` patterns; neutralize CSV cells starting with `=`, `+`, `-`, `@`, `\t`, `\r`.
4. **Structured logging & sanitized errors:** Inject `dependencies.Logger`; log unexpected 500s with `slog`; never leak SQL errors, stack traces, or secrets in HTTP responses.
5. **REST & OpenAPI:** Build new endpoints under `/api/v1/<module>/<resources>`, follow offset pagination (`?page=1&limit=20`), and update `backend/api/openapi.yaml` in the same PR.
6. **External & AI Integrations:** Keep third-party keys (Firebase, SMTP, future Payment Gateways, future OpenAI/FastAPI AI services) strictly on the backend behind outbound port interfaces with a deterministic simulated adapter for local/CI testing.
7. **Verification:** Always run `go vet ./...`, `go test ./...`, and `go build ./...` locally before opening a PR.
