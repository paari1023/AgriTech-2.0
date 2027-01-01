package postgres

import (
	"context"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/paari1023/AgriTech/backend/internal/database"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/modules/market/domain"
)

type SellerRepository struct {
	pool *database.Pool
}

func NewSellerRepository(pool *database.Pool) *SellerRepository {
	return &SellerRepository{pool: pool}
}

func (r *SellerRepository) ListListings(ctx context.Context, sellerID string) (result []domain.SellerListing, err error) {
	err = r.withReadPrincipal(ctx, sellerID, func(tx pgx.Tx) error {
		caps, err := resolveLocationCapabilities(ctx, r.pool, tx)
		if err != nil {
			return mapBuyerDBError(err)
		}
		pickupCols := `''::text, ''::text, NULL::float8, NULL::float8`
		if caps.listingLocationRead {
			pickupCols = `coalesce(listing.nearest_town, ''), coalesce(listing.pickup_address, ''), listing.pickup_lat, listing.pickup_lng`
		}
		rows, err := tx.Query(ctx, `
			SELECT listing.id::text,
			  listing.harvest_id::text,
			  coalesce(nullif(btrim(listing.product_name), ''), ''),
			  coalesce(nullif(btrim(listing.category), ''), ''),
			  coalesce(nullif(btrim(listing.variety), ''), ''),
			  coalesce(nullif(btrim(listing.quality_grade), ''), ''),
			  coalesce(listing.description, ''),
			  coalesce(nullif(btrim(listing.location), ''), ''),
			  `+pickupCols+`,
			  coalesce(listing.quantity, 0)::float8,
			  coalesce(market.buyer_available_listing_quantity(listing.id), listing.quantity, 0)::float8,
			  listing.minimum_order_qty::float8,
			  coalesce(listing.asking_price, 0)::float8,
			  coalesce(nullif(lower(btrim(listing.sale_type)), ''), 'direct'),
			  lower(coalesce(listing.listing_status, 'draft')),
			  to_char(listing.harvest_date, 'YYYY-MM-DD'),
			  coalesce(listing.image_url, ''),
			  coalesce(listing.listed_date, now()),
			  listing.expiry_date,
			  coalesce(listing.updated_at, listing.listed_date, now()),
			  coalesce(bid_counts.pending_count, 0),
			  coalesce(order_counts.active_count, 0)
			FROM market.market_listings listing
			LEFT JOIN (
			  SELECT listing_id, count(*)::bigint AS pending_count
			  FROM market.bids
			  WHERE lower(bid_status) = 'pending'
			  GROUP BY listing_id
			) bid_counts ON bid_counts.listing_id = listing.id
			LEFT JOIN (
			  SELECT listing_id, count(*)::bigint AS active_count
			  FROM market.harvest_orders
			  WHERE lower(status) NOT IN ('cancelled', 'rejected', 'refunded')
			  GROUP BY listing_id
			) order_counts ON order_counts.listing_id = listing.id
			WHERE listing.seller_id = $1::uuid
			ORDER BY listing.listed_date DESC NULLS LAST, listing.id DESC`, sellerID)
		if err != nil {
			invalidateLocationCapabilitiesIfSchemaError(r.pool, err)
			return mapBuyerDBError(err)
		}
		defer rows.Close()
		result = make([]domain.SellerListing, 0)
		harvestRefs := make(map[int]string)
		harvestIDs := make([]string, 0)
		for rows.Next() {
			var item domain.SellerListing
			var harvestID *string
			if err := rows.Scan(
				&item.ID, &harvestID, &item.Product, &item.Category, &item.Variety, &item.Quality,
				&item.Description, &item.Location, &item.NearestTown, &item.PickupAddress,
				&item.PickupLat, &item.PickupLng, &item.Quantity, &item.Available,
				&item.MinimumOrder, &item.PricePerKg, &item.SaleType, &item.Status, &item.HarvestDate,
				&item.ImageURL, &item.ListedAt, &item.ExpiresAt, &item.UpdatedAt,
				&item.PendingBidCount, &item.OrderCount,
			); err != nil {
				return mapBuyerDBError(err)
			}
			item.Description, item.NearestTown, item.PickupAddress, item.PickupLat, item.PickupLng =
				unpackListingDescriptionAndPickup(
					item.Description,
					item.NearestTown,
					item.PickupAddress,
					item.PickupLat,
					item.PickupLng,
				)
			if harvestID != nil && *harvestID != "" &&
				(item.Product == "" || item.Variety == "" || item.Quality == "" || item.HarvestDate == nil) {
				harvestRefs[len(result)] = *harvestID
				harvestIDs = append(harvestIDs, *harvestID)
			}
			result = append(result, item)
		}
		if err := rows.Err(); err != nil {
			return mapBuyerDBError(err)
		}
		rows.Close()
		if len(harvestIDs) > 0 {
			meta, err := loadHarvestMeta(ctx, tx, harvestIDs)
			if err != nil {
				return mapBuyerDBError(err)
			}
			for idx, hid := range harvestRefs {
				if m, ok := meta[hid]; ok {
					if result[idx].Product == "" {
						result[idx].Product = m.Product
					}
					if result[idx].Variety == "" {
						result[idx].Variety = m.Variety
					}
					if result[idx].Quality == "" {
						result[idx].Quality = m.Quality
					}
					if result[idx].HarvestDate == nil && m.HarvestDate != nil {
						result[idx].HarvestDate = m.HarvestDate
					}
				}
			}
		}
		return nil
	})
	return result, err
}

