package domain

import (
	"errors"
	"testing"
	"time"
)

func strPtr(s string) *string { return &s }

func TestValidateLicenceExpiryNotPast_ColomboBoundary(t *testing.T) {
	// 2026-05-01 19:00 UTC == 2026-05-02 00:30 Asia/Colombo (+05:30)
	now := time.Date(2026, 5, 1, 19, 0, 0, 0, time.UTC)

	if got := ColomboToday(now); got != "2026-05-02" {
		t.Fatalf("ColomboToday() = %q, want 2026-05-02", got)
	}

	// Yesterday in Colombo (even though it's still 2026-05-01 in UTC) must be rejected
	if err := ValidateLicenceExpiryNotPast(strPtr("2026-05-01"), nil, now); !errors.Is(err, ErrLicenceExpiryInPast) {
		t.Fatalf("yesterday in Colombo: got %v, want ErrLicenceExpiryInPast", err)
	}

	// Today in Colombo must be accepted
	if err := ValidateLicenceExpiryNotPast(strPtr("2026-05-02"), nil, now); err != nil {
		t.Fatalf("today in Colombo: unexpected error %v", err)
	}

	// Future date must be accepted
	if err := ValidateLicenceExpiryNotPast(strPtr("2028-12-31"), nil, now); err != nil {
		t.Fatalf("future date: unexpected error %v", err)
	}

	// Blank / nil must be accepted
	if err := ValidateLicenceExpiryNotPast(nil, nil, now); err != nil {
		t.Fatalf("nil expiry: unexpected error %v", err)
	}
	if err := ValidateLicenceExpiryNotPast(strPtr("   "), nil, now); err != nil {
		t.Fatalf("blank expiry: unexpected error %v", err)
	}

	// Unchanged already-saved expired date must be allowed so other profile fields can be edited
	if err := ValidateLicenceExpiryNotPast(strPtr("2020-01-01"), strPtr("2020-01-01"), now); err != nil {
		t.Fatalf("unchanged expired date: unexpected error %v", err)
	}

	// Changing an expired date to another past date must be rejected
	if err := ValidateLicenceExpiryNotPast(strPtr("2021-01-01"), strPtr("2020-01-01"), now); !errors.Is(err, ErrLicenceExpiryInPast) {
		t.Fatalf("changed to another past date: got %v, want ErrLicenceExpiryInPast", err)
	}
}

func TestFormatRouteLabel(t *testing.T) {
	if got := FormatRouteLabel("Dambulla Market", "Peliyagoda Hub"); got != "Dambulla Market → Peliyagoda Hub" {
		t.Fatalf("real names: got %q", got)
	}
	if got := FormatRouteLabel("", ""); got != "Pickup Point → Drop-off Point" {
		t.Fatalf("both fallback: got %q", got)
	}
	if got := FormatRouteLabel("   ", "Colombo"); got != "Pickup Point → Colombo" {
		t.Fatalf("pickup fallback: got %q", got)
	}
	if got := FormatRouteLabel("Kandy", "  "); got != "Kandy → Drop-off Point" {
		t.Fatalf("drop fallback: got %q", got)
	}
}

func TestValidateGPSIssue_TrimmedLength(t *testing.T) {
	cases := []struct {
		name    string
		desc    string
		wantErr bool
	}{
		{"empty", "", true},
		{"spaces only", "       ", true},
		{"4 chars", "abcd", true},
		{"4 chars with spaces", "  abcd  ", true},
		{"5 chars", "abcde", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := ValidateGPSIssue(GPSIssueInput{
				IssueType:   "gps_signal_loss",
				Description: tc.desc,
			})
			if tc.wantErr && err == nil {
				t.Fatalf("expected error for %q, got nil", tc.desc)
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("unexpected error for %q: %v", tc.desc, err)
			}
		})
	}
}

