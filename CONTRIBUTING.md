# Contributing to AgriTech

Welcome to the AgriTech 5-developer workflow guide. Every developer and AI coding agent must read [AGENTS.md](./AGENTS.md) before making changes.

## 1. Branching Model

```text
main         (protected — stable releases only, updated via PR from dev)
 └── dev     (protected — main integration branch; Squash & Merge PRs here)
      ├── feature/AGR-101-market-listings
      ├── fix/AGR-112-inventory-movement-filter
      ├── refactor/AGR-118-shared-dialog
      └── docs/AGR-120-openapi-logistics
```

- **Never push directly to `main` or `dev`.**
- **Always cut short-lived branches** from latest `origin/dev`:
  ```powershell
  git fetch origin
  git checkout -b feature/AGR-101-short-description origin/dev
  ```
- **Avoid long-lived personal or `module/*` branches** — small PRs (1–3 days of work) prevent merge conflicts and migration collisions.
- **Sync with `dev`** regularly before opening a PR:
  ```powershell
  git fetch origin
  git merge origin/dev
  ```
- Delete merged branches automatically after Squash & Merge into `dev`.

## 2. Conventional Commits (Enforced by CI)

PR titles (and commits) must follow:

```text
<type>(<scope>): <lowercase description> [AGR-xxx]
```

- **Allowed types:** `feat`, `fix`, `refactor`, `docs`, `test`, `style`, `perf`, `chore`, `ci`, `build`, `revert`
- **Allowed scopes:** `identity`, `auth`, `super-admin`, `cropland`, `market`, `logistics`, `inventory`, `governance`, `payment`, `ui`, `api`, `db`, `docker`, `ci`, `docs`, `deps`, `repo`, `shared`
- **Examples:**
  - `feat(market): add product listing creation [AGR-101]`
  - `fix(inventory): filter stock movements in SQL before limit [AGR-112]`
  - `refactor(ui): extract reusable dialog component [AGR-118]`
  - `docs(api): document logistics endpoints in openapi.yaml [AGR-120]`

## 3. Module Ownership & Boundaries

| GitHub Handle | Assigned Module(s) | Primary Directories |
|---|---|---|
| `@paari1023` *(Tech Lead)* | Transport & Logistics, Login / Core Auth, Visitor View & Shared Core | `backend/internal/modules/{logistics,identity}/`, `frontend/src/features/{logistics,identity}/`, `frontend/src/components/landing/`, `backend/internal/shared/`, `.github/` |
| `@gnanaweerakmk` | Super Admin, Governance & Shared Payments | `backend/internal/modules/{governance,payment}/`, `super_admin_*`, `frontend/src/features/{super-admin,governance,payment}/` |
| `@Jayathilake24` | Storage & Inventory | `backend/internal/modules/inventory/`, `frontend/src/features/inventory/` |
| `@KishaSystems` | Crop & Land Management (Farmer & Landowner) | `backend/internal/modules/cropland/`, `frontend/src/features/cropland/` |
| `@maneeshabandara98` | Buyers & Sellers / Marketplace | `backend/internal/modules/market/`, `frontend/src/features/market/`, `frontend/src/components/marketplace/` |

Rules:
- Keep changes inside your assigned module unless shared edits (`backend/internal/shared/`, `frontend/src/components/ui/`, `database/migrations/`) are explicitly reviewed by the Tech Lead (`@paari1023`).
- Every team member must make commits from their own laptop under their own GitHub account via short-lived feature branches and Pull Requests into `dev`.
- Never directly query or mutate another module's PostgreSQL schema/tables; communicate across modules via Go application ports.
- Always reserve the next sequential migration number (`014+`) in Jira before creating a new SQL file.

## 4. Required Local Checks Before Opening a PR

Run both backend and frontend checks locally and report actual results in the PR template:

```powershell
# Backend
cd backend
go vet ./...
go test ./...
go build ./...

# Frontend
cd ..\frontend
npm run typecheck
npm run lint
npm test
npm run build
```

Never run tests or migrations against the shared Supabase database without explicit DBA approval.

## 5. Additional Guides

- [AGENTS.md](./AGENTS.md) — Authoritative engineering & AI agent rules
- [backend/AGENTS.md](./backend/AGENTS.md) — Go modular monolith & REST API rules
- [frontend/AGENTS.md](./frontend/AGENTS.md) — Next.js, TanStack, forms & UI rules
- [docs/API_STANDARDS.md](./docs/API_STANDARDS.md) — Centralized REST, pagination, error & OpenAPI standards
- [docs/JIRA_AND_GIT_WORKFLOW.md](./docs/JIRA_AND_GIT_WORKFLOW.md) — Jira + GitHub workflow
- [docs/DATABASE_MIGRATIONS.md](./docs/DATABASE_MIGRATIONS.md) — Applied migration history & `014+` rules
