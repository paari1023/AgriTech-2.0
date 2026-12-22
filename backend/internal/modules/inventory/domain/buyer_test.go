package domain

import (
	"math"
	"testing"
	"time"
)

func TestValidateCreateBookingRejectsInvalidQuantityAndDates(t *testing.T) {
	today := time.Now().UTC().Truncate(24 * time.Hour)
	valid := CreateBooking{
		WarehouseID: "warehouse-id",
		QuantityKg:  12.5,
		FromDate:    today,
		ToDate:      today.AddDate(0, 0, 2),
	}
	if err := ValidateCreateBooking(valid); err != nil {
		t.Fatalf("valid request rejected: %v", err)
	}

	for _, invalid := range []CreateBooking{
		{WarehouseID: valid.WarehouseID, QuantityKg: 0, FromDate: today, ToDate: today},
		{WarehouseID: valid.WarehouseID, QuantityKg: math.NaN(), FromDate: today, ToDate: today},
		{WarehouseID: valid.WarehouseID, QuantityKg: 1, FromDate: today, ToDate: today.AddDate(1, 1, 0)},
		{WarehouseID: valid.WarehouseID, QuantityKg: 1, FromDate: today.AddDate(0, 0, 1), ToDate: today},
	} {
		if err := ValidateCreateBooking(invalid); err == nil {
			t.Errorf("expected invalid booking to be rejected: %+v", invalid)
		}
	}
}
