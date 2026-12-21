# AgriTech Centralized REST API & OpenAPI Standards

All five modules must follow these conventions for every new endpoint and when evolving existing endpoints.

## 1. Versioning & Resource URLs

- Prefix all new routes with **`/api/v1/<module>/<resources>`**.
- Existing unversioned `/api/*` routes remain intact during gradual migration; never break live clients without deprecation aliases.
- Use lowercase **plural nouns** (`plots`, `listings`, `orders`, `deliveries`, `warehouses`, `transactions`) and at most 2 nesting levels (`/api/v1/cropland/crops/{cropId}/harvests`).
- Prefer HTTP methods over action verbs in URLs:
  - `GET /api/v1/market/listings` (`200 OK`)
  - `GET /api/v1/market/listings/{id}` (`200 OK`)
  - `POST /api/v1/market/listings` (`201 Created`)
  - `PUT /api/v1/market/listings/{id}` (`200 OK` — full replace)
  - `PATCH /api/v1/market/listings/{id}` (`200 OK` — partial update / state transition)
  - `DELETE /api/v1/market/listings/{id}` (`200 OK` or `204 No Content`)

## 2. Standard JSON Envelopes & Error Format

Keep `error` as a safe human-readable string so existing `frontend/src/lib/api.ts` error parsing remains backward-compatible, and include `requestId` (and optional machine-readable `code` and per-field `details`):

```json
{
  "code": "VALIDATION_ERROR",
  "error": "Please review the highlighted fields.",
  "details": [
    { "field": "quantityKg", "message": "must be greater than zero" }
  ],
  "requestId": "9f8c2a1e4d..."
}
```

### Standard HTTP Status Codes
- `200 OK` / `201 Created` / `204 No Content` — success
- `400 Bad Request` — malformed JSON or field validation error
- `401 Unauthorized` — missing/expired session
- `403 Forbidden` — role, permission, ownership, or `Origin` denied
- `404 Not Found` — resource or route does not exist
- `405 Method Not Allowed` — unsupported HTTP verb (include `Allow` header)
- `409 Conflict` — duplicate key, stale state transition, insufficient stock/PHI violation
- `429 Too Many Requests` — rate limit exceeded (include `Retry-After`)
- `500 Internal Server Error` — unexpected failure (log server-side with `request_id`; never expose stack traces or SQL errors to clients)
- `503 Service Unavailable` — dependency unavailable or unimplemented module scaffold

## 3. Pagination, Filtering, Sorting & Searching

Standardize on **offset-based pagination** for business/admin tables:

```text
GET /api/v1/market/listings?page=1&limit=20&q=tomato&status=active&sort=-createdAt
```

- Default `limit=20`, maximum `limit=100`.
- Prefix `sort` with `-` for descending; **always validate sort keys against an explicit allowlist** in Go before building SQL `ORDER BY`.
- Standard pagination metadata (`meta`):

```json
{
  "data": [],
  "meta": {
    "page": 1,
    "limit": 20,
    "totalItems": 84,
    "totalPages": 5,
    "hasNext": true,
    "hasPrev": false
  }
}
```

## 4. Security, Auth & Idempotency

- Enforce `Authenticate`, `RequireRole` / `RequirePermission`, and `middleware.RequireSameOrigin` (fail-closed) on every mutating route.
- Always derive the actor UUID from `identityhttp.CurrentPrincipal(r.Context())` — never trust user IDs from request bodies.
- Always call `database.WithPrincipal(ctx, tx, principal.UserID)` inside PostgreSQL transactions so RLS is active.
- Use an `Idempotency-Key` header for sensitive write operations (payments, escrow holds, order placement, stock-in/out postings) so retries never duplicate transactions.

## 5. OpenAPI / Swagger Contract Maintenance

- `backend/api/openapi.yaml` (OpenAPI 3.1) is the single API contract.
- Every PR adding or changing an endpoint must update `backend/api/openapi.yaml` with path params, query params, request body, response schemas, auth requirements, status codes, and examples.
- Do not assume OpenAPI updates automatically when Go handlers change — keep docs and tests synchronized in the same PR.
