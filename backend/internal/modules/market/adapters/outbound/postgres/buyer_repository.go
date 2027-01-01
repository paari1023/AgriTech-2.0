package postgres

import (
	"context"
	"errors"
	"fmt"
	"math"
	"runtime"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/domain"
)

type BuyerRepository struct {
	pool *database.Pool
}

func NewBuyerRepository(pool *database.Pool) *BuyerRepository {
	return &BuyerRepository{pool: pool}
}

func (r *BuyerRepository) ListListings(
	ctx context.Context,
	principalID string,
	filter domain.ListingFilter,
) (result domain.ListingPage, err error) {
	err = r.withReadPrincipal(ctx, principalID, func(tx pgx.Tx) error {
		availabilityClause := "AND avail.available_qty > 0"
		switch filter.Availability {
		case "all":
			availabilityClause = ""
		case "low_stock":
			availabilityClause = "AND avail.available_qty > 0 AND avail.available_qty <= 100"
		}
		orderBy := map[string]string{
			"newest":        "listing.listed_date DESC NULLS LAST, listing.id DESC",
			"price_asc":     "listing.asking_price ASC, listing.id ASC",
			"price_desc":    "listing.asking_price DESC, listing.id DESC",
			"quantity_desc": "avail.available_qty DESC, listing.id DESC",
			"rating_desc":   "coalesce(rating.average_rating, 0) DESC, coalesce(rating.review_count, 0) DESC, listing.listed_date DESC NULLS LAST",
		}[filter.Sort]
		if orderBy == "" {
			return domain.ErrInvalidInput
		}

		// Avoid joining crop_land.crop_profiles / crop_land.region_profiles in the hot query:
		// those 4-level chained RLS policies expand exponentially during PostgreSQL planning.
		// Hydrate harvest-backed rows on demand only when harvest_id IS NOT NULL.
		query := `
			SELECT listing.id::text,
			  listing.harvest_id::text,
			  coalesce(nullif(btrim(listing.product_name), ''), ''),
			  coalesce(nullif(btrim(listing.category), ''), ''),
			  coalesce(nullif(btrim(listing.variety), ''), ''),
			  coalesce(nullif(btrim(listing.quality_grade), ''), ''),
			  coalesce(listing.description, ''), seller.id::text, seller.display_name,
			  coalesce(rating.average_rating, 0)::float8, coalesce(rating.review_count, 0),
			  coalesce(nullif(btrim(listing.location), ''), ''),
			  coalesce(listing.quantity, 0)::float8,
			  avail.available_qty::float8,
			  listing.minimum_order_qty::float8,
			  listing.asking_price::float8,
			  coalesce(nullif(lower(btrim(listing.sale_type)), ''), 'direct'),
			  lower(coalesce(listing.listing_status, 'published')),
			  to_char(listing.harvest_date, 'YYYY-MM-DD'),
			  coalesce(listing.image_url, ''),
			  coalesce(listing.listed_date, now()), listing.expiry_date,
			  count(*) OVER()::bigint
			FROM market.market_listings listing
			JOIN identity.profiles seller ON seller.id = listing.seller_id
			LEFT JOIN market.buyer_seller_ratings rating ON rating.seller_id = seller.id
			CROSS JOIN LATERAL (
			  SELECT coalesce(market.buyer_available_listing_quantity(listing.id), 0) AS available_qty
			) avail
			WHERE lower(listing.listing_status) = 'published'
			  AND listing.asking_price IS NOT NULL
			  AND (listing.expiry_date IS NULL OR listing.expiry_date >= current_date)
			  ` + availabilityClause + `
			  AND ($1 = '' OR concat_ws(' ',
			      coalesce(nullif(btrim(listing.product_name), ''), ''),
			      coalesce(nullif(btrim(listing.variety), ''), ''),
			      coalesce(nullif(btrim(listing.category), ''), ''),
			      coalesce(nullif(btrim(listing.location), ''), ''),
			      seller.display_name,
			      listing.description) ILIKE $2)
			  AND ($3 = '' OR coalesce(nullif(btrim(listing.category), ''), '') ILIKE $4)
			  AND ($5 = '' OR coalesce(nullif(btrim(listing.location), ''), '') ILIKE $6)
			  AND ($7::numeric IS NULL OR listing.asking_price >= $7)
			  AND ($8::numeric IS NULL OR listing.asking_price <= $8)
			  AND ($11::uuid IS NULL OR listing.seller_id <> $11::uuid)
			ORDER BY ` + orderBy + `
			LIMIT $9 OFFSET $10`
		search := filter.Query
		category := filter.Category
		location := filter.Location
		var excludeSellerID *string
		if trimmed := strings.TrimSpace(filter.ExcludeSellerID); trimmed != "" {
			excludeSellerID = &trimmed
		}
		args := []any{
			search, "%" + search + "%",
			category, "%" + category + "%",
			location, "%" + location + "%",
			filter.MinPrice, filter.MaxPrice,
			filter.PageSize, (filter.Page - 1) * filter.PageSize,
			excludeSellerID,
		}
		rows, err := tx.Query(ctx, query, args...)
		if err != nil {
			return mapBuyerDBError(err)
		}
		defer rows.Close()
		result.Page = filter.Page
		result.PageSize = filter.PageSize
		result.Items = make([]domain.Listing, 0)
		harvestRefs := make(map[int]string)
		harvestIDs := make([]string, 0)
		for rows.Next() {
			var item domain.Listing
			var harvestID *string
			var average float64
			var reviewCount int64
			var minimumOrder *float64
			var harvestDate *string
			var expiresAt *time.Time
			var totalCount int64
			if err := rows.Scan(
				&item.ID, &harvestID, &item.Product, &item.Category, &item.Variety, &item.Quality,
				&item.Description, &item.SellerID, &item.SellerName, &average, &reviewCount,
				&item.Region, &item.Quantity, &item.Available, &minimumOrder, &item.PricePerKg, &item.SaleType,
				&item.Status, &harvestDate, &item.ImageURL, &item.ListedAt, &expiresAt, &totalCount,
			); err != nil {
				return mapBuyerDBError(err)
			}
			item.Description, _, _ = stripEmbeddedPickupMetadata(item.Description)
			result.TotalItems = totalCount
			item.SellerReviewCount = reviewCount
			if reviewCount > 0 {
				item.SellerRating = &average
			}
			item.MinimumOrder = minimumOrder
			item.HarvestDate = harvestDate
			item.ExpiresAt = expiresAt
			if harvestID != nil && *harvestID != "" &&
				(item.Product == "" || item.Variety == "" || item.Quality == "" || item.HarvestDate == nil) {
				harvestRefs[len(result.Items)] = *harvestID
				harvestIDs = append(harvestIDs, *harvestID)
			}
			result.Items = append(result.Items, item)
		}
		if err := rows.Err(); err != nil {
			return mapBuyerDBError(err)
		}
		rows.Close()
		if len(harvestIDs) > 0 {
			if meta, err := loadHarvestMeta(ctx, tx, harvestIDs); err == nil {
				for idx, hid := range harvestRefs {
					if m, ok := meta[hid]; ok {
						if result.Items[idx].Product == "" {
							result.Items[idx].Product = m.Product
						}
						if result.Items[idx].Variety == "" {
							result.Items[idx].Variety = m.Variety
						}
						if result.Items[idx].Quality == "" {
							result.Items[idx].Quality = m.Quality
						}
						if result.Items[idx].HarvestDate == nil && m.HarvestDate != nil {
							result.Items[idx].HarvestDate = m.HarvestDate
						}
					}
				}
			}
		}
		return nil
	})
	return result, err
}

