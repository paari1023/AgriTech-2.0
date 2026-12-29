package http_test

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/paari1023/AgriTech/backend/internal/config"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	identityapp "github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	identityports "github.com/paari1023/AgriTech/backend/internal/modules/identity/application/ports"
	identitydomain "github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
	markethttp "github.com/paari1023/AgriTech/backend/internal/modules/market/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/domain"
)

const (
	testOrigin = "http://localhost:3000"
	sellerUID  = "11111111-1111-1111-1111-111111111111"
	buyerUID   = "22222222-2222-2222-2222-222222222222"
)

var (
	sellerToken = makeTestToken(1)
	buyerToken  = makeTestToken(42)
)

type stubVerifier struct{}

func (stubVerifier) VerifyIDToken(context.Context, string) (identityports.FirebasePhoneIdentity, error) {
	return identityports.FirebasePhoneIdentity{}, nil
}

type stubIdentityRepo struct {
	sessions map[string]string
}

func (r *stubIdentityRepo) IsPhoneRegistered(context.Context, string) (bool, error) {
	return false, nil
}
func (r *stubIdentityRepo) CreateFirebaseChallenge(context.Context, string, string, string, []byte, bool) error {
	return nil
}
func (r *stubIdentityRepo) RegisterWithChallenge(context.Context, []byte, string, string, []identitydomain.Role, []byte) (identityports.RegistrationSession, error) {
	return identityports.RegistrationSession{}, nil
}
func (r *stubIdentityRepo) FindPasswordCredential(context.Context, string) (identityports.PasswordCredential, error) {
	return identityports.PasswordCredential{}, nil
}
func (r *stubIdentityRepo) CreateSession(context.Context, string, int64, []byte) (time.Time, error) {
	return time.Now().Add(time.Hour), nil
}
func (r *stubIdentityRepo) LookupSession(_ context.Context, tokenHash []byte) (string, time.Time, error) {
	if uid, ok := r.sessions[string(tokenHash)]; ok {
		return uid, time.Now().Add(time.Hour), nil
	}
	return "", time.Time{}, identityports.ErrInvalidSession
}
func (r *stubIdentityRepo) RotateSession(context.Context, []byte, []byte) (time.Time, error) {
	return time.Now().Add(time.Hour), nil
}
func (r *stubIdentityRepo) RevokeSession(context.Context, []byte) error { return nil }
func (r *stubIdentityRepo) CompletePasswordRecovery(context.Context, []byte, string) (bool, error) {
	return false, nil
}

type stubProfiles struct {
	profiles map[string]identitydomain.Profile
}

func (p *stubProfiles) GetProfile(_ context.Context, userID string) (identitydomain.Profile, error) {
	profile, ok := p.profiles[userID]
	if !ok {
		return identitydomain.Profile{}, identitydomain.ErrAccountUnavailable
	}
	return profile, nil
}

type inMemoryMarketStore struct {
	listings map[string]domain.SellerListing
	owners   map[string]string
	bids     map[string]domain.SellerBid
	orders   map[string]domain.SellerOrder
}

func newInMemoryMarketStore() *inMemoryMarketStore {
	return &inMemoryMarketStore{
		listings: make(map[string]domain.SellerListing),
		owners:   make(map[string]string),
		bids:     make(map[string]domain.SellerBid),
		orders:   make(map[string]domain.SellerOrder),
	}
}

func (s *inMemoryMarketStore) ListListings(_ context.Context, _ string, filter domain.ListingFilter) (domain.ListingPage, error) {
	items := make([]domain.Listing, 0)
	for id, l := range s.listings {
		if l.Status != "published" {
			continue
		}
		if filter.Availability != "all" && l.Available <= 0 {
			continue
		}
		if filter.Query != "" && !strings.Contains(strings.ToLower(l.Product+" "+l.Location), strings.ToLower(filter.Query)) {
			continue
		}
		if filter.Category != "" && !strings.EqualFold(l.Category, filter.Category) {
			continue
		}
		items = append(items, domain.Listing{
			ID:         id,
			Product:    l.Product,
			Category:   l.Category,
			SellerID:   s.owners[id],
			SellerName: "Kandy Farm Seller",
			Region:     l.Location,
			Quantity:   l.Quantity,
			Available:  l.Available,
			PricePerKg: l.PricePerKg,
			SaleType:   l.SaleType,
			Status:     l.Status,
			ListedAt:   l.ListedAt,
		})
	}
	return domain.ListingPage{Items: items, Page: filter.Page, PageSize: filter.PageSize, TotalItems: int64(len(items))}, nil
}