func (r *SellerRepository) CreateListing(
	ctx context.Context,
	sellerID string,
	input domain.CreateSellerListing,
) (result domain.SellerListing, err error) {
	err = r.withPrincipal(ctx, sellerID, func(tx pgx.Tx) error {
		var harvestDate any
		if input.HarvestDate != "" {
			harvestDate = input.HarvestDate
		}
		var expiresAt any
		if input.ExpiresAt != "" {
			parsed, err := time.Parse("2006-01-02", input.ExpiresAt)
			if err != nil {
				return domain.ErrInvalidInput
			}
			expiresAt = parsed.Add(23*time.Hour + 59*time.Minute + 59*time.Second)
		}
		caps, err := resolveLocationCapabilities(ctx, r.pool, tx)
		if err != nil {
			return mapBuyerDBError(err)
		}
		cleanDescription, _, _ := stripEmbeddedPickupMetadata(input.Description)
		if caps.listingLocationWrite {
			err = tx.QueryRow(ctx, `
				INSERT INTO market.market_listings (
				  seller_id, product_name, category, variety, quality_grade, description,
				  location, nearest_town, pickup_address, pickup_lat, pickup_lng,
				  quantity, minimum_order_qty, asking_price, sale_type, listing_status,
				  harvest_date, expiry_date, image_url
				)
				VALUES (
				  $1::uuid, $2, nullif($3, ''), nullif($4, ''), nullif($5, ''), nullif($6, ''),
				  $7, nullif($8, ''), nullif($9, ''), $10, $11,
				  $12, $13, $14, $15, $16, $17::date, $18, nullif($19, '')
				)
				RETURNING id::text, product_name, coalesce(category, ''), coalesce(variety, ''),
				  coalesce(quality_grade, ''), coalesce(description, ''), coalesce(location, ''),
				  coalesce(nearest_town, ''), coalesce(pickup_address, ''), pickup_lat, pickup_lng,
				  quantity::float8, quantity::float8, minimum_order_qty::float8,
				  asking_price::float8, coalesce(nullif(lower(btrim(sale_type)), ''), 'direct'), lower(listing_status),
				  to_char(harvest_date, 'YYYY-MM-DD'), coalesce(image_url, ''),
				  listed_date, expiry_date, updated_at`,
				sellerID, input.Product, input.Category, input.Variety, input.Quality,
				cleanDescription, input.Location, strings.TrimSpace(input.NearestTown), strings.TrimSpace(input.PickupAddress),
				input.PickupLat, input.PickupLng, input.Quantity, input.MinimumOrder,
				input.PricePerKg, input.SaleType, input.Status, harvestDate, expiresAt, input.ImageURL,
			).Scan(
				&result.ID, &result.Product, &result.Category, &result.Variety,
				&result.Quality, &result.Description, &result.Location,
				&result.NearestTown, &result.PickupAddress, &result.PickupLat, &result.PickupLng,
				&result.Quantity, &result.Available, &result.MinimumOrder,
				&result.PricePerKg, &result.SaleType, &result.Status, &result.HarvestDate,
				&result.ImageURL, &result.ListedAt, &result.ExpiresAt, &result.UpdatedAt,
			)
		} else {
			packedDescription := packListingDescriptionWithPickup(
				cleanDescription,
				input.NearestTown,
				input.PickupAddress,
				input.PickupLat,
				input.PickupLng,
			)
			err = tx.QueryRow(ctx, `
				INSERT INTO market.market_listings (
				  seller_id, product_name, category, variety, quality_grade, description,
				  location, quantity, minimum_order_qty, asking_price, sale_type, listing_status,
				  harvest_date, expiry_date, image_url
				)
				VALUES (
				  $1::uuid, $2, nullif($3, ''), nullif($4, ''), nullif($5, ''), nullif($6, ''),
				  $7, $8, $9, $10, $11, $12, $13::date, $14, nullif($15, '')
				)
				RETURNING id::text, product_name, coalesce(category, ''), coalesce(variety, ''),
				  coalesce(quality_grade, ''), coalesce(description, ''), coalesce(location, ''),
				  quantity::float8, quantity::float8, minimum_order_qty::float8,
				  asking_price::float8, coalesce(nullif(lower(btrim(sale_type)), ''), 'direct'), lower(listing_status),
				  to_char(harvest_date, 'YYYY-MM-DD'), coalesce(image_url, ''),
				  listed_date, expiry_date, updated_at`,
				sellerID, input.Product, input.Category, input.Variety, input.Quality,
				packedDescription, input.Location, input.Quantity, input.MinimumOrder,
				input.PricePerKg, input.SaleType, input.Status, harvestDate, expiresAt, input.ImageURL,
			).Scan(
				&result.ID, &result.Product, &result.Category, &result.Variety,
				&result.Quality, &result.Description, &result.Location,
				&result.Quantity, &result.Available, &result.MinimumOrder,
				&result.PricePerKg, &result.SaleType, &result.Status, &result.HarvestDate,
				&result.ImageURL, &result.ListedAt, &result.ExpiresAt, &result.UpdatedAt,
			)
		}
		if err == nil {
			result.Description, result.NearestTown, result.PickupAddress, result.PickupLat, result.PickupLng =
				unpackListingDescriptionAndPickup(
					result.Description,
					result.NearestTown,
					result.PickupAddress,
					result.PickupLat,
					result.PickupLng,
				)
		}
		invalidateLocationCapabilitiesIfSchemaError(r.pool, err)
		return mapBuyerDBError(err)
	})
	return result, err
}

