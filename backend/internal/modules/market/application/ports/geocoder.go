package ports

import (
	"context"
	"encoding/json"
)

// Geocoder resolves Sri Lankan forward location searches and coordinate reverse-geocoding
// behind an outbound port so HTTP handlers and frontend clients do not depend directly
// on external Nominatim transport details.
type Geocoder interface {
	SearchLocations(ctx context.Context, query string, limit int) (json.RawMessage, error)
	ReverseGeocode(ctx context.Context, lat, lng float64) (json.RawMessage, error)
}