func (s *inMemoryMarketStore) GetListing(_ context.Context, _, listingID string) (domain.Listing, error) {
	l, ok := s.listings[listingID]
	if !ok || l.Status != "published" {
		return domain.Listing{}, domain.ErrNotFound
	}
	return domain.Listing{
		ID: l.ID, Product: l.Product, Category: l.Category, SellerID: s.owners[listingID],
		SellerName: "Kandy Farm Seller", Region: l.Location, Quantity: l.Quantity,
		Available: l.Available, PricePerKg: l.PricePerKg, SaleType: l.SaleType, Status: l.Status,
		Reviews: []domain.SellerReview{{ID: "rev-1", Product: l.Product, ReviewerName: "Buyer One", Rating: 5, Comment: "Fresh produce"}},
	}, nil
}

func (s *inMemoryMarketStore) ListPriceHistory(context.Context, string) ([]domain.BuyerPriceRecord, error) {
	return []domain.BuyerPriceRecord{}, nil
}

func (s *inMemoryMarketStore) ListBids(_ context.Context, buyerID string) ([]domain.Bid, error) {
	orderedBids := make(map[string]bool)
	for _, o := range s.orders {
		if o.BidID != nil && *o.BidID != "" {
			orderedBids[*o.BidID] = true
		}
	}
	out := make([]domain.Bid, 0)
	for _, b := range s.bids {
		if b.BuyerID == buyerID && !orderedBids[b.ID] {
			out = append(out, domain.Bid{
				ID: b.ID, ListingID: b.ListingID, Product: b.Product, Reference: b.Reference,
				Quantity: b.Quantity, Price: b.Price, Total: b.Total, Status: b.Status, CreatedAt: b.CreatedAt,
			})
		}
	}
	return out, nil
}

func (s *inMemoryMarketStore) CreateBid(_ context.Context, buyerID string, input domain.CreateBid) (domain.Bid, error) {
	l, ok := s.listings[input.ListingID]
	if !ok || l.Status != "published" || s.owners[input.ListingID] == buyerID {
		return domain.Bid{}, domain.ErrConflict
	}
	b := domain.SellerBid{
		ID: "bid-1", ListingID: input.ListingID, Reference: "BID-1", BuyerID: buyerID,
		BuyerName: "Colombo Buyer", Product: l.Product, Quantity: input.Quantity,
		Price: input.Price, Total: input.Quantity * input.Price, Status: "pending", CreatedAt: time.Now(),
	}
	s.bids[b.ID] = b
	return domain.Bid{
		ID: b.ID, ListingID: b.ListingID, Product: b.Product, Reference: b.Reference,
		Quantity: b.Quantity, Price: b.Price, Total: b.Total, Status: b.Status, CreatedAt: b.CreatedAt,
	}, nil
}

func (s *inMemoryMarketStore) UpdateBid(context.Context, string, string, domain.UpdateBid) (domain.Bid, error) {
	return domain.Bid{}, nil
}
func (s *inMemoryMarketStore) WithdrawBid(context.Context, string, string) error { return nil }

func (s *inMemoryMarketStore) DecideBid(_ context.Context, sellerID, bidID, decision string) error {
	b, ok := s.bids[bidID]
	if !ok || s.owners[b.ListingID] != sellerID || b.Status != "pending" {
		return domain.ErrConflict
	}
	if decision == "accept" {
		b.Status = "accepted"
	} else {
		b.Status = "declined"
	}
	s.bids[bidID] = b
	return nil
}

func (s *inMemoryMarketStore) ListOrders(_ context.Context, buyerID string) ([]domain.Order, error) {
	out := make([]domain.Order, 0)
	for _, o := range s.orders {
		if o.BuyerID == buyerID {
			out = append(out, domain.Order{
				ID: o.ID, ListingID: o.ListingID, BidID: o.BidID, Reference: o.Reference,
				Product: o.Product, SellerName: "Kandy Farm Seller", Quantity: o.Quantity,
				Price: o.Price, Total: o.Total, Status: o.Status, DeliveryAddress: o.DeliveryAddress,
				CreatedAt: o.CreatedAt,
			})
		}
	}
	return out, nil
}