func (r *SellerRepository) UpdateListing(
	ctx context.Context,
	sellerID,
	listingID string,
	input domain.UpdateSellerListing,
) (result domain.SellerListing, err error) {
	err = r.withPrincipal(ctx, sellerID, func(tx pgx.Tx) error {
		caps, err := resolveLocationCapabilities(ctx, r.pool, tx)
		if err != nil {
			return mapBuyerDBError(err)
		}
		if err := lockResource(ctx, tx, "market-listing:"+listingID); err != nil {
			return mapBuyerDBError(err)
		}
		var current domain.SellerListing
		var harvestID *string
		pickupCols := `''::text, ''::text, NULL::float8, NULL::float8`
		if caps.listingLocationRead {
			pickupCols = `coalesce(listing.nearest_town, ''), coalesce(listing.pickup_address, ''), listing.pickup_lat, listing.pickup_lng`
		}
		err = tx.QueryRow(ctx, `
			SELECT listing.id::text,
			  listing.harvest_id::text,
			  coalesce(nullif(btrim(listing.product_name), ''), ''),
			  coalesce(nullif(btrim(listing.category), ''), ''),
			  coalesce(nullif(btrim(listing.variety), ''), ''),
			  coalesce(nullif(btrim(listing.quality_grade), ''), ''),
			  coalesce(listing.description, ''),
			  coalesce(nullif(btrim(listing.location), ''), ''),
			  `+pickupCols+`,
			  listing.quantity::float8,
			  listing.minimum_order_qty::float8,
			  coalesce(listing.asking_price, 0)::float8,
			  coalesce(nullif(lower(btrim(listing.sale_type)), ''), 'direct'),
			  lower(coalesce(listing.listing_status, 'draft')),
			  to_char(listing.harvest_date, 'YYYY-MM-DD'),
			  coalesce(listing.image_url, ''),
			  listing.expiry_date
			FROM market.market_listings listing
			WHERE listing.id = $1::uuid AND listing.seller_id = $2::uuid`,
			listingID, sellerID,
		).Scan(
			&current.ID, &harvestID, &current.Product, &current.Category, &current.Variety,
			&current.Quality, &current.Description, &current.Location,
			&current.NearestTown, &current.PickupAddress, &current.PickupLat, &current.PickupLng,
			&current.Quantity, &current.MinimumOrder, &current.PricePerKg, &current.SaleType,
			&current.Status, &current.HarvestDate, &current.ImageURL, &current.ExpiresAt,
		)
		if err != nil {
			invalidateLocationCapabilitiesIfSchemaError(r.pool, err)
			return mapBuyerDBError(err)
		}
		current.Description, current.NearestTown, current.PickupAddress, current.PickupLat, current.PickupLng =
			unpackListingDescriptionAndPickup(
				current.Description,
				current.NearestTown,
				current.PickupAddress,
				current.PickupLat,
				current.PickupLng,
			)
		if harvestID != nil && *harvestID != "" &&
			(current.Product == "" || current.Variety == "" || current.Quality == "" || current.HarvestDate == nil) {
			if meta, err := loadHarvestMeta(ctx, tx, []string{*harvestID}); err == nil {
				if m, ok := meta[*harvestID]; ok {
					if current.Product == "" {
						current.Product = m.Product
					}
					if current.Variety == "" {
						current.Variety = m.Variety
					}
					if current.Quality == "" {
						current.Quality = m.Quality
					}
					if current.HarvestDate == nil && m.HarvestDate != nil {
						current.HarvestDate = m.HarvestDate
					}
				}
			}
		}

		if input.Product != nil {
			current.Product = *input.Product
		}
		if input.Category != nil {
			current.Category = *input.Category
		}
		if input.Variety != nil {
			current.Variety = *input.Variety
		}
		if input.Quality != nil {
			current.Quality = *input.Quality
		}
		if input.Description != nil {
			current.Description = *input.Description
		}
		if input.Location != nil {
			current.Location = *input.Location
		}
		if input.NearestTown != nil {
			current.NearestTown = *input.NearestTown
		}
		if input.PickupAddress != nil {
			current.PickupAddress = *input.PickupAddress
		}
		if input.PickupLat != nil {
			current.PickupLat = input.PickupLat
		}
		if input.PickupLng != nil {
			current.PickupLng = input.PickupLng
		}
		if input.Quantity != nil {
			current.Quantity = *input.Quantity
		}
		if input.MinimumOrder != nil {
			if *input.MinimumOrder == 0 {
				current.MinimumOrder = nil
			} else {
				current.MinimumOrder = input.MinimumOrder
			}
		}
		if input.PricePerKg != nil {
			current.PricePerKg = *input.PricePerKg
		}
		if input.SaleType != nil {
			current.SaleType = *input.SaleType
		}
		if input.Status != nil {
			current.Status = *input.Status
		}
		if input.ImageURL != nil {
			current.ImageURL = *input.ImageURL
		}
		if current.MinimumOrder != nil && *current.MinimumOrder > current.Quantity {
			return domain.ErrInvalidInput
		}
		if input.Quantity != nil {
			var committed float64
			if err := tx.QueryRow(ctx, `
				SELECT coalesce((
				  SELECT sum(ord.quantity)
				  FROM market.harvest_orders ord
				  WHERE ord.listing_id = $1::uuid
				    AND lower(ord.status) NOT IN ('cancelled', 'rejected', 'refunded', 'expired')
				), 0)::float8 + coalesce((
				  SELECT sum(bid.bid_qty)
				  FROM market.bids bid
				  WHERE bid.listing_id = $1::uuid
				    AND lower(bid.bid_status) = 'accepted'
				    AND NOT EXISTS (
				      SELECT 1 FROM market.harvest_orders ord WHERE ord.bid_id = bid.id
				    )
				), 0)::float8`, listingID).Scan(&committed); err != nil {
				return mapBuyerDBError(err)
			}
			if current.Quantity < committed {
				return domain.ErrConflict
			}
		}

		var harvestDate any
		if input.HarvestDate != nil {
			if *input.HarvestDate != "" {
				harvestDate = *input.HarvestDate
			}
		} else if current.HarvestDate != nil && *current.HarvestDate != "" {
			harvestDate = *current.HarvestDate
		}

		var expiresAt any = current.ExpiresAt
		if input.ExpiresAt != nil {
			if *input.ExpiresAt == "" {
				expiresAt = nil
			} else {
				parsed, err := time.Parse("2006-01-02", *input.ExpiresAt)
				if err != nil {
					return domain.ErrInvalidInput
				}
				expiresAt = parsed.Add(23*time.Hour + 59*time.Minute + 59*time.Second)
			}
		}

		cleanCurrentDesc, _, _ := stripEmbeddedPickupMetadata(current.Description)
		if caps.listingLocationWrite {
			err = tx.QueryRow(ctx, `
				UPDATE market.market_listings
				SET product_name = $3,
				    category = nullif($4, ''),
				    variety = nullif($5, ''),
				    quality_grade = nullif($6, ''),
				    description = nullif($7, ''),
				    location = $8,
				    nearest_town = nullif($9, ''),
				    pickup_address = nullif($10, ''),
				    pickup_lat = $11,
				    pickup_lng = $12,
				    quantity = $13,
				    minimum_order_qty = $14,
				    asking_price = $15,
				    sale_type = $16,
				    listing_status = $17,
				    harvest_date = $18::date,
				    expiry_date = $19,
				    image_url = nullif($20, ''),
				    updated_at = now()
				WHERE id = $1::uuid AND seller_id = $2::uuid
				RETURNING id::text, product_name, coalesce(category, ''), coalesce(variety, ''),
				  coalesce(quality_grade, ''), coalesce(description, ''), coalesce(location, ''),
				  coalesce(nearest_town, ''), coalesce(pickup_address, ''), pickup_lat, pickup_lng,
				  quantity::float8,
				  coalesce(market.buyer_available_listing_quantity(id), quantity)::float8,
				  minimum_order_qty::float8, asking_price::float8, coalesce(nullif(lower(btrim(sale_type)), ''), 'direct'), lower(listing_status),
				  to_char(harvest_date, 'YYYY-MM-DD'), coalesce(image_url, ''),
				  listed_date, expiry_date, updated_at`,
				listingID, sellerID, current.Product, current.Category, current.Variety,
				current.Quality, cleanCurrentDesc, current.Location,
				current.NearestTown, current.PickupAddress, current.PickupLat, current.PickupLng,
				current.Quantity, current.MinimumOrder, current.PricePerKg, current.SaleType,
				current.Status, harvestDate, expiresAt, current.ImageURL,
			).Scan(
				&result.ID, &result.Product, &result.Category, &result.Variety,
				&result.Quality, &result.Description, &result.Location,
				&result.NearestTown, &result.PickupAddress, &result.PickupLat, &result.PickupLng,
				&result.Quantity, &result.Available, &result.MinimumOrder,
				&result.PricePerKg, &result.SaleType, &result.Status, &result.HarvestDate,
				&result.ImageURL, &result.ListedAt, &result.ExpiresAt, &result.UpdatedAt,
			)
		} else {
			packedCurrentDesc := packListingDescriptionWithPickup(
				cleanCurrentDesc,
				current.NearestTown,
				current.PickupAddress,
				current.PickupLat,
				current.PickupLng,
			)
			err = tx.QueryRow(ctx, `
				UPDATE market.market_listings
				SET product_name = $3,
				    category = nullif($4, ''),
				    variety = nullif($5, ''),
				    quality_grade = nullif($6, ''),
				    description = nullif($7, ''),
				    location = $8,
				    quantity = $9,
				    minimum_order_qty = $10,
				    asking_price = $11,
				    sale_type = $12,
				    listing_status = $13,
				    harvest_date = $14::date,
				    expiry_date = $15,
				    image_url = nullif($16, ''),
				    updated_at = now()
				WHERE id = $1::uuid AND seller_id = $2::uuid
				RETURNING id::text, product_name, coalesce(category, ''), coalesce(variety, ''),
				  coalesce(quality_grade, ''), coalesce(description, ''), coalesce(location, ''),
				  quantity::float8,
				  coalesce(market.buyer_available_listing_quantity(id), quantity)::float8,
				  minimum_order_qty::float8, asking_price::float8, coalesce(nullif(lower(btrim(sale_type)), ''), 'direct'), lower(listing_status),
				  to_char(harvest_date, 'YYYY-MM-DD'), coalesce(image_url, ''),
				  listed_date, expiry_date, updated_at`,
				listingID, sellerID, current.Product, current.Category, current.Variety,
				current.Quality, packedCurrentDesc, current.Location, current.Quantity,
				current.MinimumOrder, current.PricePerKg, current.SaleType, current.Status, harvestDate,
				expiresAt, current.ImageURL,
			).Scan(
				&result.ID, &result.Product, &result.Category, &result.Variety,
				&result.Quality, &result.Description, &result.Location,
				&result.Quantity, &result.Available, &result.MinimumOrder,
				&result.PricePerKg, &result.SaleType, &result.Status, &result.HarvestDate,
				&result.ImageURL, &result.ListedAt, &result.ExpiresAt, &result.UpdatedAt,
			)
		}
		if err == nil {
			result.Description, result.NearestTown, result.PickupAddress, result.PickupLat, result.PickupLng =
				unpackListingDescriptionAndPickup(
					result.Description,
					result.NearestTown,
					result.PickupAddress,
					result.PickupLat,
					result.PickupLng,
				)
		}
		invalidateLocationCapabilitiesIfSchemaError(r.pool, err)
		return mapBuyerDBError(err)
	})
	return result, err
}

