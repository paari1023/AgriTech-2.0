package domain

import "testing"

func TestNormalizePhone(t *testing.T) {
	for input, want := range map[string]string{
		"077 123 4567": "+94771234567",
		"077-123-4567": "+94771234567",
		"+94771234567": "+94771234567",
		"94771234567":  "+94771234567",
	} {
		got, err := NormalizePhone(input)
		if err != nil || got != want {
			t.Errorf("NormalizePhone(%q) = %q, %v; want %q", input, got, err, want)
		}
	}
	for _, input := range []string{"0612345678", "+9471234567", "077123456", "+14155552671", ""} {
		if _, err := NormalizePhone(input); err == nil {
			t.Errorf("NormalizePhone(%q) unexpectedly succeeded", input)
		}
	}
}

func TestRegistrationRoleCodesAreLimitedToThePublicAllowlist(t *testing.T) {
	public := []string{
		"farmer", "landowner", "seller", "buyer", "vehicle_owner", "driver", "warehouse_operator",
	}
	restricted := []string{
		"transport_requester", "financial_institution", "regulatory_authority", "exporter",
		"input_manufacturer",
		"super_admin", "department_admin", "agriculture_officer", "land_registry_officer", "environmental_officer",
		"consumer_affairs_officer", "bank_officer", "auditor",
	}
	for _, role := range public {
		if _, err := PublicRegistrationRole(role); err != nil {
			t.Errorf("PublicRegistrationRole(%q) error = %v", role, err)
		}
	}
	for _, role := range restricted {
		if _, err := PublicRegistrationRole(role); err == nil {
			t.Errorf("PublicRegistrationRole(%q) unexpectedly succeeded", role)
		}
		if _, err := RegistrationRole(role); err == nil {
			t.Errorf("RegistrationRole(%q) unexpectedly succeeded", role)
		}
	}
	if MaxRegistrationRoles != len(public) {
		t.Fatalf("MaxRegistrationRoles = %d, want %d", MaxRegistrationRoles, len(public))
	}
	for _, role := range []string{"Seller", "Financial Institution", "Regulatory Authority", "Transport Requester", "unknown"} {
		if _, err := RegistrationRole(role); err == nil {
			t.Errorf("RegistrationRole(%q) unexpectedly succeeded", role)
		}
	}
}
