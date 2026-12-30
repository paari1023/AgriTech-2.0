package domain

import (
	"errors"
	"strings"
	"time"
)

var (
	ErrNotificationNotFound = errors.New("notification not found")
	ErrInvalidNotification  = errors.New("invalid notification request")
)

const (
	NotificationCategoryAll         = "all"
	NotificationCategoryMarketplace = "marketplace"
	NotificationCategoryOrders      = "orders"
	NotificationCategoryBidding     = "bidding"
	NotificationCategoryLogistics   = "logistics"
	NotificationCategoryReviews     = "reviews"
	NotificationCategoryDisputes    = "disputes"
	NotificationCategoryAccount     = "account"
	NotificationCategoryGeneral     = "general"
)

const (
	NotificationStatusAll    = "all"
	NotificationStatusUnread = "unread"
	NotificationStatusRead   = "read"
)

type Notification struct {
	ID         string     `json:"id"`
	Type       string     `json:"type"`
	Category   string     `json:"category"`
	Title      string     `json:"title"`
	SubjectRef string     `json:"subjectRef,omitempty"`
	Message    string     `json:"message"`
	SentAt     *time.Time `json:"sentAt,omitempty"`
	ReadStatus bool       `json:"readStatus"`
}

type NotificationFilter struct {
	Status   string
	Category string
	Limit    int
	Offset   int
}

type NotificationPage struct {
	Items       []Notification `json:"items"`
	Total       int            `json:"total"`
	UnreadCount int            `json:"unreadCount"`
	Limit       int            `json:"limit"`
	Offset      int            `json:"offset"`
}

type CreateNotificationInput struct {
	UserID     string
	Type       string
	SubjectRef string
	Message    string
}

// DeriveNotificationCategory maps a raw notif_type stored in identity.notifications
// to a normalized cross-module notification category.
func DeriveNotificationCategory(notifType string) string {
	lower := strings.ToLower(strings.TrimSpace(notifType))
	switch {
	case lower == "":
		return NotificationCategoryGeneral
	case strings.Contains(lower, "bid") || strings.Contains(lower, "offer") || strings.Contains(lower, "auction"):
		return NotificationCategoryBidding
	case strings.Contains(lower, "order") || strings.Contains(lower, "purchase") || strings.Contains(lower, "payment") || strings.Contains(lower, "escrow"):
		return NotificationCategoryOrders
	case strings.Contains(lower, "listing") || strings.Contains(lower, "product") || strings.Contains(lower, "market") || strings.Contains(lower, "stock"):
		return NotificationCategoryMarketplace
	case strings.Contains(lower, "delivery") || strings.Contains(lower, "transport") || strings.Contains(lower, "dispatch") || strings.Contains(lower, "shipment") || strings.Contains(lower, "driver") || strings.Contains(lower, "route") || strings.Contains(lower, "vehicle"):
		return NotificationCategoryLogistics
	case strings.Contains(lower, "review") || strings.Contains(lower, "rating"):
		return NotificationCategoryReviews
	case strings.Contains(lower, "dispute") || strings.Contains(lower, "complaint") || strings.Contains(lower, "appeal"):
		return NotificationCategoryDisputes
	case strings.Contains(lower, "profile") || strings.Contains(lower, "account") || strings.Contains(lower, "security") || strings.Contains(lower, "password") || strings.Contains(lower, "role") || strings.Contains(lower, "verification") || strings.Contains(lower, "license") || strings.Contains(lower, "licence"):
		return NotificationCategoryAccount
	default:
		return NotificationCategoryGeneral
	}
}

// DeriveNotificationTitle turns a raw notif_type key (e.g. "order_confirmed")
// into a concise, human-readable title.
func DeriveNotificationTitle(notifType string) string {
	clean := strings.TrimSpace(notifType)
	if clean == "" {
		return "Notification"
	}
	replacer := strings.NewReplacer("_", " ", "-", " ", ".", " ")
	words := strings.Fields(replacer.Replace(clean))
	if len(words) == 0 {
		return "Notification"
	}
	for i, w := range words {
		lower := strings.ToLower(w)
		if len(lower) == 1 {
			words[i] = strings.ToUpper(lower)
		} else {
			words[i] = strings.ToUpper(lower[:1]) + lower[1:]
		}
	}
	return strings.Join(words, " ")
}

func NormalizeNotificationStatus(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case NotificationStatusUnread:
		return NotificationStatusUnread
	case NotificationStatusRead:
		return NotificationStatusRead
	default:
		return NotificationStatusAll
	}
}

func NormalizeNotificationCategory(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case NotificationCategoryMarketplace:
		return NotificationCategoryMarketplace
	case NotificationCategoryOrders:
		return NotificationCategoryOrders
	case NotificationCategoryBidding:
		return NotificationCategoryBidding
	case NotificationCategoryLogistics:
		return NotificationCategoryLogistics
	case NotificationCategoryReviews:
		return NotificationCategoryReviews
	case NotificationCategoryDisputes:
		return NotificationCategoryDisputes
	case NotificationCategoryAccount:
		return NotificationCategoryAccount
	case NotificationCategoryGeneral:
		return NotificationCategoryGeneral
	default:
		return NotificationCategoryAll
	}
}