func (r *SellerRepository) DeleteListing(ctx context.Context, sellerID, listingID string) error {
	return r.withPrincipal(ctx, sellerID, func(tx pgx.Tx) error {
		if err := lockResource(ctx, tx, "market-listing:"+listingID); err != nil {
			return mapBuyerDBError(err)
		}
		var hasCommitments bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS (
			  SELECT 1 FROM market.harvest_orders WHERE listing_id = $1::uuid
			) OR EXISTS (
			  SELECT 1 FROM market.bids WHERE listing_id = $1::uuid
			)`, listingID,
		).Scan(&hasCommitments); err != nil {
			return mapBuyerDBError(err)
		}
		if hasCommitments {
			return domain.ErrConflict
		}
		tag, err := tx.Exec(ctx, `
			DELETE FROM market.market_listings
			WHERE id = $1::uuid AND seller_id = $2::uuid`,
			listingID, sellerID)
		if err != nil {
			return mapBuyerDBError(err)
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrNotFound
		}
		return nil
	})
}

func (r *SellerRepository) ListBids(ctx context.Context, sellerID string) (result []domain.SellerBid, err error) {
	err = r.withReadPrincipal(ctx, sellerID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT bid.id::text, bid.listing_id::text, listing.harvest_id::text, bid.buyer_id::text,
			  coalesce(buyer.display_name, ''),
			  coalesce(nullif(btrim(listing.product_name), ''), ''),
			  coalesce(bid.bid_qty, 0)::float8, coalesce(bid.bid_amount, 0)::float8,
			  coalesce(bid.bid_qty * bid.bid_amount, 0)::float8,
			  lower(coalesce(bid.bid_status, 'pending')), coalesce(bid.bid_timestamp, now())
			FROM market.bids bid
			JOIN market.market_listings listing ON listing.id = bid.listing_id
			JOIN identity.profiles buyer ON buyer.id = bid.buyer_id
			WHERE listing.seller_id = $1::uuid
			ORDER BY bid.bid_timestamp DESC NULLS LAST, bid.id DESC`, sellerID)
		if err != nil {
			return mapBuyerDBError(err)
		}
		defer rows.Close()
		result = make([]domain.SellerBid, 0)
		harvestRefs := make(map[int]string)
		harvestIDs := make([]string, 0)
		for rows.Next() {
			var bid domain.SellerBid
			var harvestID *string
			if err := rows.Scan(
				&bid.ID, &bid.ListingID, &harvestID, &bid.BuyerID, &bid.BuyerName, &bid.Product,
				&bid.Quantity, &bid.Price, &bid.Total, &bid.Status, &bid.CreatedAt,
			); err != nil {
				return mapBuyerDBError(err)
			}
			bid.Reference = "BID-" + strings.ToUpper(bid.ID[:min(8, len(bid.ID))])
			if bid.Product == "" && harvestID != nil && *harvestID != "" {
				harvestRefs[len(result)] = *harvestID
				harvestIDs = append(harvestIDs, *harvestID)
			}
			result = append(result, bid)
		}
		if err := rows.Err(); err != nil {
			return mapBuyerDBError(err)
		}
		rows.Close()
		if len(harvestIDs) > 0 {
			if meta, err := loadHarvestMeta(ctx, tx, harvestIDs); err == nil {
				for idx, hid := range harvestRefs {
					if m, ok := meta[hid]; ok && m.Product != "" {
						result[idx].Product = m.Product
					}
				}
			}
		}
		return nil
	})
	return result, err
}

