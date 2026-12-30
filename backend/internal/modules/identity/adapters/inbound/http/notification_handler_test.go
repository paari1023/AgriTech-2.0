package identityhttp

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/paari1023/AgriTech/backend/internal/modules/identity/application"
	"github.com/paari1023/AgriTech/backend/internal/modules/identity/domain"
)

type fakeNotificationRepo struct {
	page          domain.NotificationPage
	unreadCount   int
	markedID      string
	markedAll     bool
	lastUserID    string
	err           error
}

func (f *fakeNotificationRepo) ListNotifications(_ context.Context, userID string, _ domain.NotificationFilter) (domain.NotificationPage, error) {
	f.lastUserID = userID
	return f.page, f.err
}

func (f *fakeNotificationRepo) CountUnreadNotifications(_ context.Context, userID string) (int, error) {
	f.lastUserID = userID
	return f.unreadCount, f.err
}

func (f *fakeNotificationRepo) MarkNotificationRead(_ context.Context, userID, id string) error {
	f.lastUserID = userID
	f.markedID = id
	return f.err
}

func (f *fakeNotificationRepo) MarkAllNotificationsRead(_ context.Context, userID string) (int64, error) {
	f.lastUserID = userID
	f.markedAll = true
	return int64(f.unreadCount), f.err
}

func (f *fakeNotificationRepo) CreateNotification(_ context.Context, _ domain.CreateNotificationInput) error {
	return f.err
}

func withPrincipal(req *http.Request, userID string) *http.Request {
	ctx := context.WithValue(req.Context(), principalContextKey{}, Principal{
		UserID: userID,
		Roles:  []string{"buyer"},
		Status: "active",
	})
	return req.WithContext(ctx)
}

func TestDeriveNotificationCategoryAndTitle(t *testing.T) {
	cases := []struct {
		rawType  string
		category string
		title    string
	}{
		{"order_confirmed", domain.NotificationCategoryOrders, "Order Confirmed"},
		{"new_bid_received", domain.NotificationCategoryBidding, "New Bid Received"},
		{"listing_updated", domain.NotificationCategoryMarketplace, "Listing Updated"},
		{"delivery_dispatched", domain.NotificationCategoryLogistics, "Delivery Dispatched"},
		{"buyer_review_added", domain.NotificationCategoryReviews, "Buyer Review Added"},
		{"dispute_resolved", domain.NotificationCategoryDisputes, "Dispute Resolved"},
		{"profile_updated", domain.NotificationCategoryAccount, "Profile Updated"},
		{"", domain.NotificationCategoryGeneral, "Notification"},
	}

	for _, tc := range cases {
		if got := domain.DeriveNotificationCategory(tc.rawType); got != tc.category {
			t.Errorf("DeriveNotificationCategory(%q) = %q, want %q", tc.rawType, got, tc.category)
		}
		if got := domain.DeriveNotificationTitle(tc.rawType); got != tc.title {
			t.Errorf("DeriveNotificationTitle(%q) = %q, want %q", tc.rawType, got, tc.title)
		}
	}
}

func TestNotificationHandlers(t *testing.T) {
	repo := &fakeNotificationRepo{
		page: domain.NotificationPage{
			Items: []domain.Notification{
				{
					ID:       "n-1",
					Type:     "order_confirmed",
					Category: domain.NotificationCategoryOrders,
					Title:    "Order Confirmed",
					Message:  "Your order ORD-101 was confirmed.",
				},
			},
			Total:       1,
			UnreadCount: 2,
		},
		unreadCount: 2,
	}
	h := &Handler{notifications: application.NewNotificationService(repo)}

	// List
	req := withPrincipal(httptest.NewRequest(http.MethodGet, "/api/v1/notifications?status=unread&limit=10", nil), "user-1")
	rec := httptest.NewRecorder()
	h.listNotifications(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("list status = %d, want 200", rec.Code)
	}
	var page domain.NotificationPage
	if err := json.Unmarshal(rec.Body.Bytes(), &page); err != nil {
		t.Fatalf("decode list body: %v", err)
	}
	if page.UnreadCount != 2 || len(page.Items) != 1 {
		t.Fatalf("unexpected page: %+v", page)
	}

	// Unread count
	rec = httptest.NewRecorder()
	h.unreadNotificationCount(rec, withPrincipal(httptest.NewRequest(http.MethodGet, "/api/v1/notifications/unread-count", nil), "user-1"))
	if rec.Code != http.StatusOK {
		t.Fatalf("unread status = %d, want 200", rec.Code)
	}

	// Mark single read
	req = withPrincipal(httptest.NewRequest(http.MethodPost, "/api/v1/notifications/n-1/read", nil), "user-1")
	req.SetPathValue("id", "n-1")
	rec = httptest.NewRecorder()
	h.markNotificationRead(rec, req)
	if rec.Code != http.StatusOK || repo.markedID != "n-1" {
		t.Fatalf("mark read failed: code=%d markedID=%q", rec.Code, repo.markedID)
	}

	// Mark all read
	rec = httptest.NewRecorder()
	h.markAllNotificationsRead(rec, withPrincipal(httptest.NewRequest(http.MethodPost, "/api/v1/notifications/read-all", nil), "user-1"))
	if rec.Code != http.StatusOK || !repo.markedAll {
		t.Fatalf("mark all read failed: code=%d markedAll=%v", rec.Code, repo.markedAll)
	}
}