func TestValidateVehicleUpsert_SriLankanPlatesAndRules(t *testing.T) {
	// Rejects invalid plates like "!!!"
	if _, err := ValidateVehicleUpsert(VehicleUpsertInput{
		VehicleName:     "TEST Lorry",
		VehicleNo:       "!!!",
		VehicleType:     "Covered Lorry",
		CapacityKg:      1500,
		OperatingRegion: "Western Province",
		DailyRate:       5000,
	}); !errors.Is(err, ErrInvalidPlate) {
		t.Fatalf("invalid plate '!!!': got %v, want ErrInvalidPlate", err)
	}

	// Normalizes "WP LF-4821" and "wp lf 4821" to identical canonical form
	v1, err := ValidateVehicleUpsert(VehicleUpsertInput{
		VehicleName:     "TEST Canter",
		VehicleNo:       "wp lf 4821",
		VehicleType:     "Covered Lorry",
		CapacityKg:      1500,
		OperatingRegion: "Western Province",
		DailyRate:       0,
		Availability:    false,
	})
	if err != nil {
		t.Fatalf("draft vehicle with 0 rate should pass: %v", err)
	}
	v2, err := ValidateVehicleUpsert(VehicleUpsertInput{
		VehicleName:     "TEST Canter",
		VehicleNo:       "WP LF-4821",
		VehicleType:     "Covered Lorry",
		CapacityKg:      1500,
		OperatingRegion: "Western Province",
		DailyRate:       6500,
		Availability:    true,
	})
	if err != nil {
		t.Fatalf("listed vehicle with positive rate should pass: %v", err)
	}
	if v1.VehicleNo != v2.VehicleNo || v1.VehicleNo != "WP LF-4821" {
		t.Fatalf("expected identical normalized plate WP LF-4821, got %q and %q", v1.VehicleNo, v2.VehicleNo)
	}

	// Older Sri Lankan numeric & Sri formats
	for _, raw := range []string{"19-1234", "301 4567", "2 SRI 9876", "CAB-1234"} {
		if _, ok := NormalizeVehicleNo(raw); !ok {
			t.Fatalf("expected valid Sri Lankan plate for %q", raw)
		}
	}

	// Missing region rejected
	if _, err := ValidateVehicleUpsert(VehicleUpsertInput{
		VehicleName:     "TEST Canter",
		VehicleNo:       "WP LF-4821",
		VehicleType:     "Covered Lorry",
		CapacityKg:      1500,
		OperatingRegion: "",
		DailyRate:       5000,
	}); !errors.Is(err, ErrMissingRegion) {
		t.Fatalf("missing region: got %v, want ErrMissingRegion", err)
	}

	// Listing (availability=true) with 0 daily rate rejected
	if _, err := ValidateVehicleUpsert(VehicleUpsertInput{
		VehicleName:     "TEST Canter",
		VehicleNo:       "WP LF-4821",
		VehicleType:     "Covered Lorry",
		CapacityKg:      1500,
		OperatingRegion: "Kandy",
		DailyRate:       0,
		Availability:    true,
	}); !errors.Is(err, ErrDailyRateRequired) {
		t.Fatalf("listed vehicle with 0 rate: got %v, want ErrDailyRateRequired", err)
	}

	// Unchanged legacy plate (e.g. "UI IO 6789") must still allow editing other fields
	legacyUpdated, err := ValidateVehicleUpdate(VehicleUpsertInput{
		VehicleName:     "TEST Legacy Truck Updated",
		VehicleNo:       "UI IO 6789",
		VehicleType:     "Covered Lorry",
		CapacityKg:      2000,
		OperatingRegion: "Colombo",
		DailyRate:       4500,
		Availability:    false,
	}, "UI IO 6789")
	if err != nil {
		t.Fatalf("unchanged legacy plate edit should succeed: %v", err)
	}
	if legacyUpdated.VehicleNo != "UI IO 6789" {
		t.Fatalf("expected legacy plate preserved, got %q", legacyUpdated.VehicleNo)
	}

	// Changing a legacy plate to another invalid plate must be rejected with ErrInvalidPlate
	if _, err := ValidateVehicleUpdate(VehicleUpsertInput{
		VehicleName:     "TEST Legacy Truck",
		VehicleNo:       "!!!",
		VehicleType:     "Covered Lorry",
		CapacityKg:      2000,
		OperatingRegion: "Colombo",
		DailyRate:       4500,
	}, "UI IO 6789"); !errors.Is(err, ErrInvalidPlate) {
		t.Fatalf("changing plate to invalid: got %v, want ErrInvalidPlate", err)
	}
}

func TestEvaluateDriverEligibility_AndActiveDeliveryRefusal(t *testing.T) {
	now := time.Date(2026, 5, 2, 10, 0, 0, 0, time.UTC)

	// Unverified driver with no licence details -> blocked
	unverified := EvaluateDriverEligibility(DriverProfile{
		VerificationStatus: "pending",
		IsAvailable:        true,
	}, "", now)
	if unverified.Eligible || unverified.PrimaryBlocker != "profile_incomplete" {
		t.Fatalf("expected profile_incomplete blocker, got %+v", unverified)
	}

	// Verified driver with expired licence -> blocked
	expired := EvaluateDriverEligibility(DriverProfile{
		VerificationStatus: "verified",
		LicenceNo:          "B1234",
		LicenceExpiry:      strPtr("2020-01-01"),
		IsAvailable:        true,
	}, "", now)
	if expired.Eligible || expired.PrimaryBlocker != "licence_expired" {
		t.Fatalf("expected licence_expired blocker, got %+v", expired)
	}

	// Verified driver who is Off Duty -> blocked
	offDuty := EvaluateDriverEligibility(DriverProfile{
		VerificationStatus: "verified",
		LicenceNo:          "B1234",
		LicenceExpiry:      strPtr("2028-01-01"),
		IsAvailable:        false,
	}, "", now)
	if offDuty.Eligible || offDuty.PrimaryBlocker != "off_duty" {
		t.Fatalf("expected off_duty blocker, got %+v", offDuty)
	}

	// Verified, On Duty driver with an active delivery -> blocked (INT-01)
	busy := EvaluateDriverEligibility(DriverProfile{
		VerificationStatus: "verified",
		LicenceNo:          "B1234",
		LicenceExpiry:      strPtr("2028-01-01"),
		IsAvailable:        true,
	}, "#SHP-TEST", now)
	if busy.Eligible || busy.PrimaryBlocker != "active_delivery" || busy.ActiveDeliveryCode != "#SHP-TEST" {
		t.Fatalf("expected active_delivery blocker naming #SHP-TEST, got %+v", busy)
	}

	// Fully eligible driver -> allowed
	ok := EvaluateDriverEligibility(DriverProfile{
		VerificationStatus: "verified",
		LicenceNo:          "B1234",
		LicenceExpiry:      strPtr("2028-01-01"),
		IsAvailable:        true,
	}, "", now)
	if !ok.Eligible || len(ok.Blockers) != 0 {
		t.Fatalf("expected eligible driver, got %+v", ok)
	}

	// ActiveDeliveryError names the delivery and unwraps to ErrActiveDeliveryBlocksDriverMode
	activeErr := &ActiveDeliveryError{DeliveryCode: "#SHP-TEST"}
	if !errors.Is(activeErr, ErrActiveDeliveryBlocksDriverMode) {
		t.Fatalf("ActiveDeliveryError should unwrap to ErrActiveDeliveryBlocksDriverMode")
	}
	if activeErr.Error() != "Cannot disable Driver Access while delivery #SHP-TEST is in progress. Complete it first." {
		t.Fatalf("unexpected ActiveDeliveryError message: %q", activeErr.Error())
	}
}