func (r *BuyerRepository) GetListing(ctx context.Context, principalID, listingID string) (result domain.Listing, err error) {
	err = r.withReadPrincipal(ctx, principalID, func(tx pgx.Tx) error {
		var average float64
		var reviewCount int64
		var minimumOrder *float64
		var harvestDate *string
		var expiresAt *time.Time
		var harvestID *string
		err := tx.QueryRow(ctx, `
			SELECT listing.id::text,
			  listing.harvest_id::text,
			  coalesce(nullif(btrim(listing.product_name), ''), ''),
			  coalesce(nullif(btrim(listing.category), ''), ''),
			  coalesce(nullif(btrim(listing.variety), ''), ''),
			  coalesce(nullif(btrim(listing.quality_grade), ''), ''),
			  coalesce(listing.description, ''), seller.id::text, seller.display_name,
			  coalesce(rating.average_rating, 0)::float8, coalesce(rating.review_count, 0),
			  coalesce(nullif(btrim(listing.location), ''), ''),
			  coalesce(listing.quantity, 0)::float8,
			  coalesce(market.buyer_available_listing_quantity(listing.id), 0)::float8,
			  listing.minimum_order_qty::float8,
			  listing.asking_price::float8,
			  coalesce(nullif(lower(btrim(listing.sale_type)), ''), 'direct'),
			  lower(coalesce(listing.listing_status, 'published')),
			  to_char(listing.harvest_date, 'YYYY-MM-DD'),
			  coalesce(listing.image_url, ''),
			  coalesce(listing.listed_date, now()), listing.expiry_date
			FROM market.market_listings listing
			JOIN identity.profiles seller ON seller.id = listing.seller_id
			LEFT JOIN market.buyer_seller_ratings rating ON rating.seller_id = seller.id
			WHERE listing.id = $1::uuid
			  AND lower(listing.listing_status) = 'published'
			  AND listing.asking_price IS NOT NULL
			  AND (listing.expiry_date IS NULL OR listing.expiry_date >= current_date)`,
			listingID,
		).Scan(
			&result.ID, &harvestID, &result.Product, &result.Category, &result.Variety, &result.Quality,
			&result.Description, &result.SellerID, &result.SellerName, &average, &reviewCount,
			&result.Region, &result.Quantity, &result.Available, &minimumOrder, &result.PricePerKg, &result.SaleType,
			&result.Status, &harvestDate, &result.ImageURL, &result.ListedAt, &expiresAt,
		)
		if err != nil {
			return mapBuyerDBError(err)
		}
		result.Description, _, _ = stripEmbeddedPickupMetadata(result.Description)
		if harvestID != nil && *harvestID != "" &&
			(result.Product == "" || result.Variety == "" || result.Quality == "" || harvestDate == nil) {
			if meta, err := loadHarvestMeta(ctx, tx, []string{*harvestID}); err == nil {
				if m, ok := meta[*harvestID]; ok {
					if result.Product == "" {
						result.Product = m.Product
					}
					if result.Variety == "" {
						result.Variety = m.Variety
					}
					if result.Quality == "" {
						result.Quality = m.Quality
					}
					if harvestDate == nil && m.HarvestDate != nil {
						harvestDate = m.HarvestDate
					}
				}
			}
		}
		result.SellerReviewCount = reviewCount
		if reviewCount > 0 {
			result.SellerRating = &average
		}
		result.MinimumOrder = minimumOrder
		result.HarvestDate = harvestDate
		result.ExpiresAt = expiresAt

		reviewRows, err := tx.Query(ctx, `
			SELECT id::text, coalesce(product, ''), coalesce(reviewer_name, ''),
			  coalesce(rating, 0), coalesce(comment, ''), coalesce(created_at, now())
			FROM market.marketplace_seller_reviews
			WHERE seller_id = $1::uuid
			ORDER BY created_at DESC NULLS LAST, id DESC
			LIMIT 10`, result.SellerID)
		if err != nil {
			return mapBuyerDBError(err)
		}
		defer reviewRows.Close()
		result.Reviews = make([]domain.SellerReview, 0)
		for reviewRows.Next() {
			var review domain.SellerReview
			if err := reviewRows.Scan(
				&review.ID, &review.Product, &review.ReviewerName,
				&review.Rating, &review.Comment, &review.CreatedAt,
			); err != nil {
				return mapBuyerDBError(err)
			}
			result.Reviews = append(result.Reviews, review)
		}
		return mapBuyerDBError(reviewRows.Err())
	})
	return result, err
}