func TestNotificationRoutesTakePrecedenceOverFallback(t *testing.T) {
	repo := &fakeNotificationRepo{
		page: domain.NotificationPage{
			Items:       []domain.Notification{},
			UnreadCount: 0,
		},
	}
	h := &Handler{notifications: application.NewNotificationService(repo)}
	mux := http.NewServeMux()
	h.registerNotificationRoutes(mux)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "This module API has not yet been implemented in the Go backend.", http.StatusServiceUnavailable)
	})

	// Every notification route should match the registered handler (returning 401
	// unauthenticated from Authenticate, NOT 503 from the /api/ catch-all fallback).
	cases := []struct {
		method string
		path   string
	}{
		{http.MethodGet, "/api/v1/notifications"},
		{http.MethodGet, "/api/v1/notifications?status=unread&limit=8&offset=0"},
		{http.MethodGet, "/api/v1/notifications/unread-count"},
		{http.MethodPost, "/api/v1/notifications/read-all"},
		{http.MethodPost, "/api/v1/notifications/n-1/read"},
	}

	for _, tc := range cases {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code == http.StatusServiceUnavailable {
			t.Errorf("%s %s fell through to 503 fallback handler", tc.method, tc.path)
		}
	}
}

func TestNotificationHandlersAllowAllRolesAndIsolateByPrincipal(t *testing.T) {
	roles := []string{
		"buyer",
		"seller",
		"driver",
		"vehicle_owner",
		"warehouse_operator",
		"farmer",
		"landowner",
		"super_admin",
		"department_admin",
		"auditor",
	}

	repo := &fakeNotificationRepo{
		page: domain.NotificationPage{
			Items:       []domain.Notification{},
			UnreadCount: 1,
		},
		unreadCount: 1,
	}
	h := &Handler{notifications: application.NewNotificationService(repo)}

	for i, role := range roles {
		expectedUserID := "user-" + role + "-" + string(rune('a'+i))
		withRole := func(req *http.Request) *http.Request {
			ctx := context.WithValue(req.Context(), principalContextKey{}, Principal{
				UserID: expectedUserID,
				Roles:  []string{role},
				Status: "active",
			})
			return req.WithContext(ctx)
		}

		// List notifications (even if caller passes a spoofed userId query param)
		rec := httptest.NewRecorder()
		h.listNotifications(rec, withRole(httptest.NewRequest(http.MethodGet, "/api/v1/notifications?userId=other-user", nil)))
		if rec.Code != http.StatusOK || repo.lastUserID != expectedUserID {
			t.Fatalf("role %s list: code=%d lastUserID=%q want=%q", role, rec.Code, repo.lastUserID, expectedUserID)
		}

		// Unread count
		rec = httptest.NewRecorder()
		h.unreadNotificationCount(rec, withRole(httptest.NewRequest(http.MethodGet, "/api/v1/notifications/unread-count", nil)))
		if rec.Code != http.StatusOK || repo.lastUserID != expectedUserID {
			t.Fatalf("role %s unread: code=%d lastUserID=%q want=%q", role, rec.Code, repo.lastUserID, expectedUserID)
		}

		// Mark read
		req := withRole(httptest.NewRequest(http.MethodPost, "/api/v1/notifications/n-1/read", nil))
		req.SetPathValue("id", "n-1")
		rec = httptest.NewRecorder()
		h.markNotificationRead(rec, req)
		if rec.Code != http.StatusOK || repo.lastUserID != expectedUserID {
			t.Fatalf("role %s mark read: code=%d lastUserID=%q want=%q", role, rec.Code, repo.lastUserID, expectedUserID)
		}
	}
}
