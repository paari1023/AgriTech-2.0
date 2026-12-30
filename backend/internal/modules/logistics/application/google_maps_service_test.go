package application

import (
	"context"
	"errors"
	"testing"
	"time"
)

type fakeGoogleMapsClient struct {
	autocompleteCalls int
	detailsCalls      int
	geocodeCalls      int
	routeCalls        int
	errToReturn       error
	lastSessionToken  string
}

func (f *fakeGoogleMapsClient) Autocomplete(_ context.Context, _, sessionToken string) ([]AutocompleteSuggestion, error) {
	f.autocompleteCalls++
	f.lastSessionToken = sessionToken
	if f.errToReturn != nil {
		return nil, f.errToReturn
	}
	return []AutocompleteSuggestion{
		{PlaceID: "TEST-place-1", Description: "TEST Dambulla Economic Centre, Sri Lanka"},
	}, nil
}

func (f *fakeGoogleMapsClient) PlaceDetails(_ context.Context, placeID, sessionToken string) (PlaceDetailsResult, error) {
	f.detailsCalls++
	f.lastSessionToken = sessionToken
	if f.errToReturn != nil {
		return PlaceDetailsResult{}, f.errToReturn
	}
	return PlaceDetailsResult{
		PlaceID:          placeID,
		FormattedAddress: "TEST Dambulla Economic Centre, Sri Lanka",
		Location:         LatLng{Lat: 7.8731, Lng: 80.6517},
		FetchedAt:        time.Now().UTC(),
	}, nil
}

func (f *fakeGoogleMapsClient) GeocodeAddress(_ context.Context, _ string) (GeocodeResult, error) {
	f.geocodeCalls++
	if f.errToReturn != nil {
		return GeocodeResult{}, f.errToReturn
	}
	return GeocodeResult{
		FormattedAddress: "TEST Colombo, Sri Lanka",
		Location:         LatLng{Lat: 6.9271, Lng: 79.8612},
		FetchedAt:        time.Now().UTC(),
	}, nil
}

func (f *fakeGoogleMapsClient) ReverseGeocode(_ context.Context, lat, lng float64) (GeocodeResult, error) {
	f.geocodeCalls++
	if f.errToReturn != nil {
		return GeocodeResult{}, f.errToReturn
	}
	return GeocodeResult{
		FormattedAddress: "TEST Pin Location, Sri Lanka",
		Location:         LatLng{Lat: lat, Lng: lng},
		FetchedAt:        time.Now().UTC(),
	}, nil
}

func (f *fakeGoogleMapsClient) ComputeRoute(_ context.Context, _, _ LatLng) (ComputeRouteResult, error) {
	f.routeCalls++
	if f.errToReturn != nil {
		return ComputeRouteResult{}, f.errToReturn
	}
	return ComputeRouteResult{
		DistanceMeters:  124000,
		Duration:        "10800s",
		EncodedPolyline: "TEST_POLYLINE",
	}, nil
}

type fakeRouteAuthorizer struct {
	allowedDriver   string
	allowedDelivery string
}

func (a *fakeRouteAuthorizer) IsDriverAssignedToDelivery(_ context.Context, driverUserID, deliveryID string) (bool, error) {
	return driverUserID == a.allowedDriver && deliveryID == a.allowedDelivery, nil
}

func TestGoogleMapsService_MissingKeyDisablesMaps(t *testing.T) {
	fake := &fakeGoogleMapsClient{}
	svc := NewGoogleMapsService(fake, nil, false)

	if svc.IsEnabled() {
		t.Fatal("expected maps to be disabled when key is missing")
	}
	if _, err := svc.Autocomplete(context.Background(), "user-1", "Dambulla", "tok-1"); !errors.Is(err, ErrMapsUnavailable) {
		t.Fatalf("expected ErrMapsUnavailable, got %v", err)
	}
	if fake.autocompleteCalls != 0 {
		t.Fatalf("expected 0 outbound calls, got %d", fake.autocompleteCalls)
	}
}

func TestGoogleMapsService_QuotaReachedDoesNotRetry(t *testing.T) {
	fake := &fakeGoogleMapsClient{errToReturn: ErrGoogleQuotaExceeded}
	svc := NewGoogleMapsService(fake, nil, true)

	if _, err := svc.Autocomplete(context.Background(), "user-1", "Dambulla", "tok-1"); !errors.Is(err, ErrMapsUnavailable) {
		t.Fatalf("expected ErrMapsUnavailable on quota error, got %v", err)
	}
	if fake.autocompleteCalls != 1 {
		t.Fatalf("expected 1 call without retry, got %d", fake.autocompleteCalls)
	}
	// Second call must short-circuit without calling Google again
	if _, err := svc.Autocomplete(context.Background(), "user-1", "Colombo", "tok-2"); !errors.Is(err, ErrMapsUnavailable) {
		t.Fatalf("expected ErrMapsUnavailable when capped, got %v", err)
	}
	if fake.autocompleteCalls != 1 {
		t.Fatalf("expected still 1 call after quota cap, got %d", fake.autocompleteCalls)
	}
}

func TestGoogleMapsService_AnotherDriverRefused(t *testing.T) {
	fake := &fakeGoogleMapsClient{}
	auth := &fakeRouteAuthorizer{allowedDriver: "driver-1", allowedDelivery: "del-1"}
	svc := NewGoogleMapsService(fake, auth, true)

	_, err := svc.ComputeRouteForDriver(
		context.Background(),
		"driver-OTHER",
		"del-1",
		LatLng{Lat: 7.87, Lng: 80.65},
		LatLng{Lat: 6.92, Lng: 79.86},
	)
	if !errors.Is(err, ErrMapsRouteForbidden) {
		t.Fatalf("expected ErrMapsRouteForbidden, got %v", err)
	}
	if fake.routeCalls != 0 {
		t.Fatalf("expected 0 route calls for unauthorized driver, got %d", fake.routeCalls)
	}
}

func TestGoogleMapsService_ExpiredCoordinates(t *testing.T) {
	now := time.Date(2026, 12, 29, 12, 0, 0, 0, time.UTC)
	fresh := now.Add(-10 * 24 * time.Hour)
	expired := now.Add(-31 * 24 * time.Hour)

	if AreGoogleCoordsExpired(nil, now) != true {
		t.Fatal("nil fetchedAt should be treated as expired")
	}
	if AreGoogleCoordsExpired(&fresh, now) != false {
		t.Fatal("10-day-old coordinates should not be expired")
	}
	if AreGoogleCoordsExpired(&expired, now) != true {
		t.Fatal("31-day-old coordinates should be expired")
	}
}
