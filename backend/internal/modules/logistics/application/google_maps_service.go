package application

import (
	"context"
	"errors"
	"strings"
	"sync"
	"time"
)

const (
	GoogleMapsDailyLimitPerService = 320
	GoogleCoordsMaxAge             = 30 * 24 * time.Hour

	MapsServiceAutocomplete = "autocomplete"
	MapsServicePlaceDetails = "place_details"
	MapsServiceGeocode      = "geocode"
	MapsServiceRoutes       = "routes"
)

var (
	ErrMapsUnavailable    = errors.New("maps unavailable")
	ErrMapsInvalidInput   = errors.New("invalid maps input")
	ErrMapsRateLimited    = errors.New("too many maps requests")
	ErrMapsRouteForbidden = errors.New("driver is not assigned to this delivery")
)

type LatLng struct {
	Lat float64 `json:"lat"`
	Lng float64 `json:"lng"`
}

type AutocompleteSuggestion struct {
	PlaceID     string `json:"placeId"`
	Description string `json:"description"`
	MainText    string `json:"mainText,omitempty"`
	Secondary   string `json:"secondaryText,omitempty"`
}

type PlaceDetailsResult struct {
	PlaceID          string    `json:"placeId"`
	FormattedAddress string    `json:"formattedAddress"`
	Location         LatLng    `json:"location"`
	FetchedAt        time.Time `json:"fetchedAt"`
}

type GeocodeResult struct {
	FormattedAddress string    `json:"formattedAddress"`
	PlaceID          string    `json:"placeId,omitempty"`
	Location         LatLng    `json:"location"`
	FetchedAt        time.Time `json:"fetchedAt"`
}

type ComputeRouteResult struct {
	DistanceMeters  int    `json:"distanceMeters"`
	Duration        string `json:"duration"`
	EncodedPolyline string `json:"encodedPolyline"`
}

// ErrGoogleQuotaExceeded is returned by the outbound client on HTTP 429 or Google quota errors.
var ErrGoogleQuotaExceeded = errors.New("google maps quota exceeded")

type GoogleMapsClient interface {
	Autocomplete(ctx context.Context, input, sessionToken string) ([]AutocompleteSuggestion, error)
	PlaceDetails(ctx context.Context, placeID, sessionToken string) (PlaceDetailsResult, error)
	GeocodeAddress(ctx context.Context, address string) (GeocodeResult, error)
	ReverseGeocode(ctx context.Context, lat, lng float64) (GeocodeResult, error)
	ComputeRoute(ctx context.Context, origin, destination LatLng) (ComputeRouteResult, error)
}

// DriverRouteAuthorizer verifies that the logged-in driver is assigned to the given delivery.
type DriverRouteAuthorizer interface {
	IsDriverAssignedToDelivery(ctx context.Context, driverUserID, deliveryID string) (bool, error)
}

type dailyCounters struct {
	day    string // YYYY-MM-DD in America/Los_Angeles
	counts map[string]int
	capped map[string]bool
}

type userWindow struct {
	windowStart time.Time
	count       int
}

type GoogleMapsService struct {
	client     GoogleMapsClient
	authorizer DriverRouteAuthorizer
	enabled    bool
	nowFn      func() time.Time
	pacificLoc *time.Location

	mu         sync.Mutex
	daily      dailyCounters
	userLimits map[string]userWindow
	perMinMax  int
}

func NewGoogleMapsService(client GoogleMapsClient, authorizer DriverRouteAuthorizer, enabled bool) *GoogleMapsService {
	loc, err := time.LoadLocation("America/Los_Angeles")
	if err != nil {
		// Fallback fixed offset UTC-8 (safe if tzdata is missing)
		loc = time.FixedZone("PST", -8*3600)
	}
	return &GoogleMapsService{
		client:     client,
		authorizer: authorizer,
		enabled:    enabled && client != nil,
		nowFn:      time.Now,
		pacificLoc: loc,
		daily: dailyCounters{
			counts: make(map[string]int),
			capped: make(map[string]bool),
		},
		userLimits: make(map[string]userWindow),
		perMinMax:  20,
	}
}

func (s *GoogleMapsService) SetClock(nowFn func() time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if nowFn != nil {
		s.nowFn = nowFn
	}
}

func (s *GoogleMapsService) IsEnabled() bool {
	return s.enabled
}

// AreGoogleCoordsExpired reports whether cached Google coordinates are missing or older than 30 days.
func AreGoogleCoordsExpired(fetchedAt *time.Time, now time.Time) bool {
	if fetchedAt == nil || fetchedAt.IsZero() {
		return true
	}
	return now.Sub(*fetchedAt) > GoogleCoordsMaxAge
}

// DailyCallCount returns the number of outbound calls recorded today (Pacific time) for a service.
// Contains no personal data.
func (s *GoogleMapsService) DailyCallCount(service string) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.resetDailyIfNeededLocked(s.nowFn())
	return s.daily.counts[service]
}