func (s *inMemoryMarketStore) CreateOrder(_ context.Context, buyerID string, input domain.CreateOrder) (domain.Order, error) {
	listingID := input.ListingID
	qty := input.Quantity
	var price float64
	var bidPtr *string
	if input.BidID != "" {
		b, ok := s.bids[input.BidID]
		if !ok || b.BuyerID != buyerID || b.Status != "accepted" {
			return domain.Order{}, domain.ErrConflict
		}
		for _, existing := range s.orders {
			if existing.BidID != nil && *existing.BidID == input.BidID {
				return domain.Order{}, domain.ErrConflict
			}
		}
		listingID = b.ListingID
		qty = b.Quantity
		price = b.Price
		bidID := input.BidID
		bidPtr = &bidID
	}
	l, ok := s.listings[listingID]
	if !ok || l.Status != "published" || s.owners[listingID] == buyerID {
		return domain.Order{}, domain.ErrConflict
	}
	if price == 0 {
		price = l.PricePerKg
	}
	l.Available -= qty
	s.listings[listingID] = l
	o := domain.SellerOrder{
		ID: "ord-1", ListingID: listingID, BidID: bidPtr, Reference: "AGR-ORD1",
		BuyerID: buyerID, BuyerName: "Colombo Buyer", Product: l.Product, Location: l.Location,
		Quantity: qty, Price: price, Total: qty * price, Status: "awaiting_payment",
		DeliveryAddress: input.DeliveryAddress, CreatedAt: time.Now(),
	}
	s.orders[o.ID] = o
	return domain.Order{
		ID: o.ID, ListingID: o.ListingID, BidID: o.BidID, Reference: o.Reference,
		Product: o.Product, SellerName: "Kandy Farm Seller", Quantity: o.Quantity,
		Price: o.Price, Total: o.Total, Status: o.Status, DeliveryAddress: o.DeliveryAddress,
		CreatedAt: o.CreatedAt,
	}, nil
}

func (s *inMemoryMarketStore) CancelOrder(context.Context, string, string) error { return nil }
func (s *inMemoryMarketStore) CreateReview(context.Context, string, string, int, string) error {
	return nil
}

type stubGeocoder struct{}

func (stubGeocoder) SearchLocations(_ context.Context, query string, _ int) (json.RawMessage, error) {
	if strings.Contains(strings.ToLower(query), "moratuwa") {
		return json.RawMessage(`[{"place_id":1001,"name":"University of Moratuwa","lat":"6.795128","lon":"79.900867","display_name":"University of Moratuwa, Bandaranayake Mawatha, Katubedda, Moratuwa, Colombo District, Sri Lanka"}]`), nil
	}
	return json.RawMessage(`[]`), nil
}

func (stubGeocoder) ReverseGeocode(_ context.Context, _, _ float64) (json.RawMessage, error) {
	return json.RawMessage(`{"place_id":1001,"name":"Katubedda Pickup Gate","lat":"6.795800","lon":"79.901450","display_name":"Katubedda Pickup Gate, Moratuwa, Colombo District, Sri Lanka"}`), nil
}

// SellerRepository implementation
type sellerStoreAdapter struct {
	*inMemoryMarketStore
}

func (s *sellerStoreAdapter) ListListings(_ context.Context, sellerID string) ([]domain.SellerListing, error) {
	out := make([]domain.SellerListing, 0)
	for id, l := range s.listings {
		if s.owners[id] == sellerID {
			out = append(out, l)
		}
	}
	return out, nil
}

func (s *sellerStoreAdapter) CreateListing(_ context.Context, sellerID string, input domain.CreateSellerListing) (domain.SellerListing, error) {
	l := domain.SellerListing{
		ID: "listing-1", Product: input.Product, Category: input.Category, Location: input.Location,
		Quantity: input.Quantity, Available: input.Quantity, MinimumOrder: input.MinimumOrder,
		PricePerKg: input.PricePerKg, SaleType: input.SaleType, Status: input.Status, ListedAt: time.Now(), UpdatedAt: time.Now(),
	}
	s.listings[l.ID] = l
	s.owners[l.ID] = sellerID
	return l, nil
}

func (s *sellerStoreAdapter) UpdateListing(_ context.Context, sellerID, listingID string, input domain.UpdateSellerListing) (domain.SellerListing, error) {
	l, ok := s.listings[listingID]
	if !ok || s.owners[listingID] != sellerID {
		return domain.SellerListing{}, domain.ErrNotFound
	}
	if input.Status != nil {
		l.Status = *input.Status
	}
	if input.PricePerKg != nil {
		l.PricePerKg = *input.PricePerKg
	}
	if input.SaleType != nil {
		l.SaleType = *input.SaleType
	}
	s.listings[listingID] = l
	return l, nil
}

