# Crop & Land Module (`cropland`)

Implements the AgriTech Crop & Land Management vertical slice using Hexagonal Architecture (`domain`, `application`, `application/ports`, `adapters/inbound/http`, `adapters/outbound/postgres`).

## Supported Workflows

1. **Land Registration & Dual-Authority Verification**
   - `landowner` and `farmer` actors register plots (`POST /api/cropland/plots`) with agro-ecological region, title/deed references, soil, irrigation, coordinates, and proposed lease terms.
   - `land_registry_officer` verifies deed ownership (`POST /api/cropland/plots/{plotId}/verify-ownership`).
   - `environmental_officer` evaluates environmental suitability (`POST /api/cropland/plots/{plotId}/verify-suitability`).
   - Self-verification is blocked (`403`). Only plots that pass both reviews become `verified` and eligible to toggle lease `availability` (`POST /api/cropland/plots/{plotId}/availability`).
2. **Land Leasing Requests & Agreements**
   - `farmer` submits lease requests (`POST /api/cropland/agreements`) with fixed-lease, profit-share, or hybrid terms.
   - Plot owners accept or reject atomically under row locks (`POST /api/cropland/agreements/{agreementId}/decision`) preventing overlapping area over-allocation; farmers may withdraw pending requests (`POST /api/cropland/agreements/{agreementId}/withdraw`).
3. **Cultivation Planning & Agriculture Officer Review**
   - Deterministic agronomic scoring (`GET /api/cropland/plots/{plotId}/recommendations`) ranks regional crop profiles by soil, water, pH, suitability, and season.
   - Farmers create/revise cultivation plans (`POST /api/cropland/plans`, `PATCH /api/cropland/plans/{planId}`); `agriculture_officer` actors approve, request revisions, or reject (`POST /api/cropland/plans/{planId}/review`).
4. **Crop Growth Monitoring, Photo Disease/Defect Detection, Alerts, and Harvest Recording**
   - Approved plans unlock crop planting (`POST /api/cropland/crops`).
   - Growth observations (`POST /api/cropland/crops/{cropId}/observations`) verify JPEG/PNG/WebP magic bytes, classify crop issues and severity, adjust predicted yield, and update harvest/disease alerts.
   - Harvest recording (`POST /api/cropland/crops/{cropId}/harvests`) enforces active Pre-Harvest Interval (PHI) compliance and records predicted vs. actual yield, quality grade, loss, and marketable surplus.
5. **Seasonal Task Schedule, Soil/Input Ledger, Multi-Stage Timeline & Batch Passport**
   - Planting a crop auto-generates 6 milestone tasks (`land_prep`, `planting`, `irrigation`, `fertilizer`, `scouting`, `harvest_window`); farmers add custom tasks (`POST /api/cropland/crops/{cropId}/tasks`) and transition status (`PATCH /api/cropland/tasks/{taskId}/status`).
   - Plot soil readings (`GET/POST /api/cropland/plots/{plotId}/soil-readings`) and crop input applications (`GET/POST /api/cropland/crops/{cropId}/inputs`) track pH, moisture, and pesticide/fertilizer PHIs.
   - Multi-stage growth timeline (`GET /api/cropland/crops/{cropId}/timeline`) projects `seedling` -> `vegetative` -> `flowering` -> `maturity` milestones and vigor/lesion trends.
   - Read-only harvest batch passport (`GET /api/cropland/harvests/{harvestId}/passport`) packages verified provenance, PHI compliance, disease history, and grade for `market`, `inventory`, and `logistics`.
