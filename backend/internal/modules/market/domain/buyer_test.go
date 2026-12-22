package domain

import (
	"math"
	"testing"
)

func TestNormalizeFilterRejectsNonFinitePriceAndExcessivePage(t *testing.T) {
	nan := math.NaN()
	infinity := math.Inf(1)
	for _, filter := range []ListingFilter{
		{MinPrice: &nan},
		{MaxPrice: &infinity},
		{Page: 1_000_001},
	} {
		if _, err := NormalizeFilter(filter); err == nil {
			t.Errorf("expected invalid filter to be rejected: %+v", filter)
		}
	}
}
