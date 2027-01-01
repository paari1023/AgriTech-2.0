package domain

import "testing"

func TestNormalizeCreateSellerListingValidatesRequiredAndOptionalFields(t *testing.T) {
	minOrder := 20.0
	normalized, err := NormalizeCreateSellerListing(CreateSellerListing{
		Product:      "  Red Onions  ",
		Category:     " Vegetables ",
		Location:     " Dambulla ",
		Quantity:     250,
		MinimumOrder: &minOrder,
		PricePerKg:   310.50,
		SaleType:     "DIRECT",
		Status:       "PUBLISHED",
		HarvestDate:  "2026-12-10",
		ImageURL:     "/assets/produce-tomatoes.jpg",
	})
	if err != nil {
		t.Fatalf("expected valid listing, got error: %v", err)
	}
	if normalized.Product != "Red Onions" || normalized.Status != "published" || normalized.Location != "Dambulla" || normalized.SaleType != "direct" {
		t.Fatalf("unexpected normalized listing: %+v", normalized)
	}
	defaultSaleType, err := NormalizeCreateSellerListing(CreateSellerListing{
		Product:    "Carrots",
		Location:   "Nuwara Eliya",
		Quantity:   50,
		PricePerKg: 200,
	})
	if err != nil || defaultSaleType.SaleType != "direct" {
		t.Fatalf("expected default saleType=direct, got %+v err=%v", defaultSaleType, err)
	}

	lat, lng := 7.8731, 80.7718
	townFallback, err := NormalizeCreateSellerListing(CreateSellerListing{
		Product:       "Big Onions",
		NearestTown:   " Dambulla ",
		PickupAddress: " Dambulla Economic Centre ",
		PickupLat:     &lat,
		PickupLng:     &lng,
		Quantity:      120,
		PricePerKg:    260,
	})
	if err != nil || townFallback.Location != "Dambulla" || townFallback.NearestTown != "Dambulla" {
		t.Fatalf("expected nearestTown fallback into location, got %+v err=%v", townFallback, err)
	}

	badLat := 95.0
	validLng := 79.9009
	if _, err := NormalizeCreateSellerListing(CreateSellerListing{
		Product:    "Carrots",
		Location:   "Kandy",
		PickupLat:  &badLat,
		PickupLng:  &validLng,
		Quantity:   20,
		PricePerKg: 150,
	}); err == nil {
		t.Fatal("expected out-of-range latitude to fail validation")
	}

	if _, err := NormalizeCreateSellerListing(CreateSellerListing{
		Product:    "Carrots",
		Location:   "Kandy",
		PickupLat:  &lat,
		Quantity:   20,
		PricePerKg: 150,
	}); err == nil {
		t.Fatal("expected unpaired latitude without longitude to fail validation")
	}

	addressFallback, err := NormalizeCreateSellerListing(CreateSellerListing{
		Product:       "King Coconuts",
		PickupAddress: "University of Moratuwa, Bandaranayake Mawatha, Katubedda, Moratuwa",
		PickupLat:     &lat,
		PickupLng:     &lng,
		Quantity:      100,
		PricePerKg:    140,
	})
	if err != nil || addressFallback.Location == "" {
		t.Fatalf("expected pickupAddress fallback into location, got %+v err=%v", addressFallback, err)
	}

	tooLargeMin := 300.0
	for _, invalid := range []CreateSellerListing{
		{Product: "A", Location: "Kandy", Quantity: 10, PricePerKg: 100},
		{Product: "Carrots", Location: "A", Quantity: 10, PricePerKg: 100},
		{Product: "Carrots", Location: "Kandy", Quantity: 0, PricePerKg: 100},
		{Product: "Carrots", Location: "Kandy", Quantity: 10, PricePerKg: 0},
		{Product: "Carrots", Location: "Kandy", Quantity: 100, MinimumOrder: &tooLargeMin, PricePerKg: 100},
		{Product: "Carrots", Location: "Kandy", Quantity: 10, PricePerKg: 100, Status: "deleted"},
		{Product: "Carrots", Location: "Kandy", Quantity: 10, PricePerKg: 100, SaleType: "auction"},
		{Product: "Carrots", Location: "Kandy", Quantity: 10, PricePerKg: 100, HarvestDate: "12-10-2026"},
		{Product: "Carrots", Location: "Kandy", Quantity: 10, PricePerKg: 100, ImageURL: "https://evil.example/a.jpg"},
		{Product: "Carrots", Location: "Kandy", Quantity: 10, PricePerKg: 100, ImageURL: "javascript:alert(1)"},
	} {
		if _, err := NormalizeCreateSellerListing(invalid); err == nil {
			t.Errorf("expected invalid listing to fail validation: %+v", invalid)
		}
	}
}

