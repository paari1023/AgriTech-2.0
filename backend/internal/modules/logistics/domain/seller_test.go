package domain

import "testing"

func TestNormalizeRequestSellerDeliveryAndTransitions(t *testing.T) {
	req, err := NormalizeRequestSellerDelivery(RequestSellerDelivery{
		VehicleType:   "  Refrigerated Van ",
		PickupAddress: " Kandy Farm ",
		DropAddress:   " Colombo Market ",
	})
	if err != nil {
		t.Fatalf("expected valid delivery request, got %v", err)
	}
	if req.VehicleType != "Refrigerated Van" {
		t.Fatalf("unexpected vehicle type: %q", req.VehicleType)
	}
	if _, err := NormalizeRequestSellerDelivery(RequestSellerDelivery{VehicleType: "A"}); err == nil {
		t.Error("expected short vehicle type to be rejected")
	}

	if !CanAdvanceDeliveryStatus("requested", "in_transit") {
		t.Error("expected requested -> in_transit to be allowed")
	}
	if !CanAdvanceDeliveryStatus("in_transit", "delivered") {
		t.Error("expected in_transit -> delivered to be allowed")
	}
	if CanAdvanceDeliveryStatus("delivered", "in_transit") {
		t.Error("expected delivered -> in_transit to be rejected")
	}
}