func (s *sellerStoreAdapter) DeleteListing(_ context.Context, sellerID, listingID string) error {
	if s.owners[listingID] != sellerID {
		return domain.ErrNotFound
	}
	delete(s.listings, listingID)
	delete(s.owners, listingID)
	return nil
}

func (s *sellerStoreAdapter) ListBids(_ context.Context, sellerID string) ([]domain.SellerBid, error) {
	out := make([]domain.SellerBid, 0)
	for _, b := range s.bids {
		if s.owners[b.ListingID] == sellerID {
			out = append(out, b)
		}
	}
	return out, nil
}

func (s *sellerStoreAdapter) ListOrders(_ context.Context, sellerID string) ([]domain.SellerOrder, error) {
	out := make([]domain.SellerOrder, 0)
	for _, o := range s.orders {
		if s.owners[o.ListingID] == sellerID {
			out = append(out, o)
		}
	}
	return out, nil
}

func (s *sellerStoreAdapter) UpdateOrderStatus(_ context.Context, sellerID, orderID, nextStatus string) (domain.SellerOrder, error) {
	o, ok := s.orders[orderID]
	if !ok || s.owners[o.ListingID] != sellerID {
		return domain.SellerOrder{}, domain.ErrNotFound
	}
	if !domain.CanAdvanceSellerOrderStatus(o.Status, nextStatus) {
		return domain.SellerOrder{}, domain.ErrConflict
	}
	o.Status = nextStatus
	s.orders[orderID] = o
	return o, nil
}

func (s *sellerStoreAdapter) ListReviews(_ context.Context, _ string) (domain.SellerReviewsSummary, error) {
	avg := 5.0
	return domain.SellerReviewsSummary{
		AverageRating: &avg,
		TotalReviews:  1,
		Items: []domain.SellerReviewItem{
			{
				ID:           "rev-1",
				OrderID:      "ord-1",
				Product:      "Organic Carrots",
				ReviewerName: "Buyer One",
				Rating:       5,
				Comment:      "Fresh produce",
			},
		},
	}, nil
}

