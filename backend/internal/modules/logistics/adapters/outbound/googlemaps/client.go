package googlemaps

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/application"
)

const (
	placesBaseURL    = "https://places.googleapis.com/v1"
	geocodeBaseURL   = "https://maps.googleapis.com/maps/api/geocode/json"
	routesComputeURL = "https://routes.googleapis.com/directions/v2:computeRoutes"
)

// Client calls Google Maps server APIs using the server key.
// It NEVER logs request URLs or raw errors that could contain the key.
// It NEVER retries on quota errors.
type Client struct {
	apiKey     string
	httpClient *http.Client
}

func NewClient(apiKey string) *Client {
	return &Client{
		apiKey: strings.TrimSpace(apiKey),
		httpClient: &http.Client{
			Timeout: 5 * time.Second,
		},
	}
}

func (c *Client) Autocomplete(ctx context.Context, input, sessionToken string) ([]application.AutocompleteSuggestion, error) {
	payload := map[string]any{
		"input":               input,
		"includedRegionCodes": []string{"LK"},
	}
	if sessionToken != "" {
		payload["sessionToken"] = sessionToken
	}
	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return nil, errors.New("maps request encoding failed")
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, placesBaseURL+"/places:autocomplete", bytes.NewReader(bodyBytes))
	if err != nil {
		return nil, errors.New("maps request creation failed")
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Goog-Api-Key", c.apiKey)
	req.Header.Set("X-Goog-FieldMask", "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, errors.New("maps autocomplete request failed")
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusTooManyRequests {
		return nil, application.ErrGoogleQuotaExceeded
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, errors.New("maps autocomplete unavailable")
	}

	var decoded struct {
		Suggestions []struct {
			PlacePrediction struct {
				PlaceID string `json:"placeId"`
				Text    struct {
					Text string `json:"text"`
				} `json:"text"`
				StructuredFormat struct {
					MainText struct {
						Text string `json:"text"`
					} `json:"mainText"`
					SecondaryText struct {
						Text string `json:"text"`
					} `json:"secondaryText"`
				} `json:"structuredFormat"`
			} `json:"placePrediction"`
		} `json:"suggestions"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&decoded); err != nil {
		return nil, errors.New("maps autocomplete response invalid")
	}

	out := make([]application.AutocompleteSuggestion, 0, len(decoded.Suggestions))
	for _, s := range decoded.Suggestions {
		p := s.PlacePrediction
		if p.PlaceID == "" {
			continue
		}
		out = append(out, application.AutocompleteSuggestion{
			PlaceID:     p.PlaceID,
			Description: p.Text.Text,
			MainText:    p.StructuredFormat.MainText.Text,
			Secondary:   p.StructuredFormat.SecondaryText.Text,
		})
	}
	return out, nil
}

func (c *Client) PlaceDetails(ctx context.Context, placeID, sessionToken string) (application.PlaceDetailsResult, error) {
	endpoint := placesBaseURL + "/places/" + url.PathEscape(placeID)
	if sessionToken != "" {
		endpoint += "?sessionToken=" + url.QueryEscape(sessionToken)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return application.PlaceDetailsResult{}, errors.New("maps request creation failed")
	}
	req.Header.Set("X-Goog-Api-Key", c.apiKey)
	// Request only id, formattedAddress and location
	req.Header.Set("X-Goog-FieldMask", "id,formattedAddress,location")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return application.PlaceDetailsResult{}, errors.New("maps place details request failed")
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusTooManyRequests {
		return application.PlaceDetailsResult{}, application.ErrGoogleQuotaExceeded
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return application.PlaceDetailsResult{}, errors.New("maps place details unavailable")
	}

	var decoded struct {
		ID               string `json:"id"`
		FormattedAddress string `json:"formattedAddress"`
		Location         struct {
			Latitude  float64 `json:"latitude"`
			Longitude float64 `json:"longitude"`
		} `json:"location"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&decoded); err != nil {
		return application.PlaceDetailsResult{}, errors.New("maps place details response invalid")
	}

	return application.PlaceDetailsResult{
		PlaceID:          decoded.ID,
		FormattedAddress: decoded.FormattedAddress,
		Location: application.LatLng{
			Lat: decoded.Location.Latitude,
			Lng: decoded.Location.Longitude,
		},
		FetchedAt: time.Now().UTC(),
	}, nil
}

func (c *Client) GeocodeAddress(ctx context.Context, address string) (application.GeocodeResult, error) {
	params := url.Values{}
	params.Set("address", address)
	params.Set("region", "lk")
	params.Set("key", c.apiKey)
	return c.callGeocode(ctx, params)
}

func (c *Client) ReverseGeocode(ctx context.Context, lat, lng float64) (application.GeocodeResult, error) {
	params := url.Values{}
	params.Set("latlng", fmt.Sprintf("%f,%f", lat, lng))
	params.Set("key", c.apiKey)
	return c.callGeocode(ctx, params)
}

func (c *Client) callGeocode(ctx context.Context, params url.Values) (application.GeocodeResult, error) {
	// Key is in the URL query string for Geocoding v3 — never log this URL or raw HTTP errors.
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, geocodeBaseURL+"?"+params.Encode(), nil)
	if err != nil {
		return application.GeocodeResult{}, errors.New("maps geocode request creation failed")
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return application.GeocodeResult{}, errors.New("maps geocode request failed")
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusTooManyRequests {
		return application.GeocodeResult{}, application.ErrGoogleQuotaExceeded
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return application.GeocodeResult{}, errors.New("maps geocode unavailable")
	}

	var decoded struct {
		Status  string `json:"status"`
		Results []struct {
			PlaceID          string `json:"place_id"`
			FormattedAddress string `json:"formatted_address"`
			Geometry         struct {
				Location struct {
					Lat float64 `json:"lat"`
					Lng float64 `json:"lng"`
				} `json:"location"`
			} `json:"geometry"`
		} `json:"results"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&decoded); err != nil {
		return application.GeocodeResult{}, errors.New("maps geocode response invalid")
	}
	if decoded.Status == "OVER_QUERY_LIMIT" || decoded.Status == "OVER_DAILY_LIMIT" {
		return application.GeocodeResult{}, application.ErrGoogleQuotaExceeded
	}
	if decoded.Status != "OK" || len(decoded.Results) == 0 {
		return application.GeocodeResult{}, errors.New("maps geocode returned no results")
	}
	first := decoded.Results[0]
	return application.GeocodeResult{
		PlaceID:          first.PlaceID,
		FormattedAddress: first.FormattedAddress,
		Location: application.LatLng{
			Lat: first.Geometry.Location.Lat,
			Lng: first.Geometry.Location.Lng,
		},
		FetchedAt: time.Now().UTC(),
	}, nil
}

func (c *Client) ComputeRoute(ctx context.Context, origin, destination application.LatLng) (application.ComputeRouteResult, error) {
	payload := map[string]any{
		"origin": map[string]any{
			"location": map[string]any{
				"latLng": map[string]float64{
					"latitude":  origin.Lat,
					"longitude": origin.Lng,
				},
			},
		},
		"destination": map[string]any{
			"location": map[string]any{
				"latLng": map[string]float64{
					"latitude":  destination.Lat,
					"longitude": destination.Lng,
				},
			},
		},
		"travelMode":        "DRIVE",
		"routingPreference": "TRAFFIC_UNAWARE",
	}
	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return application.ComputeRouteResult{}, errors.New("maps route encoding failed")
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, routesComputeURL, bytes.NewReader(bodyBytes))
	if err != nil {
		return application.ComputeRouteResult{}, errors.New("maps route request creation failed")
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Goog-Api-Key", c.apiKey)
	// Request only distance, duration and encoded polyline
	req.Header.Set("X-Goog-FieldMask", "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return application.ComputeRouteResult{}, errors.New("maps route request failed")
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusTooManyRequests {
		return application.ComputeRouteResult{}, application.ErrGoogleQuotaExceeded
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return application.ComputeRouteResult{}, errors.New("maps route unavailable")
	}

	var decoded struct {
		Routes []struct {
			DistanceMeters int    `json:"distanceMeters"`
			Duration       string `json:"duration"`
			Polyline       struct {
				EncodedPolyline string `json:"encodedPolyline"`
			} `json:"polyline"`
		} `json:"routes"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&decoded); err != nil {
		return application.ComputeRouteResult{}, errors.New("maps route response invalid")
	}
	if len(decoded.Routes) == 0 {
		return application.ComputeRouteResult{}, errors.New("maps route returned no results")
	}
	r := decoded.Routes[0]
	return application.ComputeRouteResult{
		DistanceMeters:  r.DistanceMeters,
		Duration:        r.Duration,
		EncodedPolyline: r.Polyline.EncodedPolyline,
	}, nil
}
