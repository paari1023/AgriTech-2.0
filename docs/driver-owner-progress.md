# Driver & Vehicle Owner Progress

Last updated: 2026-12-27

## Latest Run Status
- **1. Update Delivery Status Back after Cancel** — **Done**
- **2. Return rejected/expired document flags from vehicles list API** — **Done**
  - `vehicle_owner.go`, `vehicle_owner_repository.go`, `vehicle-owner.ts`: Added `hasRejectedDoc`, `hasExpiredDoc`, and `docIssueReason` (computed in `Asia/Colombo`) and wired into `resolveVehicleStatus`.
- **3. Backend eligibility message lists same missing items + show on My Jobs** — **Done**
  - `domain/driver.go`: `EvaluateDriverEligibility` now checks `licenceNo` + `licenceExpiry`, `licence_front`, and `licence_back` and lists the exact missing items matching Profile & License.
- **4. Driver Access as its own eligibility blocker on accept job** — **Done**
  - `domain/driver.go`: Added `DriverAccessEnabled *bool` and `driver_access_disabled` blocker.
  - `driver_repository.go`: `AcceptOffer` rejects when `elig.PrimaryBlocker == "driver_access_disabled"`.
- **5. Rentals confirmation pop-up (approve/decline/return) with dates, days, total, optional decline reason + double-tap guard** — **Done**

## Previously Completed
- Driver `original_file_name` sanitization & concurrent `ON CONFLICT` upsert
- Vehicle document expiry validation (`Asia/Colombo`) in UI & backend
- Vehicle `"X of 3 uploaded"` display on My Vehicles
- Driver `"Not submitted"` / `"Incomplete"` / `"Pending review"` status & checklist
- HEIC rejection + touch-only Take Photo button
- Migrations `016`, `017`, `018` applied by user