func TestSellerOrderStatusTransitionsEnforceWorkflowOrder(t *testing.T) {
	// Direct orders (!isBidOrder) are auto-confirmed on placement: Seller marks processing -> ready_for_dispatch.
	if !CanAdvanceSellerOrderStatus("awaiting_payment", "processing", false) {
		t.Error("expected direct awaiting_payment -> processing to be allowed")
	}
	if !CanAdvanceSellerOrderStatus("expired", "processing", false) {
		t.Error("expected legacy expired direct order -> processing to be allowed")
	}
	if !CanAdvanceSellerOrderStatus("processing", "ready_for_dispatch", false) {
		t.Error("expected direct processing -> ready_for_dispatch to be allowed")
	}
	if CanAdvanceSellerOrderStatus("awaiting_payment", "confirmed", false) {
		t.Error("expected direct awaiting_payment -> confirmed to be rejected (auto-confirmed on placement)")
	}
	if CanAdvanceSellerOrderStatus("awaiting_payment", "ready_for_dispatch", false) {
		t.Error("expected direct awaiting_payment -> ready_for_dispatch to be rejected (skipping processing)")
	}

	// Bid orders (isBidOrder) require Seller confirmation first: confirmed -> processing -> ready_for_dispatch.
	if !CanAdvanceSellerOrderStatus("awaiting_payment", "confirmed", true) {
		t.Error("expected bid awaiting_payment -> confirmed to be allowed")
	}
	if !CanAdvanceSellerOrderStatus("expired", "confirmed", true) {
		t.Error("expected legacy expired bid order -> confirmed to be allowed")
	}
	if !CanAdvanceSellerOrderStatus("confirmed", "processing", true) {
		t.Error("expected bid confirmed -> processing to be allowed")
	}
	if !CanAdvanceSellerOrderStatus("processing", "ready_for_dispatch", true) {
		t.Error("expected bid processing -> ready_for_dispatch to be allowed")
	}
	if CanAdvanceSellerOrderStatus("awaiting_payment", "processing", true) {
		t.Error("expected bid awaiting_payment -> processing to be rejected (must confirm first)")
	}

	// Driver-owned, review-owned, and terminal states must be rejected for Seller updates.
	for _, pair := range [][2]string{
		{"cancelled", "confirmed"},
		{"rejected", "processing"},
		{"refunded", "processing"},
		{"ready_for_dispatch", "dispatched"},
		{"dispatched", "in_transit"},
		{"in_transit", "delivered"},
		{"delivered", "completed"},
		{"delivered", "reviewed"},
		{"completed", "delivered"},
		{"reviewed", "confirmed"},
		{"processing", "dispatched"},
	} {
		if CanAdvanceSellerOrderStatus(pair[0], pair[1], true) || CanAdvanceSellerOrderStatus(pair[0], pair[1], false) {
			t.Errorf("expected transition %s -> %s to be rejected for seller", pair[0], pair[1])
		}
	}

	// ValidateSellerOrderStatus allows only Seller-owned stages.
	for _, status := range []string{"confirmed", "processing", "ready_for_dispatch"} {
		if _, err := ValidateSellerOrderStatus(status); err != nil {
			t.Fatalf("ValidateSellerOrderStatus(%q) unexpected error: %v", status, err)
		}
		defaultNote, err := NormalizeOrderStatusNote(status, "   ")
		if err != nil || defaultNote == "" {
			t.Fatalf("expected default note for %q, got %q err=%v", status, defaultNote, err)
		}
	}
	for _, forbidden := range []string{"dispatched", "in_transit", "delivered", "completed", "reviewed", "expired"} {
		if _, err := ValidateSellerOrderStatus(forbidden); err == nil {
			t.Errorf("expected ValidateSellerOrderStatus(%q) to fail", forbidden)
		}
	}

	if got := NextSellerOrderStatus("awaiting_payment", false); got != "processing" {
		t.Fatalf("direct NextSellerOrderStatus(awaiting_payment) = %q; want processing", got)
	}
	if got := NextSellerOrderStatus("expired", false); got != "processing" {
		t.Fatalf("direct NextSellerOrderStatus(expired) = %q; want processing", got)
	}
	if got := NextSellerOrderStatus("awaiting_payment", true); got != "confirmed" {
		t.Fatalf("bid NextSellerOrderStatus(awaiting_payment) = %q; want confirmed", got)
	}
	if got := NextSellerOrderStatus("expired", true); got != "confirmed" {
		t.Fatalf("bid NextSellerOrderStatus(expired) = %q; want confirmed", got)
	}
	if got := NextSellerOrderStatus("confirmed", true); got != "processing" {
		t.Fatalf("bid NextSellerOrderStatus(confirmed) = %q; want processing", got)
	}
	if got := NextSellerOrderStatus("processing", false); got != "ready_for_dispatch" {
		t.Fatalf("NextSellerOrderStatus(processing) = %q; want ready_for_dispatch", got)
	}
	if got := NextSellerOrderStatus("ready_for_dispatch", false); got != "" {
		t.Fatalf("NextSellerOrderStatus(ready_for_dispatch) = %q; want empty", got)
	}
	if got := NextSellerOrderStatus("in_transit", true); got != "" {
		t.Fatalf("NextSellerOrderStatus(in_transit) = %q; want empty", got)
	}
	if got := NextSellerOrderStatus("delivered", false); got != "" {
		t.Fatalf("NextSellerOrderStatus(delivered) = %q; want empty", got)
	}
	if got := NextSellerOrderStatus("cancelled", true); got != "" {
		t.Fatalf("NextSellerOrderStatus(cancelled) = %q; want empty", got)
	}

	customNote, err := NormalizeOrderStatusNote("processing", "  Sorting and weighing crates  ")
	if err != nil || customNote != "Sorting and weighing crates" {
		t.Fatalf("expected trimmed custom note, got %q err=%v", customNote, err)
	}
	longNote := make([]rune, 301)
	for i := range longNote {
		longNote[i] = 'a'
	}
	if _, err := NormalizeOrderStatusNote("processing", string(longNote)); err == nil {
		t.Error("expected note longer than 300 runes to fail validation")
	}
}