func (s *GoogleMapsService) Autocomplete(ctx context.Context, userID, input, sessionToken string) ([]AutocompleteSuggestion, error) {
	if !s.enabled {
		return nil, ErrMapsUnavailable
	}
	trimmed := strings.TrimSpace(input)
	if len([]rune(trimmed)) < 3 || len([]rune(trimmed)) > 200 {
		return nil, ErrMapsInvalidInput
	}
	if err := s.allowRequest(userID, MapsServiceAutocomplete); err != nil {
		return nil, err
	}
	res, err := s.client.Autocomplete(ctx, trimmed, strings.TrimSpace(sessionToken))
	if err != nil {
		s.handleClientError(MapsServiceAutocomplete, err)
		return nil, ErrMapsUnavailable
	}
	return res, nil
}

func (s *GoogleMapsService) PlaceDetails(ctx context.Context, userID, placeID, sessionToken string) (PlaceDetailsResult, error) {
	if !s.enabled {
		return PlaceDetailsResult{}, ErrMapsUnavailable
	}
	pid := strings.TrimSpace(placeID)
	if pid == "" || len(pid) > 300 {
		return PlaceDetailsResult{}, ErrMapsInvalidInput
	}
	if err := s.allowRequest(userID, MapsServicePlaceDetails); err != nil {
		return PlaceDetailsResult{}, err
	}
	res, err := s.client.PlaceDetails(ctx, pid, strings.TrimSpace(sessionToken))
	if err != nil {
		s.handleClientError(MapsServicePlaceDetails, err)
		return PlaceDetailsResult{}, ErrMapsUnavailable
	}
	if res.FetchedAt.IsZero() {
		res.FetchedAt = s.nowFn().UTC()
	}
	return res, nil
}

func (s *GoogleMapsService) Geocode(ctx context.Context, userID, address string, lat, lng *float64) (GeocodeResult, error) {
	if !s.enabled {
		return GeocodeResult{}, ErrMapsUnavailable
	}
	addr := strings.TrimSpace(address)
	hasCoords := lat != nil && lng != nil
	if addr == "" && !hasCoords {
		return GeocodeResult{}, ErrMapsInvalidInput
	}
	if hasCoords && (*lat < -90 || *lat > 90 || *lng < -180 || *lng > 180) {
		return GeocodeResult{}, ErrMapsInvalidInput
	}
	if err := s.allowRequest(userID, MapsServiceGeocode); err != nil {
		return GeocodeResult{}, err
	}
	var (
		res GeocodeResult
		err error
	)
	if hasCoords {
		res, err = s.client.ReverseGeocode(ctx, *lat, *lng)
	} else {
		res, err = s.client.GeocodeAddress(ctx, addr)
	}
	if err != nil {
		s.handleClientError(MapsServiceGeocode, err)
		return GeocodeResult{}, ErrMapsUnavailable
	}
	if res.FetchedAt.IsZero() {
		res.FetchedAt = s.nowFn().UTC()
	}
	return res, nil
}

func (s *GoogleMapsService) ComputeRouteForDriver(ctx context.Context, driverUserID, deliveryID string, origin, destination LatLng) (ComputeRouteResult, error) {
	if !s.enabled {
		return ComputeRouteResult{}, ErrMapsUnavailable
	}
	delID := strings.TrimSpace(deliveryID)
	if delID == "" {
		return ComputeRouteResult{}, ErrMapsInvalidInput
	}
	if origin.Lat < -90 || origin.Lat > 90 || origin.Lng < -180 || origin.Lng > 180 ||
		destination.Lat < -90 || destination.Lat > 90 || destination.Lng < -180 || destination.Lng > 180 {
		return ComputeRouteResult{}, ErrMapsInvalidInput
	}
	if s.authorizer != nil {
		ok, err := s.authorizer.IsDriverAssignedToDelivery(ctx, driverUserID, delID)
		if err != nil || !ok {
			return ComputeRouteResult{}, ErrMapsRouteForbidden
		}
	}
	if err := s.allowRequest(driverUserID, MapsServiceRoutes); err != nil {
		return ComputeRouteResult{}, err
	}
	res, err := s.client.ComputeRoute(ctx, origin, destination)
	if err != nil {
		s.handleClientError(MapsServiceRoutes, err)
		return ComputeRouteResult{}, ErrMapsUnavailable
	}
	return res, nil
}

func (s *GoogleMapsService) allowRequest(userID, service string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.nowFn()
	s.resetDailyIfNeededLocked(now)

	// Per-user rate limit (per minute window)
	if userID != "" {
		w := s.userLimits[userID]
		if now.Sub(w.windowStart) >= time.Minute {
			w = userWindow{windowStart: now, count: 0}
		}
		if w.count >= s.perMinMax {
			return ErrMapsRateLimited
		}
		w.count++
		s.userLimits[userID] = w
	}

	// Daily service quota cap (resets at midnight Pacific time)
	if s.daily.capped[service] || s.daily.counts[service] >= GoogleMapsDailyLimitPerService {
		return ErrMapsUnavailable
	}
	s.daily.counts[service]++
	return nil
}

func (s *GoogleMapsService) handleClientError(service string, err error) {
	if errors.Is(err, ErrGoogleQuotaExceeded) {
		s.mu.Lock()
		s.resetDailyIfNeededLocked(s.nowFn())
		s.daily.capped[service] = true
		s.mu.Unlock()
	}
}

func (s *GoogleMapsService) resetDailyIfNeededLocked(now time.Time) {
	today := now.In(s.pacificLoc).Format("2006-01-02")
	if s.daily.day != today {
		s.daily.day = today
		s.daily.counts = make(map[string]int)
		s.daily.capped = make(map[string]bool)
	}
}