func (r *BuyerRepository) ListPriceHistory(
	ctx context.Context,
	buyerID string,
) (result []domain.BuyerPriceRecord, err error) {
	err = r.withReadPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT coalesce(crop_type, ''), coalesce(region, ''), coalesce(fair_price, 0)::float8,
			  coalesce(effective_from, now())
			FROM market.buyer_price_history
			ORDER BY effective_from DESC, crop_type, region
			LIMIT 500`)
		if err != nil {
			return mapBuyerDBError(err)
		}
		defer rows.Close()
		result = make([]domain.BuyerPriceRecord, 0)
		for rows.Next() {
			var item domain.BuyerPriceRecord
			if err := rows.Scan(&item.Crop, &item.Region, &item.PricePerKg, &item.EffectiveAt); err != nil {
				return mapBuyerDBError(err)
			}
			result = append(result, item)
		}
		return mapBuyerDBError(rows.Err())
	})
	return result, err
}

func (r *BuyerRepository) ListBids(ctx context.Context, buyerID string) (result []domain.Bid, err error) {
	err = r.withReadPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT b.id::text, b.listing_id::text, coalesce(b.product, ''),
			  coalesce(b.bid_qty, 0)::float8,
			  coalesce(b.bid_amount, 0)::float8,
			  coalesce(b.bid_qty * b.bid_amount, 0)::float8,
			  lower(coalesce(b.bid_status, 'pending')),
			  coalesce(b.bid_timestamp, now())
			FROM market.buyer_bid_details b
			WHERE NOT EXISTS (
			  SELECT 1
			  FROM market.harvest_orders ord
			  WHERE ord.bid_id = b.id
			)
			ORDER BY b.bid_timestamp DESC NULLS LAST, b.id DESC`)
		if err != nil {
			return mapBuyerDBError(err)
		}
		defer rows.Close()
		result = make([]domain.Bid, 0)
		for rows.Next() {
			var bid domain.Bid
			if err := rows.Scan(
				&bid.ID, &bid.ListingID, &bid.Product, &bid.Quantity, &bid.Price,
				&bid.Total, &bid.Status, &bid.CreatedAt,
			); err != nil {
				return mapBuyerDBError(err)
			}
			bid.Reference = bid.ID
			result = append(result, bid)
		}
		return mapBuyerDBError(rows.Err())
	})
	return result, err
}