func (r *SellerRepository) ListOrders(ctx context.Context, sellerID string) (result []domain.SellerOrder, err error) {
	err = r.withReadPrincipal(ctx, sellerID, func(tx pgx.Tx) error {
		caps, err := resolveLocationCapabilities(ctx, r.pool, tx)
		if err != nil {
			return mapBuyerDBError(err)
		}
		pickupCols := `''::text, ''::text, NULL::float8, NULL::float8`
		if caps.listingLocationRead {
			pickupCols = `coalesce(listing.nearest_town, ''), coalesce(listing.pickup_address, ''), listing.pickup_lat, listing.pickup_lng`
		}
		deliveryCols := `''::text, NULL::float8, NULL::float8`
		if caps.orderLocationRead {
			deliveryCols = `coalesce(ord.delivery_nearest_town, ''), ord.delivery_lat, ord.delivery_lng`
		}
		rows, err := tx.Query(ctx, `
			SELECT ord.id::text, ord.listing_id::text, listing.harvest_id::text, ord.bid_id::text,
			  ord.buyer_id::text, coalesce(buyer.display_name, ''), coalesce(buyer.contact_no, ''),
			  coalesce(nullif(btrim(listing.product_name), ''), ''),
			  coalesce(nullif(btrim(listing.location), ''), ''),
			  coalesce(listing.description, ''),
			  `+pickupCols+`,
			  coalesce(ord.quantity, 0)::float8,
			  coalesce((ord.total_amount / nullif(ord.quantity, 0))::float8, 0),
			  coalesce(ord.total_amount, 0)::float8,
			  CASE
			    WHEN lower(coalesce(ord.status, 'pending')) = 'expired' THEN 'awaiting_payment'
			    ELSE lower(coalesce(ord.status, 'pending'))
			  END,
			  coalesce(ord.buyer_delivery_address, ''),
			  `+deliveryCols+`,
			  coalesce(ord.buyer_notes, ''),
			  coalesce(ord.order_date, now()),
			  ord.hold_expires_at,
			  delivery.id::text,
			  delivery.delivery_status,
			  delivery.vehicle_type,
			  delivery.pickup_time,
			  delivery.estimated_arrival_time,
			  rev.id::text,
			  rev.rating,
			  coalesce(rev.comment, ''),
			  rev.created_at
			FROM market.harvest_orders ord
			JOIN market.market_listings listing ON listing.id = ord.listing_id
			JOIN identity.profiles buyer ON buyer.id = ord.buyer_id
			LEFT JOIN market.seller_reviews rev ON rev.order_id = ord.id
			LEFT JOIN LATERAL (
			  SELECT id, delivery_status, vehicle_type, pickup_time, estimated_arrival_time
			  FROM logistics.deliveries
			  WHERE harvest_order_id = ord.id
			  ORDER BY requested_date DESC NULLS LAST, id DESC
			  LIMIT 1
			) delivery ON true
			WHERE listing.seller_id = $1::uuid
			ORDER BY ord.order_date DESC NULLS LAST, ord.id DESC`, sellerID)
		if err != nil {
			invalidateLocationCapabilitiesIfSchemaError(r.pool, err)
			return mapBuyerDBError(err)
		}
		defer rows.Close()
		result = make([]domain.SellerOrder, 0)
		harvestRefs := make(map[int]string)
		harvestIDs := make([]string, 0)
		for rows.Next() {
			var ord domain.SellerOrder
			var harvestID *string
			var rawListingDescription string
			var reviewID *string
			var reviewRating *int
			var reviewComment string
			var reviewCreatedAt *time.Time
			if err := rows.Scan(
				&ord.ID, &ord.ListingID, &harvestID, &ord.BidID, &ord.BuyerID, &ord.BuyerName,
				&ord.BuyerContact, &ord.Product, &ord.Location, &rawListingDescription,
				&ord.PickupNearestTown, &ord.PickupAddress, &ord.PickupLat, &ord.PickupLng,
				&ord.Quantity, &ord.Price, &ord.Total, &ord.Status,
				&ord.DeliveryAddress, &ord.DeliveryNearestTown, &ord.DeliveryLat, &ord.DeliveryLng,
				&ord.Notes,
				&ord.CreatedAt, &ord.HoldExpiresAt, &ord.DeliveryID,
				&ord.DeliveryStatus, &ord.VehicleType, &ord.PickupTime, &ord.EstimatedArrival,
				&reviewID, &reviewRating, &reviewComment, &reviewCreatedAt,
			); err != nil {
				return mapBuyerDBError(err)
			}
			_, ord.PickupNearestTown, ord.PickupAddress, ord.PickupLat, ord.PickupLng =
				unpackListingDescriptionAndPickup(
					rawListingDescription,
					ord.PickupNearestTown,
					ord.PickupAddress,
					ord.PickupLat,
					ord.PickupLng,
				)
			if reviewID != nil && *reviewID != "" && reviewRating != nil {
				created := ord.CreatedAt
				if reviewCreatedAt != nil {
					created = *reviewCreatedAt
				}
				ord.Review = &domain.OrderReview{
					ID:        *reviewID,
					Rating:    *reviewRating,
					Comment:   reviewComment,
					CreatedAt: created,
				}
			}
			isBidOrder := ord.BidID != nil && *ord.BidID != ""
			deliveryStatusVal := ""
			if ord.DeliveryStatus != nil {
				deliveryStatusVal = *ord.DeliveryStatus
			}
			ord.Reference = "AGR-" + strings.ToUpper(ord.ID[:min(8, len(ord.ID))])
			if domain.IsDriverOwnedDeliveryStatus(deliveryStatusVal) {
				ord.NextAllowedStatus = ""
			} else {
				ord.NextAllowedStatus = domain.NextSellerOrderStatus(ord.Status, isBidOrder)
			}
			ord.CanUndoReadyForPickup = domain.CanUndoSellerReadyForPickup(ord.Status, deliveryStatusVal)
			if ord.Product == "" && harvestID != nil && *harvestID != "" {
				harvestRefs[len(result)] = *harvestID
				harvestIDs = append(harvestIDs, *harvestID)
			}
			result = append(result, ord)
		}
		if err := rows.Err(); err != nil {
			return mapBuyerDBError(err)
		}
		rows.Close()
		if len(harvestIDs) > 0 {
			if meta, err := loadHarvestMeta(ctx, tx, harvestIDs); err == nil {
				for idx, hid := range harvestRefs {
					if m, ok := meta[hid]; ok && m.Product != "" {
						result[idx].Product = m.Product
					}
				}
			}
		}
		if caps.orderStatusHistoryRead && len(result) > 0 {
			orderIDs := make([]string, 0, len(result))
			for _, ord := range result {
				orderIDs = append(orderIDs, ord.ID)
			}
			if historyByOrder, histErr := loadOrderStatusHistory(ctx, tx, orderIDs); histErr == nil {
				for i := range result {
					if events, ok := historyByOrder[result[i].ID]; ok {
						result[i].StatusHistory = events
					}
				}
			}
		}
		return nil
	})
	return result, err
}

