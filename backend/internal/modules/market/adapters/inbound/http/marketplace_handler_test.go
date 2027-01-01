package http_test

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"sort"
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
	listings    map[string]domain.SellerListing
	owners      map[string]string
	bids        map[string]domain.SellerBid
	orders      map[string]domain.SellerOrder
	nextListing int
	nextOrder   int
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
		owner := s.owners[id]
		if l.Status != "published" {
			continue
		}
		if filter.ExcludeSellerID != "" && owner == filter.ExcludeSellerID {
			continue
		}
		if filter.Availability != "all" && l.Available <= 0 {
			continue
		}
		if filter.Availability == "low_stock" && l.Available > 100 {
			continue
		}
		if filter.Query != "" && !strings.Contains(strings.ToLower(l.Product+" "+l.Category+" "+l.Location), strings.ToLower(filter.Query)) {
			continue
		}
		if filter.Category != "" && !strings.EqualFold(l.Category, filter.Category) {
			continue
		}
		if filter.Location != "" && !strings.Contains(strings.ToLower(l.Location), strings.ToLower(filter.Location)) {
			continue
		}
		if filter.MinPrice != nil && l.PricePerKg < *filter.MinPrice {
			continue
		}
		if filter.MaxPrice != nil && l.PricePerKg > *filter.MaxPrice {
			continue
		}
		items = append(items, domain.Listing{
			ID:         id,
			Product:    l.Product,
			Category:   l.Category,
			SellerID:   owner,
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
	sort.Slice(items, func(i, j int) bool {
		switch filter.Sort {
		case "price_asc":
			if items[i].PricePerKg != items[j].PricePerKg {
				return items[i].PricePerKg < items[j].PricePerKg
			}
			return items[i].ID < items[j].ID
		case "price_desc":
			if items[i].PricePerKg != items[j].PricePerKg {
				return items[i].PricePerKg > items[j].PricePerKg
			}
			return items[i].ID > items[j].ID
		case "quantity_desc":
			if items[i].Available != items[j].Available {
				return items[i].Available > items[j].Available
			}
			return items[i].ID > items[j].ID
		default:
			if !items[i].ListedAt.Equal(items[j].ListedAt) {
				return items[i].ListedAt.After(items[j].ListedAt)
			}
			return items[i].ID > items[j].ID
		}
	})
	total := int64(len(items))
	start := (filter.Page - 1) * filter.PageSize
	if start >= len(items) {
		items = []domain.Listing{}
	} else {
		end := start + filter.PageSize
		if end > len(items) {
			end = len(items)
		}
		items = items[start:end]
	}
	return domain.ListingPage{Items: items, Page: filter.Page, PageSize: filter.PageSize, TotalItems: total}, nil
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
	s.nextOrder++
	orderID := fmt.Sprintf("ord-%d", s.nextOrder)
	o := domain.SellerOrder{
		ID: orderID, ListingID: listingID, BidID: bidPtr, Reference: fmt.Sprintf("AGR-ORD%d", s.nextOrder),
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
	s.nextListing++
	id := fmt.Sprintf("listing-%d", s.nextListing)
	l := domain.SellerListing{
		ID: id, Product: input.Product, Category: input.Category, Location: input.Location,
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
			isBid := o.BidID != nil && *o.BidID != ""
			o.NextAllowedStatus = domain.NextSellerOrderStatus(o.Status, isBid)
			out = append(out, o)
		}
	}
	return out, nil
}

func (s *sellerStoreAdapter) UpdateOrderStatus(_ context.Context, sellerID, orderID, nextStatus, note string) (domain.SellerOrder, error) {
	o, ok := s.orders[orderID]
	if !ok || s.owners[o.ListingID] != sellerID {
		return domain.SellerOrder{}, domain.ErrNotFound
	}
	isBid := o.BidID != nil && *o.BidID != ""
	deliveryStatus := ""
	if o.DeliveryStatus != nil {
		deliveryStatus = *o.DeliveryStatus
	}
	if !domain.CanTransitionSellerOrderStatus(o.Status, nextStatus, isBid, deliveryStatus) {
		return domain.SellerOrder{}, domain.ErrConflict
	}
	resolvedNote, err := domain.ResolveOrderStatusNote(o.Status, nextStatus, note)
	if err != nil {
		return domain.SellerOrder{}, err
	}
	o.Status = nextStatus
	o.StatusHistory = append(o.StatusHistory, domain.OrderStatusHistoryEvent{
		ID:         fmt.Sprintf("hist-%d", len(o.StatusHistory)+1),
		Status:     nextStatus,
		Note:       resolvedNote,
		ActorID:    sellerID,
		ActorName:  "Kandy Farm Seller",
		RecordedAt: time.Now().UTC(),
	})
	if domain.IsDriverOwnedDeliveryStatus(deliveryStatus) {
		o.NextAllowedStatus = ""
	} else {
		o.NextAllowedStatus = domain.NextSellerOrderStatus(o.Status, isBid)
	}
	o.CanUndoReadyForPickup = domain.CanUndoSellerReadyForPickup(o.Status, deliveryStatus)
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

	// 5. Seller publishes the listing -> visible to Buyer by default.
	// Excluded from default GET /api/market/listings for the owning Seller,
	// visible with includeOwn=true for Seller Workspace preview, and always visible in GET /api/seller/listings.
	rec = doReq(http.MethodPatch, "/api/seller/listings/listing-1", `{"status":"published"}`, sellerToken, testOrigin)
	if rec.Code != http.StatusOK {
		t.Fatalf("seller publish = %d body=%s", rec.Code, rec.Body.String())
	}
	rec = doReq(http.MethodGet, "/api/market/listings?q=Carrots&category=Vegetables", "", buyerToken, "")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Organic Carrots") {
		t.Fatalf("buyer browse shared marketplace = %d body=%s", rec.Code, rec.Body.String())
	}
	rec = doReq(http.MethodGet, "/api/market/listings?q=Carrots&category=Vegetables", "", sellerToken, "")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"totalItems":0`) {
		t.Fatalf("seller default browse should exclude own listing: %d body=%s", rec.Code, rec.Body.String())
	}
	rec = doReq(http.MethodGet, "/api/market/listings?q=Carrots&category=Vegetables&includeOwn=true", "", sellerToken, "")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Organic Carrots") {
		t.Fatalf("seller includeOwn=true browse should show own listing: %d body=%s", rec.Code, rec.Body.String())
	}
	rec = doReq(http.MethodGet, "/api/seller/listings", "", sellerToken, "")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Organic Carrots") {
		t.Fatalf("seller my listings should still show own listing: %d body=%s", rec.Code, rec.Body.String())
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
	// Buyer cannot update seller order status (403).
	if rec := doReq(http.MethodPatch, "/api/seller/orders/ord-1/status", `{"status":"confirmed"}`, buyerToken, testOrigin); rec.Code != http.StatusForbidden {
		t.Fatalf("buyer PATCH /api/seller/orders/ord-1/status = %d; want 403", rec.Code)
	}
	// Driver/review/unsupported statuses rejected for Seller (400).
	for _, forbidden := range []string{"dispatched", "in_transit", "delivered", "completed", "reviewed", "archived"} {
		if rec := doReq(http.MethodPatch, "/api/seller/orders/ord-1/status", fmt.Sprintf(`{"status":"%s"}`, forbidden), sellerToken, testOrigin); rec.Code != http.StatusBadRequest {
			t.Fatalf("seller setting %s = %d; want 400", forbidden, rec.Code)
		}
	}
	// Bid order cannot skip Order Confirmed -> Ready for Pickup (409).
	if rec := doReq(http.MethodPatch, "/api/seller/orders/ord-1/status", `{"status":"ready_for_dispatch"}`, sellerToken, testOrigin); rec.Code != http.StatusConflict {
		t.Fatalf("seller skipping awaiting_payment -> ready_for_dispatch = %d; want 409", rec.Code)
	}

	// Bid order sequential Seller steps: confirmed -> processing -> ready_for_dispatch.
	rec = doReq(http.MethodPatch, "/api/seller/orders/ord-1/status", `{"status":"confirmed","note":"Order accepted by seller"}`, sellerToken, testOrigin)
	if rec.Code != http.StatusOK {
		t.Fatalf("seller mark confirmed = %d body=%s", rec.Code, rec.Body.String())
	}
	var updatedOrder domain.SellerOrder
	if err := json.Unmarshal(rec.Body.Bytes(), &updatedOrder); err != nil {
		t.Fatalf("decode updated seller order: %v", err)
	}
	if updatedOrder.NextAllowedStatus != "processing" || len(updatedOrder.StatusHistory) != 1 ||
		updatedOrder.StatusHistory[0].ActorID != sellerUID ||
		updatedOrder.StatusHistory[0].Note != "Order accepted by seller" ||
		updatedOrder.StatusHistory[0].RecordedAt.IsZero() {
		t.Fatalf("unexpected updated order history/nextAllowedStatus: %+v", updatedOrder)
	}
	rec = doReq(http.MethodGet, "/api/market/orders", "", buyerToken, "")
	var ordersResp struct {
		Items []domain.Order `json:"items"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &ordersResp); err != nil || len(ordersResp.Items) != 1 || ordersResp.Items[0].Status != "confirmed" {
		t.Fatalf("buyer did not see updated order status: %s", rec.Body.String())
	}

	rec = doReq(http.MethodPatch, "/api/seller/orders/ord-1/status", `{"status":"processing"}`, sellerToken, testOrigin)
	if rec.Code != http.StatusOK {
		t.Fatalf("seller mark processing = %d body=%s", rec.Code, rec.Body.String())
	}
	var processingOrder domain.SellerOrder
	if err := json.Unmarshal(rec.Body.Bytes(), &processingOrder); err != nil || processingOrder.NextAllowedStatus != "ready_for_dispatch" {
		t.Fatalf("after processing got nextAllowedStatus=%q err=%v", processingOrder.NextAllowedStatus, err)
	}

	rec = doReq(http.MethodPatch, "/api/seller/orders/ord-1/status", `{"status":"ready_for_dispatch"}`, sellerToken, testOrigin)
	if rec.Code != http.StatusOK {
		t.Fatalf("seller mark ready_for_dispatch = %d body=%s", rec.Code, rec.Body.String())
	}
	var readyOrder domain.SellerOrder
	if err := json.Unmarshal(rec.Body.Bytes(), &readyOrder); err != nil || readyOrder.NextAllowedStatus != "" || !readyOrder.CanUndoReadyForPickup || len(readyOrder.StatusHistory) != 3 {
		t.Fatalf("unexpected ready_for_dispatch order snapshot: err=%v order=%+v", err, readyOrder)
	}
	// Undo Ready for Pickup back to Processing succeeds while no driver has accepted.
	rec = doReq(http.MethodPatch, "/api/seller/orders/ord-1/status", `{"status":"processing","note":"Re-packing crates"}`, sellerToken, testOrigin)
	if rec.Code != http.StatusOK {
		t.Fatalf("seller undoing ready_for_dispatch -> processing = %d body=%s", rec.Code, rec.Body.String())
	}
	var undoneOrder domain.SellerOrder
	if err := json.Unmarshal(rec.Body.Bytes(), &undoneOrder); err != nil ||
		undoneOrder.Status != "processing" ||
		undoneOrder.NextAllowedStatus != "ready_for_dispatch" ||
		undoneOrder.CanUndoReadyForPickup ||
		len(undoneOrder.StatusHistory) != 4 ||
		undoneOrder.StatusHistory[3].Note != "Re-packing crates" {
		t.Fatalf("unexpected undone order snapshot: err=%v order=%+v", err, undoneOrder)
	}
	// Undoing Processing back to Confirmed is rejected (409).
	if rec := doReq(http.MethodPatch, "/api/seller/orders/ord-1/status", `{"status":"confirmed"}`, sellerToken, testOrigin); rec.Code != http.StatusConflict {
		t.Fatalf("seller undoing processing -> confirmed = %d; want 409", rec.Code)
	}
	// Re-advancing Processing -> Ready for Pickup succeeds.
	rec = doReq(http.MethodPatch, "/api/seller/orders/ord-1/status", `{"status":"ready_for_dispatch"}`, sellerToken, testOrigin)
	if rec.Code != http.StatusOK {
		t.Fatalf("seller re-marking ready_for_dispatch = %d body=%s", rec.Code, rec.Body.String())
	}
	// Once a driver accepts the delivery, undoing Ready for Pickup is rejected (409).
	assigned := "assigned"
	ordWithDriver := store.orders["ord-1"]
	ordWithDriver.DeliveryStatus = &assigned
	store.orders["ord-1"] = ordWithDriver
	if rec := doReq(http.MethodPatch, "/api/seller/orders/ord-1/status", `{"status":"processing"}`, sellerToken, testOrigin); rec.Code != http.StatusConflict {
		t.Fatalf("seller reverting ready_for_dispatch after driver assigned = %d; want 409", rec.Code)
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

func TestBuyerMarketplaceExcludesAuthenticatedSellersOwnListings(t *testing.T) {
	const (
		dualUID        = "33333333-3333-3333-3333-333333333333"
		otherSellerUID = "44444444-4444-4444-4444-444444444444"
	)
	dualToken := makeTestToken(77)
	otherSellerToken := makeTestToken(88)
	buyerOnlyToken := makeTestToken(99)

	idRepo := &stubIdentityRepo{sessions: map[string]string{
		sha256String(dualToken):        dualUID,
		sha256String(otherSellerToken): otherSellerUID,
		sha256String(buyerOnlyToken):   buyerUID,
	}}
	profiles := &stubProfiles{profiles: map[string]identitydomain.Profile{
		dualUID: {
			ID: dualUID, DisplayName: "Dual Role Farm", Status: "active",
			Roles: []string{"buyer", "seller"},
			Permissions: []string{
				"buyer.market.read", "buyer.market.bid", "buyer.orders.manage",
				"seller.market.read", "seller.market.listings.manage",
				"seller.market.bids.manage", "seller.orders.manage",
			},
		},
		otherSellerUID: {
			ID: otherSellerUID, DisplayName: "Other Growers", Status: "active",
			Roles: []string{"seller"},
			Permissions: []string{
				"seller.market.read", "seller.market.listings.manage",
				"seller.market.bids.manage", "seller.orders.manage",
			},
		},
		buyerUID: {
			ID: buyerUID, DisplayName: "Buyer Only", Status: "active",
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

	doReq := func(method, path, body, token string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Origin", testOrigin)
		if token != "" {
			req.AddCookie(&http.Cookie{Name: "agri_session", Value: token})
		}
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}

	// Publish two listings by dualUID and two by otherSellerUID.
	for _, tc := range []struct {
		token string
		body  string
	}{
		{dualToken, `{"product":"Own Organic Carrots","category":"Vegetables","location":"Kandy","quantityKg":100,"pricePerKg":200,"status":"published"}`},
		{dualToken, `{"product":"Own Red Onions","category":"Vegetables","location":"Dambulla","quantityKg":80,"pricePerKg":300,"status":"published"}`},
		{otherSellerToken, `{"product":"Other Seller Carrots","category":"Vegetables","location":"Nuwara Eliya","quantityKg":150,"pricePerKg":250,"status":"published"}`},
		{otherSellerToken, `{"product":"Other Seller Cinnamon","category":"Spices","location":"Galle","quantityKg":50,"pricePerKg":1200,"status":"published"}`},
	} {
		if rec := doReq(http.MethodPost, "/api/seller/listings", tc.body, tc.token); rec.Code != http.StatusCreated {
			t.Fatalf("create listing failed: %d %s", rec.Code, rec.Body.String())
		}
	}

	decodePage := func(t *testing.T, rec *httptest.ResponseRecorder) domain.ListingPage {
		t.Helper()
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d body=%s", rec.Code, rec.Body.String())
		}
		var page domain.ListingPage
		if err := json.Unmarshal(rec.Body.Bytes(), &page); err != nil {
			t.Fatalf("invalid json: %v body=%s", err, rec.Body.String())
		}
		return page
	}

	// Default browse excludes dualUID's listings across default, search, category, location, sort, pagination.
	for _, path := range []string{
		"/api/market/listings",
		"/api/market/listings?q=Carrots",
		"/api/market/listings?category=Vegetables",
		"/api/market/listings?location=Nuwara+Eliya",
		"/api/market/listings?sort=price_asc",
		"/api/market/listings?sellerId=" + otherSellerUID + "&excludeSellerId=" + otherSellerUID,
	} {
		page := decodePage(t, doReq(http.MethodGet, path, "", dualToken))
		for _, item := range page.Items {
			if item.SellerID == dualUID {
				t.Fatalf("path %s leaked own listing %q owned by dualUID", path, item.Product)
			}
		}
		if page.TotalItems == 0 {
			t.Fatalf("path %s unexpectedly hid all listings", path)
		}
	}

	// Verify pagination totalItems counts ONLY other sellers' listings.
	paged := decodePage(t, doReq(http.MethodGet, "/api/market/listings?sort=price_asc&page=1&pageSize=1", "", dualToken))
	if paged.TotalItems != 2 || len(paged.Items) != 1 || paged.Items[0].Product != "Other Seller Carrots" {
		t.Fatalf("unexpected paginated result for dualUID: %+v", paged)
	}

	// Spoofing location of own listing returns 0 items.
	ownLoc := decodePage(t, doReq(http.MethodGet, "/api/market/listings?location=Kandy", "", dualToken))
	if ownLoc.TotalItems != 0 || len(ownLoc.Items) != 0 {
		t.Fatalf("own listing in Kandy should be excluded: %+v", ownLoc)
	}

	// Buyer-only user sees all 4 listings; includeOwn=true does not grant seller privilege.
	buyerPage := decodePage(t, doReq(http.MethodGet, "/api/market/listings?includeOwn=true", "", buyerOnlyToken))
	if buyerPage.TotalItems != 4 {
		t.Fatalf("buyer should see all 4 listings from other sellers, got %d", buyerPage.TotalItems)
	}

	// Dual-role user can still purchase another seller's listing, but not their own.
	if rec := doReq(http.MethodPost, "/api/market/orders", `{"listingId":"listing-3","quantityKg":10,"deliveryAddress":"Colombo"}`, dualToken); rec.Code != http.StatusCreated {
		t.Fatalf("dualUID buying other seller listing = %d body=%s; want 201", rec.Code, rec.Body.String())
	}
	if rec := doReq(http.MethodPost, "/api/market/orders", `{"listingId":"listing-1","quantityKg":10,"deliveryAddress":"Colombo"}`, dualToken); rec.Code != http.StatusConflict {
		t.Fatalf("dualUID buying own listing = %d; want 409", rec.Code)
	}

	// Dual-role user still sees and manages their own listings in Seller Workspace.
	sellerListRec := doReq(http.MethodGet, "/api/seller/listings", "", dualToken)
	if sellerListRec.Code != http.StatusOK ||
		!strings.Contains(sellerListRec.Body.String(), "Own Organic Carrots") ||
		!strings.Contains(sellerListRec.Body.String(), "Own Red Onions") {
		t.Fatalf("seller workspace my listings missing own items: %d %s", sellerListRec.Code, sellerListRec.Body.String())
	}
	if rec := doReq(http.MethodPatch, "/api/seller/listings/listing-1", `{"pricePerKg":215}`, dualToken); rec.Code != http.StatusOK {
		t.Fatalf("dualUID managing own listing failed: %d %s", rec.Code, rec.Body.String())
	}
}
