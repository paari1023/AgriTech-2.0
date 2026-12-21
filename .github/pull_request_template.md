## Summary

<!-- Describe what this pull request changes and why. -->

## Related Jira Issue

- Jira Key: `AGR-___` <!-- e.g. AGR-101 -->

## Module(s) Affected

- [ ] `identity` (Auth / User Access / Super Admin)
- [ ] `cropland` (Crop & Land Management)
- [ ] `market` (Buyers & Sellers / Marketplace)
- [ ] `logistics` (Transport & Logistics)
- [ ] `inventory` (Storage & Inventory)
- [ ] `governance` (Stakeholder & Governance)
- [ ] `payment` (Shared Payments & Escrow)
- [ ] `shared` / `ui` / `ci` / `docs`

## Changes Made

-
-

## Testing Performed

<!-- List the exact commands executed locally and their results. Never claim tests passed if not run. -->

- [ ] Backend: `go vet ./...`, `go test ./...`, `go build ./...`
- [ ] Frontend: `npm run typecheck`, `npm run lint`, `npm test`
- [ ] Frontend build / E2E (if UI or routing changed): `npm run build` / `npm run test:e2e`
- [ ] Manual verification steps:

## Screenshots / Evidence (if UI changed)

<!-- Attach before/after screenshots or screen recordings for UI changes. -->

## Pre-Merge Checklist

- [ ] PR title follows Conventional Commits: `type(scope): description` (e.g. `feat(market): add listing filters [AGR-101]`)
- [ ] Changes stay within my assigned module (or shared changes were explicitly approved)
- [ ] Backend follows modular monolith + hexagonal boundaries (no direct cross-module table access)
- [ ] New API endpoints follow `/api/v1/` REST standards and are documented in `backend/api/openapi.yaml`
- [ ] Frontend reuses shared UI components, `src/lib/api.ts`, and avoids duplicating existing components/logic
- [ ] Database changes (if any) use a **new sequential migration (`014+`)**, preserve RLS, and were **not** applied to shared Supabase without explicit DBA approval
- [ ] No `.env`, credentials, API keys, tokens, or secrets are included in this PR

## Reviewers

- Module Owner / Code Owner: `@___`
- Tech Lead (if shared/security/migration change): `@___`
