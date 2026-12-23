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
	if !CanAdvanceSellerOrderStatus("awaiting_payment", "ready_for_dispatch") {
		t.Error("expected awaiting_payment -> ready_for_dispatch to be allowed")
	}
	if !CanAdvanceSellerOrderStatus("ready_for_dispatch", "in_transit") {
		t.Error("expected ready_for_dispatch -> in_transit to be allowed")
	}
	if !CanAdvanceSellerOrderStatus("in_transit", "delivered") {
		t.Error("expected in_transit -> delivered to be allowed")
	}
	for _, pair := range [][2]string{
		{"cancelled", "ready_for_dispatch"},
		{"expired", "ready_for_dispatch"},
		{"delivered", "in_transit"},
		{"awaiting_payment", "delivered"},
		{"ready_for_dispatch", "delivered"},
	} {
		if CanAdvanceSellerOrderStatus(pair[0], pair[1]) {
			t.Errorf("expected transition %s -> %s to be rejected", pair[0], pair[1])
		}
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