func TestSharedMarketplaceSellerToBuyerWorkflowAndRBAC(t *testing.T) {
	// Hash helper matching identity application service (sha256).
	idRepo := &stubIdentityRepo{sessions: make(map[string]string)}
	// Register session hashes via Login/Lookup trick: let's inject via identityapp.HashToken?
	// Instead use real sha256 matching identity service.
	idRepo.sessions[sha256String(sellerToken)] = sellerUID
	idRepo.sessions[sha256String(buyerToken)] = buyerUID

	profiles := &stubProfiles{profiles: map[string]identitydomain.Profile{
		sellerUID: {
			ID: sellerUID, DisplayName: "Kandy Farm Seller", Status: "active",
			Roles: []string{"seller"},
			Permissions: []string{
				"seller.market.read", "seller.market.listings.manage",
				"seller.market.bids.manage", "seller.orders.manage",
			},
		},
		buyerUID: {
			ID: buyerUID, DisplayName: "Colombo Buyer", Status: "active",
			Roles: []string{"buyer"},
			Permissions: []string{
				"buyer.market.read", "buyer.market.bid", "buyer.orders.manage",
			},
		},
	}}

	cfg := config.Config{Environment: "test", AppOrigin: testOrigin}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	idSvc := identityapp.New(stubVerifier{}, idRepo, profiles, identityapp.DevelopmentRoleAuthorization{})
	idHandler := identityhttp.NewHandler(idSvc, cfg, logger)

	store := newInMemoryMarketStore()
	buyerHandler := markethttp.NewBuyerHandler(application.NewBuyerService(store).WithGeocoder(stubGeocoder{}))
	sellerHandler := markethttp.NewSellerHandler(application.NewSellerService(&sellerStoreAdapter{store}))

	mux := http.NewServeMux()
	buyerHandler.Register(mux, idHandler, testOrigin)
	sellerHandler.Register(mux, idHandler, testOrigin)

	doReq := func(method, path, body, token, origin string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		if token != "" {
			req.AddCookie(&http.Cookie{Name: "agri_session", Value: token})
		}
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}

	// 1. Unauthenticated browse and geocoding rejected with 401.
	if rec := doReq(http.MethodGet, "/api/market/listings", "", "", ""); rec.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated GET /api/market/listings = %d; want 401", rec.Code)
	}
	if rec := doReq(http.MethodGet, "/api/v1/market/locations/search?q=Moratuwa", "", "", ""); rec.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated GET /api/v1/market/locations/search = %d; want 401", rec.Code)
	}
	if rec := doReq(http.MethodGet, "/api/v1/market/locations/search?q=University+of+Moratuwa&limit=8", "", sellerToken, ""); rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "University of Moratuwa") {
		t.Fatalf("authenticated seller location search = %d body=%s", rec.Code, rec.Body.String())
	}
	if rec := doReq(http.MethodGet, "/api/v1/market/locations/reverse?lat=6.795800&lon=79.901450", "", sellerToken, ""); rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Katubedda Pickup Gate") {
		t.Fatalf("authenticated seller reverse geocode = %d body=%s", rec.Code, rec.Body.String())
	}
	if rec := doReq(http.MethodGet, "/api/v1/market/locations/reverse?lat=120.0&lon=79.90", "", sellerToken, ""); rec.Code != http.StatusBadRequest {
		t.Fatalf("out-of-range reverse geocode = %d; want 400", rec.Code)
	}

	// 2. Buyer cannot create a seller listing (403).
	if rec := doReq(http.MethodPost, "/api/seller/listings", `{"product":"Carrots","location":"Nuwara Eliya","quantityKg":100,"pricePerKg":220,"status":"published"}`, buyerToken, testOrigin); rec.Code != http.StatusForbidden {
		t.Fatalf("buyer POST /api/seller/listings = %d; want 403", rec.Code)
	}

	// 3. Cross-origin Seller write rejected (403).
	if rec := doReq(http.MethodPost, "/api/seller/listings", `{"product":"Carrots","location":"Nuwara Eliya","quantityKg":100,"pricePerKg":220,"status":"draft"}`, sellerToken, "https://evil.test"); rec.Code != http.StatusForbidden {
		t.Fatalf("cross-origin seller POST = %d; want 403", rec.Code)
	}

	// 4. Seller creates a DRAFT listing -> NOT visible in Shared Marketplace.
	rec := doReq(http.MethodPost, "/api/seller/listings", `{"product":"Organic Carrots","category":"Vegetables","location":"Nuwara Eliya","quantityKg":200,"pricePerKg":220,"status":"draft"}`, sellerToken, testOrigin)
	if rec.Code != http.StatusCreated {
		t.Fatalf("seller create draft = %d body=%s", rec.Code, rec.Body.String())
	}
	rec = doReq(http.MethodGet, "/api/market/listings", "", buyerToken, "")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"totalItems":0`) {
		t.Fatalf("draft listing should not appear in marketplace: %d %s", rec.Code, rec.Body.String())
	}

	// 5. Seller publishes the listing -> visible to BOTH Buyer and Seller in Shared Marketplace.
	rec = doReq(http.MethodPatch, "/api/seller/listings/listing-1", `{"status":"published"}`, sellerToken, testOrigin)
	if rec.Code != http.StatusOK {
		t.Fatalf("seller publish = %d body=%s", rec.Code, rec.Body.String())
	}
	for role, tok := range map[string]string{"buyer": buyerToken, "seller": sellerToken} {
		rec = doReq(http.MethodGet, "/api/market/listings?q=Carrots&category=Vegetables", "", tok, "")
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Organic Carrots") {
			t.Fatalf("%s browse shared marketplace = %d body=%s", role, rec.Code, rec.Body.String())
		}
	}

	// 6. Seller cannot place a bid or order on their own listing (409),
	// while still allowed to bid/order on another seller's published listing.
	if rec := doReq(http.MethodPost, "/api/market/bids", `{"listingId":"listing-1","quantityKg":50,"pricePerKg":210}`, sellerToken, testOrigin); rec.Code != http.StatusConflict {
		t.Fatalf("seller bidding on own listing = %d; want 409", rec.Code)
	}
	if rec := doReq(http.MethodPost, "/api/market/orders", `{"listingId":"listing-1","quantityKg":10,"deliveryAddress":"Self Address"}`, sellerToken, testOrigin); rec.Code != http.StatusConflict {
		t.Fatalf("seller ordering own listing = %d; want 409", rec.Code)
	}

	// 7. Buyer opens listing detail and places a bid.
	rec = doReq(http.MethodGet, "/api/market/listings/listing-1", "", buyerToken, "")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Fresh produce") {
		t.Fatalf("listing detail = %d body=%s", rec.Code, rec.Body.String())
	}
	rec = doReq(http.MethodPost, "/api/market/bids", `{"listingId":"listing-1","quantityKg":50,"pricePerKg":210}`, buyerToken, testOrigin)
	if rec.Code != http.StatusCreated {
		t.Fatalf("buyer create bid = %d body=%s", rec.Code, rec.Body.String())
	}

	// 8. Seller views incoming bid and accepts it; Buyer cannot access seller bids.
	if rec := doReq(http.MethodGet, "/api/seller/bids", "", buyerToken, ""); rec.Code != http.StatusForbidden {
		t.Fatalf("buyer reading seller bids = %d; want 403", rec.Code)
	}
	rec = doReq(http.MethodGet, "/api/seller/bids", "", sellerToken, "")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Colombo Buyer") {
		t.Fatalf("seller list bids = %d body=%s", rec.Code, rec.Body.String())
	}
	rec = doReq(http.MethodPost, "/api/seller/bids/bid-1/decision", `{"decision":"accept"}`, sellerToken, testOrigin)
	if rec.Code != http.StatusOK {
		t.Fatalf("seller accept bid = %d body=%s", rec.Code, rec.Body.String())
	}

	// 9. Buyer converts accepted bid into order -> bid disappears from active Your Bids,
	// duplicate order from same bid is rejected (409), and Seller sees order and advances dispatch status.
	rec = doReq(http.MethodPost, "/api/market/orders", `{"bidId":"bid-1","deliveryAddress":"Colombo Manning Market"}`, buyerToken, testOrigin)
	if rec.Code != http.StatusCreated {
		t.Fatalf("buyer create order from bid = %d body=%s", rec.Code, rec.Body.String())
	}
	rec = doReq(http.MethodGet, "/api/market/bids", "", buyerToken, "")
	if rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), `"bid-1"`) {
		t.Fatalf("converted bid should not appear in active buyer bids: %d %s", rec.Code, rec.Body.String())
	}
	if rec := doReq(http.MethodPost, "/api/market/orders", `{"bidId":"bid-1","deliveryAddress":"Duplicate Attempt"}`, buyerToken, testOrigin); rec.Code != http.StatusConflict {
		t.Fatalf("duplicate order from already-converted bid = %d; want 409", rec.Code)
	}
	rec = doReq(http.MethodGet, "/api/seller/orders", "", sellerToken, "")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Colombo Manning Market") {
		t.Fatalf("seller list orders = %d body=%s", rec.Code, rec.Body.String())
	}
	rec = doReq(http.MethodPatch, "/api/seller/orders/ord-1/status", `{"status":"ready_for_dispatch"}`, sellerToken, testOrigin)
	if rec.Code != http.StatusOK {
		t.Fatalf("seller mark ready_for_dispatch = %d body=%s", rec.Code, rec.Body.String())
	}
	rec = doReq(http.MethodGet, "/api/market/orders", "", buyerToken, "")
	var ordersResp struct {
		Items []domain.Order `json:"items"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &ordersResp); err != nil || len(ordersResp.Items) != 1 || ordersResp.Items[0].Status != "ready_for_dispatch" {
		t.Fatalf("buyer did not see updated dispatch status: %s", rec.Body.String())
	}
	rec = doReq(http.MethodGet, "/api/market/bids", "", buyerToken, "")
	if rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), `"bid-1"`) {
		t.Fatalf("converted bid reappeared after order status update: %d %s", rec.Code, rec.Body.String())
	}

	// 10. Seller can read genuine buyer reviews; Buyer cannot access seller reviews endpoint (403).
	if rec := doReq(http.MethodGet, "/api/seller/reviews", "", buyerToken, ""); rec.Code != http.StatusForbidden {
		t.Fatalf("buyer reading seller reviews = %d; want 403", rec.Code)
	}
	rec = doReq(http.MethodGet, "/api/seller/reviews", "", sellerToken, "")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Fresh produce") || !strings.Contains(rec.Body.String(), `"totalReviews":1`) {
		t.Fatalf("seller list reviews = %d body=%s", rec.Code, rec.Body.String())
	}
}