func (r *BuyerRepository) CreateBid(ctx context.Context, buyerID string, input domain.CreateBid) (result domain.Bid, err error) {
	err = r.withPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		if err := lockResource(ctx, tx, "market-listing:"+input.ListingID); err != nil {
			return mapBuyerDBError(err)
		}
		details, err := loadListingForAction(ctx, tx, input.ListingID)
		if err != nil {
			return mapBuyerDBError(err)
		}
		if details.SellerID == buyerID || details.Status != "published" || !details.NotExpired {
			return domain.ErrConflict
		}
		if input.Quantity > details.Available || (details.MinimumOrder > 0 && input.Quantity < details.MinimumOrder) {
			return domain.ErrConflict
		}
		if err := lockResource(ctx, tx, demandLockKey(buyerID, details.Product, details.Region)); err != nil {
			return mapBuyerDBError(err)
		}
		if err := checkDemandThreshold(ctx, tx, buyerID, details.Product, details.Region, input.Quantity, ""); err != nil {
			return err
		}
		var hasPending bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS (
			  SELECT 1 FROM market.bids
			  WHERE buyer_id = $1::uuid AND listing_id = $2::uuid
			    AND lower(bid_status) = 'pending'
			)`, buyerID, input.ListingID).Scan(&hasPending); err != nil {
			return mapBuyerDBError(err)
		}
		if hasPending {
			return domain.ErrConflict
		}
		err = tx.QueryRow(ctx, `
			INSERT INTO market.bids (listing_id, buyer_id, bid_amount, bid_qty, bid_status)
			VALUES ($1::uuid, $2::uuid, $3, $4, 'pending')
			RETURNING id::text, listing_id::text, bid_qty::float8, bid_amount::float8,
			  (bid_qty * bid_amount)::float8, bid_status, bid_timestamp`,
			input.ListingID, buyerID, input.Price, input.Quantity,
		).Scan(&result.ID, &result.ListingID, &result.Quantity, &result.Price, &result.Total, &result.Status, &result.CreatedAt)
		if err != nil {
			return mapBuyerDBError(err)
		}
		result.Product = details.Product
		result.Reference = result.ID
		return nil
	})
	return result, err
}

func (r *BuyerRepository) UpdateBid(
	ctx context.Context,
	buyerID,
	bidID string,
	input domain.UpdateBid,
) (result domain.Bid, err error) {
	err = r.withPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		var listingID string
		if err := tx.QueryRow(ctx, `
			SELECT listing_id::text FROM market.bids
			WHERE id = $1::uuid AND buyer_id = $2::uuid AND lower(bid_status) = 'pending'`,
			bidID, buyerID,
		).Scan(&listingID); err != nil {
			return mapBuyerDBError(err)
		}
		if err := lockResource(ctx, tx, "market-listing:"+listingID); err != nil {
			return mapBuyerDBError(err)
		}
		details, err := loadListingForAction(ctx, tx, listingID)
		if err != nil {
			return mapBuyerDBError(err)
		}
		if details.Status != "published" || !details.NotExpired || input.Quantity > details.Available ||
			(details.MinimumOrder > 0 && input.Quantity < details.MinimumOrder) {
			return domain.ErrConflict
		}
		if err := lockResource(ctx, tx, demandLockKey(buyerID, details.Product, details.Region)); err != nil {
			return mapBuyerDBError(err)
		}
		if err := checkDemandThreshold(ctx, tx, buyerID, details.Product, details.Region, input.Quantity, bidID); err != nil {
			return err
		}
		err = tx.QueryRow(ctx, `
			UPDATE market.bids
			SET bid_qty = $3, bid_amount = $4
			WHERE id = $1::uuid AND buyer_id = $2::uuid AND lower(bid_status) = 'pending'
			RETURNING id::text, listing_id::text, bid_qty::float8, bid_amount::float8,
			  (bid_qty * bid_amount)::float8, bid_status, bid_timestamp`,
			bidID, buyerID, input.Quantity, input.Price,
		).Scan(&result.ID, &result.ListingID, &result.Quantity, &result.Price, &result.Total, &result.Status, &result.CreatedAt)
		if err != nil {
			return mapBuyerDBError(err)
		}
		result.Product = details.Product
		result.Reference = result.ID
		return nil
	})
	return result, err
}

func (r *BuyerRepository) WithdrawBid(ctx context.Context, buyerID, bidID string) error {
	return r.withPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			UPDATE market.bids SET bid_status = 'withdrawn'
			WHERE id = $1::uuid AND buyer_id = $2::uuid AND lower(bid_status) = 'pending'`,
			bidID, buyerID)
		if err != nil {
			return mapBuyerDBError(err)
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrConflict
		}
		return nil
	})
}

func (r *BuyerRepository) DecideBid(ctx context.Context, sellerID, bidID, decision string) error {
	return r.withPrincipal(ctx, sellerID, func(tx pgx.Tx) error {
		var listingID string
		if err := tx.QueryRow(ctx, `SELECT listing_id::text FROM market.bids WHERE id = $1::uuid`, bidID).Scan(&listingID); err != nil {
			return mapBuyerDBError(err)
		}
		if err := lockResource(ctx, tx, "market-listing:"+listingID); err != nil {
			return mapBuyerDBError(err)
		}
		var bid domain.Bid
		var sellerOwns bool
		err := tx.QueryRow(ctx, `
			SELECT bid.id::text, bid.listing_id::text,
			  coalesce(nullif(btrim(listing.product_name), ''), ''),
			  bid.bid_qty::float8, bid.bid_amount::float8,
			  (bid.bid_qty * bid.bid_amount)::float8, bid.bid_status, bid.bid_timestamp,
			  listing.seller_id = $2::uuid
			FROM market.bids bid
			JOIN market.market_listings listing ON listing.id = bid.listing_id
			WHERE bid.id = $1::uuid`, bidID, sellerID,
		).Scan(&bid.ID, &bid.ListingID, &bid.Product, &bid.Quantity, &bid.Price, &bid.Total, &bid.Status, &bid.CreatedAt, &sellerOwns)
		if err != nil {
			return mapBuyerDBError(err)
		}
		if !sellerOwns || strings.ToLower(bid.Status) != "pending" {
			return domain.ErrConflict
		}
		if decision == "accept" {
			details, err := loadListingForAction(ctx, tx, listingID)
			if err != nil {
				return mapBuyerDBError(err)
			}
			if details.Status != "published" || !details.NotExpired || bid.Quantity > details.Available {
				return domain.ErrConflict
			}
		}
		newStatus := "declined"
		if decision == "accept" {
			newStatus = "accepted"
		}
		tag, err := tx.Exec(ctx, `
			UPDATE market.bids SET bid_status = $3
			WHERE id = $1::uuid AND listing_id = $2::uuid AND lower(bid_status) = 'pending'`,
			bidID, listingID, newStatus)
		if err != nil {
			return mapBuyerDBError(err)
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrConflict
		}
		return nil
	})
}

