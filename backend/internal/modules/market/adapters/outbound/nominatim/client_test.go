package nominatim_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/paari1023/AgriTech/backend/internal/modules/market/adapters/outbound/nominatim"
)

func TestClientSearchAndReverseWithCachingAndHeaders(t *testing.T) {
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		if !strings.Contains(r.Header.Get("User-Agent"), "AgriTech-Marketplace") {
			t.Errorf("missing compliant User-Agent header: %q", r.Header.Get("User-Agent"))
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/search":
			if got := r.URL.Query().Get("countrycodes"); got != "lk" {
				t.Errorf("countrycodes = %q; want lk", got)
			}
			_, _ = w.Write([]byte(`[{"place_id":1001,"name":"University of Moratuwa","lat":"6.795128","lon":"79.900867","display_name":"University of Moratuwa, Moratuwa, Colombo District, Sri Lanka"}]`))
		case "/reverse":
			_, _ = w.Write([]byte(`{"place_id":1001,"name":"Katubedda Pickup Gate","lat":"6.795800","lon":"79.901450","display_name":"Katubedda Pickup Gate, Moratuwa, Colombo District, Sri Lanka"}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	client := nominatim.NewClient(nominatim.WithBaseURL(srv.URL), nominatim.WithHTTPClient(srv.Client()))

	res1, err := client.SearchLocations(context.Background(), "University of Moratuwa", 8)
	if err != nil {
		t.Fatalf("SearchLocations error: %v", err)
	}
	if !strings.Contains(string(res1), "University of Moratuwa") {
		t.Fatalf("unexpected search payload: %s", string(res1))
	}

	// Second identical search should hit in-memory TTL cache without another upstream HTTP call
	res2, err := client.SearchLocations(context.Background(), "  university of moratuwa  ", 8)
	if err != nil {
		t.Fatalf("cached SearchLocations error: %v", err)
	}
	if string(res1) != string(res2) || hits.Load() != 1 {
		t.Fatalf("expected cached search hit (hits=%d); want 1", hits.Load())
	}

	rev1, err := client.ReverseGeocode(context.Background(), 6.7958, 79.90145)
	if err != nil {
		t.Fatalf("ReverseGeocode error: %v", err)
	}
	if !strings.Contains(string(rev1), "Katubedda Pickup Gate") {
		t.Fatalf("unexpected reverse payload: %s", string(rev1))
	}
	if hits.Load() != 2 {
		t.Fatalf("hits after reverse = %d; want 2", hits.Load())
	}
}