func TestSellerUndoAllowedOnlyForReadyForPickupBeforeDriverAccepts(t *testing.T) {
	// Undo is allowed only from ready_for_dispatch / ready_for_pickup -> processing with no active driver delivery.
	for _, current := range []string{"ready_for_dispatch", "ready_for_pickup"} {
		for _, deliveryStatus := range []string{"", "requested", "cancelled"} {
			if !CanUndoSellerReadyForPickup(current, deliveryStatus) {
				t.Errorf("expected CanUndoSellerReadyForPickup(%q, %q) = true", current, deliveryStatus)
			}
			if !CanTransitionSellerOrderStatus(current, "processing", false, deliveryStatus) {
				t.Errorf("expected direct %s -> processing (delivery=%q) to be allowed", current, deliveryStatus)
			}
			if !CanTransitionSellerOrderStatus(current, "processing", true, deliveryStatus) {
				t.Errorf("expected bid %s -> processing (delivery=%q) to be allowed", current, deliveryStatus)
			}
			if CanTransitionSellerOrderStatus(current, "confirmed", true, deliveryStatus) {
				t.Errorf("expected %s -> confirmed to be rejected", current)
			}
		}
	}

	// Once a driver accepts or progresses the delivery, undo and all seller transitions are blocked.
	for _, driverStatus := range []string{"assigned", "picked_up", "dispatched", "in_transit", "arrived", "delivered", "completed"} {
		if CanUndoSellerReadyForPickup("ready_for_dispatch", driverStatus) {
			t.Errorf("expected CanUndoSellerReadyForPickup(ready_for_dispatch, %q) = false", driverStatus)
		}
		if CanTransitionSellerOrderStatus("ready_for_dispatch", "processing", false, driverStatus) {
			t.Errorf("expected ready_for_dispatch -> processing with delivery=%q to be rejected", driverStatus)
		}
		if CanTransitionSellerOrderStatus("processing", "ready_for_dispatch", false, driverStatus) {
			t.Errorf("expected processing -> ready_for_dispatch with delivery=%q to be rejected", driverStatus)
		}
	}

	// No other stage may be undone.
	for _, pair := range [][2]string{
		{"processing", "confirmed"},
		{"confirmed", "awaiting_payment"},
		{"dispatched", "ready_for_dispatch"},
		{"in_transit", "processing"},
		{"delivered", "processing"},
		{"reviewed", "processing"},
		{"cancelled", "processing"},
	} {
		if CanUndoSellerReadyForPickup(pair[0], "") {
			t.Errorf("expected CanUndoSellerReadyForPickup(%q, \"\") = false", pair[0])
		}
		if CanTransitionSellerOrderStatus(pair[0], pair[1], true, "") ||
			CanTransitionSellerOrderStatus(pair[0], pair[1], false, "") {
			t.Errorf("expected undo %s -> %s to be rejected", pair[0], pair[1])
		}
	}

	// Default and custom undo notes.
	undoNote, err := ResolveOrderStatusNote("ready_for_dispatch", "processing", "   ")
	if err != nil || undoNote != "Ready for Pickup undone by seller; order returned to Processing." {
		t.Fatalf("unexpected default undo note: %q err=%v", undoNote, err)
	}
	customUndoNote, err := ResolveOrderStatusNote("ready_for_dispatch", "processing", "  Need to re-weigh crates  ")
	if err != nil || customUndoNote != "Need to re-weigh crates" {
		t.Fatalf("unexpected custom undo note: %q err=%v", customUndoNote, err)
	}
	forwardNote, err := ResolveOrderStatusNote("confirmed", "processing", "")
	if err != nil || forwardNote != "Order processing started by seller." {
		t.Fatalf("unexpected default forward note: %q err=%v", forwardNote, err)
	}
	longNote := make([]rune, 301)
	for i := range longNote {
		longNote[i] = 'a'
	}
	if _, err := ValidateOrderStatusNote(string(longNote)); err == nil {
		t.Error("expected ValidateOrderStatusNote to reject note > 300 runes")
	}
}

func TestNormalizeFilterValidatesAvailabilityAndRatingSort(t *testing.T) {
	filter, err := NormalizeFilter(ListingFilter{
		Availability: "low_stock",
		Sort:         "rating_desc",
	})
	if err != nil {
		t.Fatalf("expected valid filter, got %v", err)
	}
	if filter.Availability != "low_stock" || filter.Sort != "rating_desc" {
		t.Fatalf("unexpected filter: %+v", filter)
	}
	if _, err := NormalizeFilter(ListingFilter{Availability: "invalid"}); err == nil {
		t.Error("expected invalid availability filter to fail")
	}
}