func (r *BuyerRepository) ListOrders(ctx context.Context, buyerID string) (result []domain.Order, err error) {
	err = r.withReadPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT o.id::text, o.listing_id::text, o.bid_id::text, coalesce(o.product, ''),
			  coalesce(o.seller_name, ''),
			  coalesce(o.quantity, 0)::float8,
			  coalesce((o.total_amount / nullif(o.quantity, 0))::float8, 0),
			  coalesce(o.total_amount, 0)::float8,
			  CASE
			    WHEN lower(coalesce(o.status, 'pending')) = 'expired' THEN 'awaiting_payment'
			    ELSE lower(coalesce(o.status, 'pending'))
			  END,
			  coalesce(o.buyer_delivery_address, ''),
			  coalesce(o.buyer_notes, ''), coalesce(o.order_date, now()), o.hold_expires_at,
			  rev.id::text, rev.rating, coalesce(rev.comment, ''), rev.created_at
			FROM market.buyer_order_details o
			LEFT JOIN market.seller_reviews rev ON rev.order_id = o.id
			ORDER BY o.order_date DESC NULLS LAST, o.id DESC`)
		if err != nil {
			return mapBuyerDBError(err)
		}
		defer rows.Close()
		result = make([]domain.Order, 0)
		for rows.Next() {
			var order domain.Order
			var bidID *string
			var reviewID *string
			var reviewRating *int
			var reviewComment string
			var reviewCreatedAt *time.Time
			if err := rows.Scan(
				&order.ID, &order.ListingID, &bidID, &order.Product, &order.SellerName,
				&order.Quantity, &order.Price, &order.Total, &order.Status,
				&order.DeliveryAddress, &order.Notes, &order.CreatedAt, &order.HoldExpiresAt,
				&reviewID, &reviewRating, &reviewComment, &reviewCreatedAt,
			); err != nil {
				return mapBuyerDBError(err)
			}
			order.BidID = bidID
			order.Reference = order.ID
			order.PaymentAvailable = false
			if reviewID != nil && *reviewID != "" && reviewRating != nil {
				created := order.CreatedAt
				if reviewCreatedAt != nil {
					created = *reviewCreatedAt
				}
				order.Review = &domain.OrderReview{
					ID:        *reviewID,
					Rating:    *reviewRating,
					Comment:   reviewComment,
					CreatedAt: created,
				}
			}
			result = append(result, order)
		}
		return mapBuyerDBError(rows.Err())
	})
	return result, err
}

func (r *BuyerRepository) CreateOrder(
	ctx context.Context,
	buyerID string,
	input domain.CreateOrder,
) (result domain.Order, err error) {
	err = r.withPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		listingID := input.ListingID
		bidID := input.BidID
		quantity := input.Quantity
		var price float64
		if bidID != "" {
			var status string
			err := tx.QueryRow(ctx, `
				SELECT listing_id::text, bid_qty::float8, bid_amount::float8, bid_status
				FROM market.bids WHERE id = $1::uuid AND buyer_id = $2::uuid`,
				bidID, buyerID,
			).Scan(&listingID, &quantity, &price, &status)
			if err != nil {
				return mapBuyerDBError(err)
			}
			if strings.ToLower(status) != "accepted" {
				return domain.ErrConflict
			}
		}
		if err := lockResource(ctx, tx, "market-listing:"+listingID); err != nil {
			return mapBuyerDBError(err)
		}
		if bidID != "" {
			var exists bool
			if err := tx.QueryRow(ctx, `
				SELECT EXISTS (SELECT 1 FROM market.harvest_orders WHERE bid_id = $1::uuid)`,
				bidID,
			).Scan(&exists); err != nil {
				return mapBuyerDBError(err)
			}
			if exists {
				return domain.ErrConflict
			}
		}
		details, err := loadListingForAction(ctx, tx, listingID)
		if err != nil {
			return mapBuyerDBError(err)
		}
		if details.SellerID == buyerID || details.Status != "published" || !details.NotExpired {
			return domain.ErrConflict
		}
		if bidID == "" {
			price = details.Price
			if quantity > details.Available || (details.MinimumOrder > 0 && quantity < details.MinimumOrder) {
				return domain.ErrConflict
			}
		}
		if err := lockResource(ctx, tx, demandLockKey(buyerID, details.Product, details.Region)); err != nil {
			return mapBuyerDBError(err)
		}
		excludedBid := ""
		if bidID != "" {
			excludedBid = bidID
		}
		if err := checkDemandThreshold(ctx, tx, buyerID, details.Product, details.Region, quantity, excludedBid); err != nil {
			return err
		}

		caps, err := resolveLocationCapabilities(ctx, r.pool, tx)
		if err != nil {
			return mapBuyerDBError(err)
		}
		if caps.orderLocationWrite {
			err = tx.QueryRow(ctx, `
				INSERT INTO market.harvest_orders (
				  listing_id, buyer_id, bid_id, quantity, total_amount, status,
				  buyer_delivery_address, delivery_nearest_town, delivery_lat, delivery_lng,
				  buyer_notes, hold_expires_at
				)
				VALUES ($1::uuid, $2::uuid, nullif($3, '')::uuid, $4, $5, 'awaiting_payment',
				  nullif($6, ''), nullif($7, ''), $8, $9,
				  nullif($10, ''), NULL)
				RETURNING id::text, listing_id::text, bid_id::text, order_date, hold_expires_at`,
				listingID, buyerID, bidID, quantity, math.Round(quantity*price*100)/100,
				strings.TrimSpace(input.DeliveryAddress), strings.TrimSpace(input.DeliveryNearestTown),
				input.DeliveryLat, input.DeliveryLng,
				strings.TrimSpace(input.Notes),
			).Scan(&result.ID, &result.ListingID, &result.BidID, &result.CreatedAt, &result.HoldExpiresAt)
		} else {
			err = tx.QueryRow(ctx, `
				INSERT INTO market.harvest_orders (
				  listing_id, buyer_id, bid_id, quantity, total_amount, status,
				  buyer_delivery_address, buyer_notes, hold_expires_at
				)
				VALUES ($1::uuid, $2::uuid, nullif($3, '')::uuid, $4, $5, 'awaiting_payment',
				  nullif($6, ''), nullif($7, ''), NULL)
				RETURNING id::text, listing_id::text, bid_id::text, order_date, hold_expires_at`,
				listingID, buyerID, bidID, quantity, math.Round(quantity*price*100)/100,
				strings.TrimSpace(input.DeliveryAddress), strings.TrimSpace(input.Notes),
			).Scan(&result.ID, &result.ListingID, &result.BidID, &result.CreatedAt, &result.HoldExpiresAt)
		}
		if err != nil {
			invalidateLocationCapabilitiesIfSchemaError(r.pool, err)
			return mapBuyerDBError(err)
		}
		if caps.orderStatusHistoryWrite {
			if _, histErr := tx.Exec(ctx, `
				INSERT INTO market.harvest_order_status_history (order_id, status, note, actor_id)
				VALUES ($1::uuid, 'placed', 'Order placed by buyer.', $2::uuid)`,
				result.ID, buyerID,
			); histErr != nil {
				invalidateLocationCapabilitiesIfSchemaError(r.pool, histErr)
				return mapBuyerDBError(histErr)
			}
			if bidID == "" {
				if _, histErr := tx.Exec(ctx, `
					INSERT INTO market.harvest_order_status_history (order_id, status, note, actor_id)
					VALUES ($1::uuid, 'confirmed', 'Direct order confirmed automatically on placement.', $2::uuid)`,
					result.ID, buyerID,
				); histErr != nil {
					invalidateLocationCapabilitiesIfSchemaError(r.pool, histErr)
					return mapBuyerDBError(histErr)
				}
			}
		}
		result.Reference = result.ID
		result.Product = details.Product
		result.SellerName = details.SellerName
		result.Quantity = quantity
		result.Price = price
		result.Total = math.Round(quantity*price*100) / 100
		result.Status = "awaiting_payment"
		result.DeliveryAddress = strings.TrimSpace(input.DeliveryAddress)
		if caps.orderLocationWrite {
			result.DeliveryNearestTown = strings.TrimSpace(input.DeliveryNearestTown)
			result.DeliveryLat = input.DeliveryLat
			result.DeliveryLng = input.DeliveryLng
		}
		result.Notes = strings.TrimSpace(input.Notes)
		result.PaymentAvailable = false
		return nil
	})
	return result, err
}

func (r *BuyerRepository) CancelOrder(ctx context.Context, buyerID, orderID string) error {
	return r.withPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			UPDATE market.harvest_orders SET status = 'cancelled'
			WHERE id = $1::uuid AND buyer_id = $2::uuid
			  AND lower(status) IN ('awaiting_payment', 'expired')`,
			orderID, buyerID)
		if err != nil {
			return mapBuyerDBError(err)
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrConflict
		}
		return nil
	})
}

