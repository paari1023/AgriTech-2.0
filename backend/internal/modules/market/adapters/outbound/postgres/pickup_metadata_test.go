package postgres

import "testing"

func TestPickupMetadataRoundTripAndColumnPrecedence(t *testing.T) {
	lat := 6.795128
	lng := 79.900867

	packed := packListingDescriptionWithPickup(
		"Freshly harvested organic carrots.",
		"Moratuwa",
		"University of Moratuwa, Bandaranayake Mawatha, Katubedda, Moratuwa, Colombo District",
		&lat,
		&lng,
	)

	clean, town, addr, outLat, outLng := unpackListingDescriptionAndPickup(packed, "", "", nil, nil)
	if clean != "Freshly harvested organic carrots." {
		t.Fatalf("clean description = %q; want original description without metadata", clean)
	}
	if town != "Moratuwa" {
		t.Fatalf("nearestTown = %q; want Moratuwa", town)
	}
	if addr != "University of Moratuwa, Bandaranayake Mawatha, Katubedda, Moratuwa, Colombo District" {
		t.Fatalf("pickupAddress = %q", addr)
	}
	if outLat == nil || outLng == nil || *outLat != lat || *outLng != lng {
		t.Fatalf("coordinates = (%v, %v); want (%v, %v)", outLat, outLng, lat, lng)
	}

	// Empty user description still round-trips cleanly to ""
	emptyDescPacked := packListingDescriptionWithPickup("", "Dambulla", "Dambulla Economic Centre", &lat, &lng)
	cleanEmpty, town2, addr2, outLat2, outLng2 := unpackListingDescriptionAndPickup(emptyDescPacked, "", "", nil, nil)
	if cleanEmpty != "" {
		t.Fatalf("clean empty description = %q; want empty", cleanEmpty)
	}
	if town2 != "Dambulla" || addr2 != "Dambulla Economic Centre" || outLat2 == nil || outLng2 == nil {
		t.Fatalf("unexpected unpacked values: town=%q addr=%q lat=%v lng=%v", town2, addr2, outLat2, outLng2)
	}

	// Dedicated migration 019 columns take precedence over legacy embedded metadata
	colLat := 7.290572
	colLng := 80.633726
	cleanCol, colTown, colAddr, finalLat, finalLng := unpackListingDescriptionAndPickup(
		packed,
		"Kandy",
		"Kandy Central Market",
		&colLat,
		&colLng,
	)
	if cleanCol != "Freshly harvested organic carrots." {
		t.Fatalf("cleanCol = %q", cleanCol)
	}
	if colTown != "Kandy" || colAddr != "Kandy Central Market" {
		t.Fatalf("column town/addr precedence failed: %q / %q", colTown, colAddr)
	}
	if finalLat == nil || finalLng == nil || *finalLat != colLat || *finalLng != colLng {
		t.Fatalf("column coordinate precedence failed: %v / %v", finalLat, finalLng)
	}
}
