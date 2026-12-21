# AgriTech Docker Guide (Optional Alongside Direct Local Dev)

Docker is **optional** for daily coding in AgriTech. Every teammate can choose whichever local workflow best fits their laptop:

---

## Mode 1: Fast Direct Local Coding (Recommended for 8 GB RAM Laptops)

No Docker required — run Go and Next.js directly on Windows/Mac/Linux:

```powershell
# Terminal A — Go backend
cd backend
go run ./cmd/api

# Terminal B — Next.js frontend
cd frontend
npm run dev
```

Open `http://localhost:3000`.

---

## Mode 2: Disposable Local PostGIS Database Only (Safest Way to Test New `014+` Migrations)

Never test new migrations or RLS scripts against the shared Supabase database. Start only the isolated local PostgreSQL 17 + PostGIS container on port `5433`:

```powershell
docker compose up -d db
```

- Host: `127.0.0.1`
- Port: `5433` (avoids colliding with any local Postgres on `5432`)
- Default DB / User / Password: `agritech_local` / `postgres` / `agritech_local_dev`

When finished testing, wipe the disposable local database cleanly:

```powershell
docker compose down -v
```

---

## Mode 3: Full Docker Compose Stack (Go + Next.js + Local PostGIS)

Ensure root `.env` is configured (copied from `.env.example`, never committed to Git), then run:

```powershell
docker compose up --build
```

Services started on `agritech_net`:
- **Frontend (Next.js standalone):** `http://localhost:3000` (rewrites `/api/*` internally to `http://backend:8080`)
- **Backend (Go modular monolith):** `http://localhost:8080` (`/health`, `/ready`)
- **Local PostGIS:** `127.0.0.1:5433`

Stop everything:

```powershell
docker compose down
```

---

## Security & Image Optimization Rules

- **Never bake secrets into Docker images:** `.env`, `.env.local`, private keys, and CA certs are blocked by `backend/.dockerignore` and `frontend/.dockerignore`. Pass runtime secrets only via local `.env` or your host's secret manager.
- **Public build args only:** `frontend/Dockerfile` accepts only `NEXT_PUBLIC_FIREBASE_*` build arguments (public client configuration by design). Never pass `DATABASE_URL`, `OPENAI_API_KEY`, or `SMTP_PASSWORD` as build args.
- **Multi-stage & non-root:** Both Dockerfiles compile in builder stages (`golang:1.26-alpine`, `node:22-alpine`) and copy only compiled artifacts into minimal non-root runtime images.
- **CI verification:** `.github/workflows/ci-docker.yml` verifies both images build cleanly on pull requests (`push: false`).
