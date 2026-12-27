# Driver & Vehicle Owner — Deferred Minor Issues

Tracked minor issues to address after Phases 3–6 are complete (nothing here blocks main actions, exposes data, lets unverified drivers take jobs, or affects money).

## Deferred from Phase 1 & Phase 2
1. **Back after Cancel in Add Vehicle leaves the workspace:** Because `useModalHistory` avoids calling `history.back()` in `useEffect` cleanup (for React StrictMode safety), closing Add Vehicle via Cancel leaves the modal's history entry until the next Back press.
2. **Eligibility message on My Jobs and Profile & License, and "Not submitted" in the sidebar:** Overview already shows the Eligibility Blocker Banner and `"Not submitted"` when licence details are missing; extend the same copy to My Jobs, Profile & License, and the sidebar chip.
3. **Driver Access as its own eligibility blocker on every assignment path:** `AcceptOffer` enforces verification, expiry, On Duty, and active delivery; add explicit `Driver Access` (`driver` role) check across all assignment entry points (including any future dispatch/admin assignment endpoints).
4. **Advisory lock to prevent one driver accepting two jobs simultaneously:** Add `pg_advisory_xact_lock(hashtext(driverID))` inside `DriverRepository.AcceptOffer` to close the narrow same-driver concurrent-accept race window.
5. **Backend integration tests on a separate local test database:** Requires a local PostgreSQL `TEST_DATABASE_URL` (with migrations `001`–`014` applied) isolated from the shared Supabase database.

## New Minor Issues Found in Phases 3–6
- *(Will be appended as discovered during Phases 3–6.)*