func (r *BuyerRepository) CreateReview(
	ctx context.Context,
	buyerID,
	orderID string,
	rating int,
	comment string,
) error {
	return r.withPrincipal(ctx, buyerID, func(tx pgx.Tx) error {
		if err := lockResource(ctx, tx, "market-order-review:"+orderID); err != nil {
			return mapBuyerDBError(err)
		}
		var exists bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS (SELECT 1 FROM market.seller_reviews WHERE order_id = $1::uuid)`,
			orderID,
		).Scan(&exists); err != nil {
			return mapBuyerDBError(err)
		}
		if exists {
			return domain.ErrConflict
		}
		tag, err := tx.Exec(ctx, `
			INSERT INTO market.seller_reviews (order_id, reviewer_id, rating, comment)
			SELECT order_record.id, $2::uuid, $3, $4
			FROM market.harvest_orders order_record
			WHERE order_record.id = $1::uuid
			  AND order_record.buyer_id = $2::uuid
			  AND lower(order_record.status) = 'delivered'`,
			orderID, buyerID, rating, comment)
		if err != nil {
			return mapBuyerDBError(err)
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrNotFound
		}
		if caps, capErr := resolveLocationCapabilities(ctx, r.pool, tx); capErr == nil && caps.orderStatusHistoryWrite {
			if _, histErr := tx.Exec(ctx, `
				INSERT INTO market.harvest_order_status_history (order_id, status, note, actor_id)
				VALUES ($1::uuid, 'reviewed', 'Customer submitted a review.', $2::uuid)`,
				orderID, buyerID,
			); histErr != nil {
				invalidateLocationCapabilitiesIfSchemaError(r.pool, histErr)
			}
		}
		return nil
	})
}

type listingActionDetails struct {
	Product      string
	Region       string
	SellerID     string
	SellerName   string
	Status       string
	Available    float64
	MinimumOrder float64
	Price        float64
	NotExpired   bool
}

func loadListingForAction(ctx context.Context, tx pgx.Tx, listingID string) (listingActionDetails, error) {
	var details listingActionDetails
	var harvestID *string
	err := tx.QueryRow(ctx, `
		SELECT listing.harvest_id::text,
		  coalesce(nullif(btrim(listing.product_name), ''), ''),
		  coalesce(nullif(btrim(listing.location), ''), ''),
		  listing.seller_id::text,
		  seller.display_name, lower(coalesce(listing.listing_status, 'draft')),
		  coalesce(market.buyer_available_listing_quantity(listing.id), 0)::float8,
		  coalesce(listing.minimum_order_qty, 0)::float8,
		  listing.asking_price::float8,
		  (listing.expiry_date IS NULL OR listing.expiry_date >= current_date)
		FROM market.market_listings listing
		JOIN identity.profiles seller ON seller.id = listing.seller_id
		WHERE listing.id = $1::uuid
		  AND listing.asking_price IS NOT NULL`,
		listingID,
	).Scan(
		&harvestID, &details.Product, &details.Region, &details.SellerID, &details.SellerName,
		&details.Status, &details.Available, &details.MinimumOrder, &details.Price, &details.NotExpired,
	)
	if err != nil {
		return listingActionDetails{}, mapBuyerDBError(err)
	}
	if details.Product == "" && harvestID != nil && *harvestID != "" {
		if meta, err := loadHarvestMeta(ctx, tx, []string{*harvestID}); err == nil {
			if m, ok := meta[*harvestID]; ok && m.Product != "" {
				details.Product = m.Product
			}
		}
	}
	return details, nil
}

type harvestMeta struct {
	Product     string
	Variety     string
	Quality     string
	HarvestDate *string
}

// loadHarvestMeta hydrates optional crop_land metadata only for legacy harvest-backed listings.
// It queries only crop_land.harvests + crop_land.crops (never crop_profiles/region_profiles).
func loadHarvestMeta(ctx context.Context, tx pgx.Tx, harvestIDs []string) (map[string]harvestMeta, error) {
	meta := make(map[string]harvestMeta, len(harvestIDs))
	if len(harvestIDs) == 0 {
		return meta, nil
	}
	rows, err := tx.Query(ctx, `
		SELECT harvest.id::text,
		  coalesce(crop.crop_name, ''),
		  coalesce(crop.variety, ''),
		  coalesce(harvest.quality_grade, ''),
		  to_char(harvest.harvest_date, 'YYYY-MM-DD')
		FROM crop_land.harvests harvest
		LEFT JOIN crop_land.crops crop ON crop.id = harvest.crop_id
		WHERE harvest.id = ANY($1::uuid[])`, harvestIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var m harvestMeta
		if err := rows.Scan(&id, &m.Product, &m.Variety, &m.Quality, &m.HarvestDate); err != nil {
			return nil, err
		}
		meta[id] = m
	}
	return meta, rows.Err()
}

func checkDemandThreshold(
	ctx context.Context,
	tx pgx.Tx,
	buyerID,
	product,
	region string,
	requested float64,
	excludedBidID string,
) error {
	var threshold float64
	err := tx.QueryRow(ctx, `
		SELECT threshold_qty::float8
		FROM governance.demand_thresholds
		WHERE lower(crop_type) = lower($1)
		  AND (region IS NULL OR lower(region) = lower(nullif($2, '')))
		  AND effective_from <= statement_timestamp()
		ORDER BY (region IS NOT NULL) DESC, effective_from DESC
		LIMIT 1`, product, region,
	).Scan(&threshold)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return mapBuyerDBError(err)
	}
	var committed float64
	err = tx.QueryRow(ctx, `
		SELECT coalesce(sum(commitment.quantity), 0)::float8
		FROM (
		  SELECT bid.bid_qty AS quantity
		  FROM market.bids bid
		  JOIN market.market_listings listing ON listing.id = bid.listing_id
		  WHERE bid.buyer_id = $1::uuid
		    AND lower(bid.bid_status) IN ('pending', 'accepted')
		    AND bid.id::text <> $4
		    AND lower(coalesce(nullif(btrim(listing.product_name), ''), '')) = lower($2)
		    AND lower(coalesce(nullif(btrim(listing.location), ''), '')) = lower($3)
		    AND NOT EXISTS (
		      SELECT 1 FROM market.harvest_orders order_record
		      WHERE order_record.bid_id = bid.id
		        AND lower(order_record.status) NOT IN ('cancelled', 'rejected', 'refunded', 'expired')
		    )
		  UNION ALL
		  SELECT order_record.quantity
		  FROM market.harvest_orders order_record
		  JOIN market.market_listings listing ON listing.id = order_record.listing_id
		  WHERE order_record.buyer_id = $1::uuid
		    AND lower(order_record.status) NOT IN ('cancelled', 'rejected', 'refunded', 'expired')
		    AND lower(coalesce(nullif(btrim(listing.product_name), ''), '')) = lower($2)
		    AND lower(coalesce(nullif(btrim(listing.location), ''), '')) = lower($3)
		) commitment`, buyerID, product, region, excludedBidID,
	).Scan(&committed)
	if err != nil {
		return mapBuyerDBError(err)
	}
	if committed+requested > threshold {
		return domain.ErrConflict
	}
	return nil
}

func lockResource(ctx context.Context, tx pgx.Tx, key string) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, key)
	return err
}

func demandLockKey(buyerID, product, region string) string {
	return fmt.Sprintf("buyer-demand:%s:%s:%s", buyerID, strings.ToLower(product), strings.ToLower(region))
}

func (r *BuyerRepository) withReadPrincipal(
	ctx context.Context,
	userID string,
	operation func(pgx.Tx) error,
) error {
	return r.runTx(ctx, userID, pgx.TxOptions{AccessMode: pgx.ReadOnly}, operation)
}

func (r *BuyerRepository) withPrincipal(
	ctx context.Context,
	userID string,
	operation func(pgx.Tx) error,
) error {
	return r.runTx(ctx, userID, pgx.TxOptions{}, operation)
}

func (r *BuyerRepository) runTx(
	ctx context.Context,
	userID string,
	txOpts pgx.TxOptions,
	operation func(pgx.Tx) error,
) error {
	if r.pool == nil {
		return domain.ErrUnavailable
	}
	startedAt := time.Now()
	conn, err := r.pool.Acquire(ctx)
	if err != nil {
		database.LogDBFailure(ctx, r.pool, "market", callerOperation(), "pool_acquisition", startedAt, err)
		return mapBuyerDBError(err)
	}
	defer conn.Release()
	tx, err := conn.BeginTx(ctx, txOpts)
	if err != nil {
		database.LogDBFailure(ctx, r.pool, "market", callerOperation(), "query_execution", startedAt, err)
		return mapBuyerDBError(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := database.WithPrincipal(ctx, tx, userID); err != nil {
		database.LogDBFailure(ctx, r.pool, "market", callerOperation(), "query_execution", startedAt, err)
		return mapBuyerDBError(err)
	}
	if err := operation(tx); err != nil {
		database.LogDBFailure(ctx, r.pool, "market", callerOperation(), "query_execution", startedAt, err)
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		database.LogDBFailure(ctx, r.pool, "market", callerOperation(), "query_execution", startedAt, err)
		return mapBuyerDBError(err)
	}
	return nil
}

func callerOperation() string {
	pc, _, _, ok := runtime.Caller(3)
	if !ok {
		return "unknown"
	}
	fn := runtime.FuncForPC(pc)
	if fn == nil {
		return "unknown"
	}
	name := fn.Name()
	if index := strings.LastIndex(name, "."); index >= 0 {
		return name[index+1:]
	}
	return name
}

func mapBuyerDBError(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrNotFound
	}
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
		return fmt.Errorf("%w: %w", domain.ErrUnavailable, err)
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "22P02", "22003", "22007", "22023":
			return fmt.Errorf("%w: %w", domain.ErrInvalidInput, err)
		case "23505", "23503", "23514", "40001", "40P01":
			return fmt.Errorf("%w: %w", domain.ErrConflict, err)
		case "08000", "08001", "08003", "08006", "42501", "42703", "42P01", "42883", "57014", "57P01", "57P02", "57P03":
			return fmt.Errorf("%w: %w", domain.ErrUnavailable, err)
		}
	}
	return fmt.Errorf("Buyer market database operation failed: %w", err)
}

var _ ports.BuyerRepository = (*BuyerRepository)(nil)