func loadOrderStatusHistory(
	ctx context.Context,
	tx pgx.Tx,
	orderIDs []string,
) (map[string][]domain.OrderStatusHistoryEvent, error) {
	history := make(map[string][]domain.OrderStatusHistoryEvent)
	if len(orderIDs) == 0 {
		return history, nil
	}
	rows, err := tx.Query(ctx, `
		SELECT h.id::text, h.order_id::text, lower(coalesce(h.status, '')),
		  coalesce(h.note, ''), coalesce(h.actor_id::text, ''),
		  coalesce(actor.display_name, ''), h.recorded_at
		FROM market.harvest_order_status_history h
		LEFT JOIN identity.profiles actor ON actor.id = h.actor_id
		WHERE h.order_id = ANY($1::uuid[])
		ORDER BY h.recorded_at ASC, h.id ASC`,
		orderIDs,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var orderID string
		var ev domain.OrderStatusHistoryEvent
		if err := rows.Scan(
			&ev.ID, &orderID, &ev.Status, &ev.Note, &ev.ActorID, &ev.ActorName, &ev.RecordedAt,
		); err != nil {
			return nil, err
		}
		history[orderID] = append(history[orderID], ev)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return history, nil
}

func (r *SellerRepository) UpdateOrderStatus(
	ctx context.Context,
	sellerID,
	orderID,
	nextStatus,
	note string,
) (result domain.SellerOrder, err error) {
	err = r.withPrincipal(ctx, sellerID, func(tx pgx.Tx) error {
		if err := lockResource(ctx, tx, "market-order:"+orderID); err != nil {
			return mapBuyerDBError(err)
		}
		caps, err := resolveLocationCapabilities(ctx, r.pool, tx)
		if err != nil {
			return mapBuyerDBError(err)
		}
		var currentStatus string
		var sellerOwns bool
		var bidID *string
		var currentDeliveryStatus *string
		err = tx.QueryRow(ctx, `
			SELECT CASE
			    WHEN lower(coalesce(ord.status, 'pending')) = 'expired' THEN 'awaiting_payment'
			    ELSE lower(coalesce(ord.status, 'pending'))
			  END,
			  listing.seller_id = $2::uuid,
			  ord.bid_id::text,
			  delivery.delivery_status
			FROM market.harvest_orders ord
			JOIN market.market_listings listing ON listing.id = ord.listing_id
			LEFT JOIN LATERAL (
			  SELECT delivery_status
			  FROM logistics.deliveries
			  WHERE harvest_order_id = ord.id
			  ORDER BY requested_date DESC NULLS LAST, id DESC
			  LIMIT 1
			) delivery ON true
			WHERE ord.id = $1::uuid`,
			orderID, sellerID,
		).Scan(&currentStatus, &sellerOwns, &bidID, &currentDeliveryStatus)
		if err != nil {
			return mapBuyerDBError(err)
		}
		if !sellerOwns {
			return domain.ErrNotFound
		}
		isBidOrder := bidID != nil && *bidID != ""
		deliveryStatusVal := ""
		if currentDeliveryStatus != nil {
			deliveryStatusVal = *currentDeliveryStatus
		}
		if !domain.CanTransitionSellerOrderStatus(currentStatus, nextStatus, isBidOrder, deliveryStatusVal) {
			return domain.ErrConflict
		}
		resolvedNote, noteErr := domain.ResolveOrderStatusNote(currentStatus, nextStatus, note)
		if noteErr != nil {
			return noteErr
		}
		tag, err := tx.Exec(ctx, `
			UPDATE market.harvest_orders
			SET status = $2
			WHERE id = $1::uuid`,
			orderID, nextStatus)
		if err != nil {
			return mapBuyerDBError(err)
		}
		if tag.RowsAffected() == 0 {
			return domain.ErrConflict
		}

		if caps.orderStatusHistoryWrite {
			if _, histErr := tx.Exec(ctx, `
				INSERT INTO market.harvest_order_status_history (order_id, status, note, actor_id)
				VALUES ($1::uuid, $2, nullif($3, ''), $4::uuid)`,
				orderID, nextStatus, resolvedNote, sellerID,
			); histErr != nil {
				invalidateLocationCapabilitiesIfSchemaError(r.pool, histErr)
				return mapBuyerDBError(histErr)
			}
		}

		// Return updated order snapshot including delivery metadata.
		var harvestID *string
		var reviewID *string
		var reviewRating *int
		var reviewComment string
		var reviewCreatedAt *time.Time
		err = tx.QueryRow(ctx, `
			SELECT ord.id::text, ord.listing_id::text, listing.harvest_id::text, ord.bid_id::text,
			  ord.buyer_id::text, buyer.display_name, coalesce(buyer.contact_no, ''),
			  coalesce(nullif(btrim(listing.product_name), ''), ''),
			  coalesce(nullif(btrim(listing.location), ''), ''),
			  ord.quantity::float8,
			  coalesce((ord.total_amount / nullif(ord.quantity, 0))::float8, 0),
			  ord.total_amount::float8,
			  CASE
			    WHEN lower(coalesce(ord.status, 'pending')) = 'expired' THEN 'awaiting_payment'
			    ELSE lower(coalesce(ord.status, 'pending'))
			  END,
			  coalesce(ord.buyer_delivery_address, ''),
			  coalesce(ord.buyer_notes, ''),
			  ord.order_date, ord.hold_expires_at,
			  delivery.id::text, delivery.delivery_status, delivery.vehicle_type,
			  delivery.pickup_time, delivery.estimated_arrival_time,
			  rev.id::text, rev.rating, coalesce(rev.comment, ''), rev.created_at
			FROM market.harvest_orders ord
			JOIN market.market_listings listing ON listing.id = ord.listing_id
			JOIN identity.profiles buyer ON buyer.id = ord.buyer_id
			LEFT JOIN market.seller_reviews rev ON rev.order_id = ord.id
			LEFT JOIN LATERAL (
			  SELECT id, delivery_status, vehicle_type, pickup_time, estimated_arrival_time
			  FROM logistics.deliveries
			  WHERE harvest_order_id = ord.id
			  ORDER BY requested_date DESC NULLS LAST, id DESC
			  LIMIT 1
			) delivery ON true
			WHERE ord.id = $1::uuid`,
			orderID,
		).Scan(
			&result.ID, &result.ListingID, &harvestID, &result.BidID, &result.BuyerID,
			&result.BuyerName, &result.BuyerContact, &result.Product, &result.Location,
			&result.Quantity, &result.Price, &result.Total, &result.Status,
			&result.DeliveryAddress, &result.Notes, &result.CreatedAt, &result.HoldExpiresAt,
			&result.DeliveryID, &result.DeliveryStatus, &result.VehicleType,
			&result.PickupTime, &result.EstimatedArrival,
			&reviewID, &reviewRating, &reviewComment, &reviewCreatedAt,
		)
		if err != nil {
			return mapBuyerDBError(err)
		}
		if reviewID != nil && *reviewID != "" && reviewRating != nil {
			created := result.CreatedAt
			if reviewCreatedAt != nil {
				created = *reviewCreatedAt
			}
			result.Review = &domain.OrderReview{
				ID:        *reviewID,
				Rating:    *reviewRating,
				Comment:   reviewComment,
				CreatedAt: created,
			}
		}
		if result.Product == "" && harvestID != nil && *harvestID != "" {
			if meta, err := loadHarvestMeta(ctx, tx, []string{*harvestID}); err == nil {
				if m, ok := meta[*harvestID]; ok && m.Product != "" {
					result.Product = m.Product
				}
			}
		}
		result.Reference = "AGR-" + strings.ToUpper(result.ID[:min(8, len(result.ID))])
		resultDeliveryStatus := ""
		if result.DeliveryStatus != nil {
			resultDeliveryStatus = *result.DeliveryStatus
		}
		if domain.IsDriverOwnedDeliveryStatus(resultDeliveryStatus) {
			result.NextAllowedStatus = ""
		} else {
			result.NextAllowedStatus = domain.NextSellerOrderStatus(result.Status, result.BidID != nil && *result.BidID != "")
		}
		result.CanUndoReadyForPickup = domain.CanUndoSellerReadyForPickup(result.Status, resultDeliveryStatus)
		if caps.orderStatusHistoryRead {
			if historyByOrder, histErr := loadOrderStatusHistory(ctx, tx, []string{result.ID}); histErr == nil {
				result.StatusHistory = historyByOrder[result.ID]
			}
		}
		return nil
	})
	return result, err
}

func (r *SellerRepository) withReadPrincipal(
	ctx context.Context,
	userID string,
	operation func(pgx.Tx) error,
) error {
	return r.runTx(ctx, userID, pgx.TxOptions{AccessMode: pgx.ReadOnly}, operation)
}

func (r *SellerRepository) withPrincipal(
	ctx context.Context,
	userID string,
	operation func(pgx.Tx) error,
) error {
	return r.runTx(ctx, userID, pgx.TxOptions{}, operation)
}

func (r *SellerRepository) runTx(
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

func (r *SellerRepository) ListReviews(ctx context.Context, sellerID string) (result domain.SellerReviewsSummary, err error) {
	result.Items = make([]domain.SellerReviewItem, 0)
	err = r.withReadPrincipal(ctx, sellerID, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT rev.id::text,
			  rev.order_id::text,
			  coalesce(nullif(btrim(listing.product_name), ''), ''),
			  coalesce(reviewer.display_name, 'Buyer'),
			  coalesce(rev.rating, 0),
			  coalesce(rev.comment, ''),
			  coalesce(rev.created_at, ord.order_date, now())
			FROM market.seller_reviews rev
			JOIN market.harvest_orders ord ON ord.id = rev.order_id
			JOIN market.market_listings listing ON listing.id = ord.listing_id
			LEFT JOIN identity.profiles reviewer ON reviewer.id = rev.reviewer_id
			WHERE listing.seller_id = $1::uuid
			ORDER BY coalesce(rev.created_at, ord.order_date, now()) DESC, rev.id DESC`,
			sellerID,
		)
		if err != nil {
			return mapBuyerDBError(err)
		}
		defer rows.Close()
		var totalRating int64
		for rows.Next() {
			var item domain.SellerReviewItem
			if err := rows.Scan(
				&item.ID, &item.OrderID, &item.Product, &item.ReviewerName,
				&item.Rating, &item.Comment, &item.CreatedAt,
			); err != nil {
				return mapBuyerDBError(err)
			}
			totalRating += int64(item.Rating)
			result.Items = append(result.Items, item)
		}
		if err := rows.Err(); err != nil {
			return mapBuyerDBError(err)
		}
		result.TotalReviews = int64(len(result.Items))
		if result.TotalReviews > 0 {
			avg := float64(totalRating) / float64(result.TotalReviews)
			result.AverageRating = &avg
		}
		return nil
	})
	return result, err
}

var _ ports.SellerRepository = (*SellerRepository)(nil)
