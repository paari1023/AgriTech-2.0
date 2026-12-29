package postgres

import (
	"encoding/json"
	"math"
	"strings"
)

const (
	pickupMetadataPrefix = "\n<!--agritech-pickup:"
	pickupMetadataSuffix = "-->"
)

type embeddedPickupMetadata struct {
	NearestTown   string   `json:"t,omitempty"`
	PickupAddress string   `json:"a,omitempty"`
	PickupLat     *float64 `json:"lat,omitempty"`
	PickupLng     *float64 `json:"lng,omitempty"`
}

func validCoordinatePair(lat, lng *float64) bool {
	if lat == nil || lng == nil {
		return false
	}
	if math.IsNaN(*lat) || math.IsInf(*lat, 0) || math.IsNaN(*lng) || math.IsInf(*lng, 0) {
		return false
	}
	return *lat >= -90 && *lat <= 90 && *lng >= -180 && *lng <= 180
}

// stripEmbeddedPickupMetadata removes any trailing embedded pickup block from description
// and returns both the clean user-visible description and the parsed metadata (if valid).
func stripEmbeddedPickupMetadata(rawDescription string) (cleanDescription string, meta embeddedPickupMetadata, found bool) {
	idx := strings.LastIndex(rawDescription, pickupMetadataPrefix)
	if idx < 0 {
		trimmedIdx := strings.LastIndex(rawDescription, strings.TrimPrefix(pickupMetadataPrefix, "\n"))
		if trimmedIdx != 0 {
			return rawDescription, embeddedPickupMetadata{}, false
		}
		idx = 0
	}

	prefix := pickupMetadataPrefix
	if idx == 0 && !strings.HasPrefix(rawDescription, pickupMetadataPrefix) {
		prefix = strings.TrimPrefix(pickupMetadataPrefix, "\n")
	}

	rest := rawDescription[idx+len(prefix):]
	endIdx := strings.Index(rest, pickupMetadataSuffix)
	if endIdx < 0 || strings.TrimSpace(rest[endIdx+len(pickupMetadataSuffix):]) != "" {
		return rawDescription, embeddedPickupMetadata{}, false
	}

	payload := rest[:endIdx]
	var parsed embeddedPickupMetadata
	if err := json.Unmarshal([]byte(payload), &parsed); err != nil {
		return rawDescription, embeddedPickupMetadata{}, false
	}
	if !validCoordinatePair(parsed.PickupLat, parsed.PickupLng) {
		parsed.PickupLat = nil
		parsed.PickupLng = nil
	}
	parsed.NearestTown = strings.TrimSpace(parsed.NearestTown)
	parsed.PickupAddress = strings.TrimSpace(parsed.PickupAddress)
	return strings.TrimRight(rawDescription[:idx], "\r\n"), parsed, true
}

// packListingDescriptionWithPickup embeds structured pickup metadata into description
// when migration 019 database columns (nearest_town, pickup_address, pickup_lat, pickup_lng)
// are not yet present in market.market_listings.
func packListingDescriptionWithPickup(
	description,
	nearestTown,
	pickupAddress string,
	pickupLat,
	pickupLng *float64,
) string {
	cleanDesc, _, _ := stripEmbeddedPickupMetadata(description)
	cleanDesc = strings.TrimSpace(cleanDesc)

	town := strings.TrimSpace(nearestTown)
	addr := strings.TrimSpace(pickupAddress)
	var latPtr, lngPtr *float64
	if validCoordinatePair(pickupLat, pickupLng) {
		latVal := *pickupLat
		lngVal := *pickupLng
		latPtr = &latVal
		lngPtr = &lngVal
	}

	if town == "" && addr == "" && latPtr == nil && lngPtr == nil {
		return cleanDesc
	}

	encoded, err := json.Marshal(embeddedPickupMetadata{
		NearestTown:   town,
		PickupAddress: addr,
		PickupLat:     latPtr,
		PickupLng:     lngPtr,
	})
	if err != nil {
		return cleanDesc
	}

	block := strings.TrimPrefix(pickupMetadataPrefix, "\n") + string(encoded) + pickupMetadataSuffix
	if cleanDesc == "" {
		return block
	}
	return cleanDesc + "\n" + block
}

// unpackListingDescriptionAndPickup extracts clean user-facing description text and merges
// dedicated column values (if present) with any fallback embedded pickup metadata.
func unpackListingDescriptionAndPickup(
	rawDescription,
	colNearestTown,
	colPickupAddress string,
	colPickupLat,
	colPickupLng *float64,
) (cleanDesc, nearestTown, pickupAddress string, pickupLat, pickupLng *float64) {
	clean, meta, found := stripEmbeddedPickupMetadata(rawDescription)
	cleanDesc = clean
	nearestTown = strings.TrimSpace(colNearestTown)
	pickupAddress = strings.TrimSpace(colPickupAddress)
	if validCoordinatePair(colPickupLat, colPickupLng) {
		latVal := *colPickupLat
		lngVal := *colPickupLng
		pickupLat = &latVal
		pickupLng = &lngVal
	}

	if !found {
		return cleanDesc, nearestTown, pickupAddress, pickupLat, pickupLng
	}
	if nearestTown == "" {
		nearestTown = meta.NearestTown
	}
	if pickupAddress == "" {
		pickupAddress = meta.PickupAddress
	}
	if pickupLat == nil || pickupLng == nil {
		pickupLat = meta.PickupLat
		pickupLng = meta.PickupLng
	}
	return cleanDesc, nearestTown, pickupAddress, pickupLat, pickupLng
}
