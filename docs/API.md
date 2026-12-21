# API notes

The OpenAPI contract for implemented Go endpoints is `backend/api/openapi.yaml`. The Go server listens on `API_HOST:API_PORT` (default `127.0.0.1:8080`) and owns every `/api/*` route. The browser-facing Next.js frontend runs on `APP_ORIGIN` (default `http://localhost:3000`) and proxies `/api/*` to Go in development; production uses a same-origin reverse proxy. There is no Node gateway or Next.js API implementation in the business runtime path.

## Response conventions

- `GET /health` returns `{"status":"ok"}`; `GET /ready` returns `{"status":"ready"}` or `503`.
- API responses use JSON with `Cache-Control: no-store`, `Content-Type: application/json; charset=utf-8`, request IDs, and `httpx.ErrorResponse` (`error`, optional `requestId`).
- State-changing requests must match the exact configured `APP_ORIGIN`. Missing or mismatched origins are rejected before handlers run.
- Unimplemented `/api/*` module routes return `503` with `"This module API has not yet been implemented in the Go backend."` No fake data or fallback prototype auth is used.
- Unknown non-API paths return `404`; unsupported methods on static paths return `405` with `Allow`.
- `/dashboard` and `/dashboard.html` redirect unauthenticated visitors to `/login`.

## Identity endpoints

Implemented routes are listed in [AUTHENTICATION.md](./AUTHENTICATION.md) and `backend/api/openapi.yaml`. Phone inputs accept Sri Lankan local `07xxxxxxxx`, `+947xxxxxxxx`, and `947xxxxxxxx` forms and normalize to E.164. Registration checks mobile availability through the rate-limited Go endpoint before Firebase OTP is sent; it returns only an availability boolean and is non-cacheable. Firebase handles the six-digit phone OTP in the browser; Go receives only the resulting ID token and verifies it server-side. Authentication responses include a safe redirect of `/dashboard`; provider/database details are not returned.

## Module endpoints

`identity` (including Super Admin and invitation onboarding), `cropland` (`/api/cropland/*`), `market` (`/api/market/*`, `/api/seller/*`), `logistics` (`/api/logistics/*`, `/api/seller/deliveries`, `/api/seller/orders/{id}/delivery`), `inventory` (`/api/inventory/*`), `governance` (`/api/governance/*`), and `payment` (`/api/payment/*`, `/api/seller/transactions`) are implemented in Go.

### Crop & Land, Transportation, Inventory, and Admin modules

- `identity`: Firebase Phone Auth, Go sessions, Super Admin control centre, staff invitations, and access requests.
- `cropland`: land registration and dual-authority verification, lease proposals and agreements, cultivation planning and officer review, crop planting and seasonal task schedules (`/api/cropland/crops/{cropId}/tasks`, `/api/cropland/tasks/{taskId}/status`), soil readings and input/PHI ledgers (`/api/cropland/plots/{plotId}/soil-readings`, `/api/cropland/crops/{cropId}/inputs`), photo disease diagnostics and multi-stage growth timelines (`/api/cropland/crops/{cropId}/observations`, `/api/cropland/crops/{cropId}/timeline`), PHI-guarded harvest recording (`/api/cropland/crops/{cropId}/harvests`), and read-only downstream harvest batch passports (`/api/cropland/harvests/{harvestId}/passport`).
- `logistics` (Driver & Vehicle Owner): driver delivery jobs, routes, GPS tracking/issues, earnings, vehicle owner rentals and fleet management.
- `inventory` (Warehouse Operator): warehouse settings, receiving, bay capacity, stock movements, reports, and notifications.

### Buyer, Seller & Shared Marketplace endpoints

- `market`: shared Marketplace listing search and details (accessible to both Buyer and Seller roles), historical fair-price records, Buyer bids/order intents/delivered-order reviews, and Seller listing CRUD/bid decisions/order dispatch updates.
- `inventory` (Buyer): verified warehouse search, date-bounded storage requests/cancellation, and the buyer's stock movements.
- `logistics` (Buyer & Seller): buyer delivery/tracking visibility and seller transport requests/status progression.
- `governance` (Buyer): configured demand thresholds and the buyer's own order disputes.
- `payment` (Buyer & Seller): buyer- and seller-visible transaction status and provider-issued receipt numbers.

Routes require the corresponding role and permission. Mutations also require an exact `APP_ORIGIN` match. PostgreSQL row-level security is applied with the authenticated principal set transaction-locally by Go. Order creation only creates a short-lived unpaid intent; no checkout, refund processing, or AI prediction is available without the corresponding provider/service integration. Route contracts are maintained in `backend/api/openapi.yaml`.
