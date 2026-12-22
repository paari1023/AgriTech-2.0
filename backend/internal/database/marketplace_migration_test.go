package database

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSharedMarketplaceMigration008EnforcesLeastPrivilegeAndRLS(t *testing.T) {
	path := filepath.Join("..", "..", "..", "database", "migrations", "008_shared_marketplace_and_seller_workspace.sql")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	sql := normalizeMarketplaceSQL(string(raw))

	for _, required := range []string{
		"alter table market.market_listings alter column harvest_id drop not null",
		"market_listings_product_source_check",
		"'seller.market.read'",
		"'seller.market.listings.manage'",
		"'seller.orders.manage'",
		"'seller.logistics.manage'",
		"'seller.payment.read'",
		"create or replace view market.buyer_bid_details with (security_barrier = true)",
		"create or replace view market.buyer_order_details with (security_barrier = true)",
		"create or replace view market.marketplace_seller_reviews with (security_barrier = true)",
		"create or replace function market.buyer_available_listing_quantity(p_listing_id uuid)",
		"set search_path = pg_catalog, market, identity, pg_temp",
		"create policy seller_read_published_listings on market.market_listings",
		"create policy seller_create_own_listings on market.market_listings",
		"create policy seller_update_own_listings on market.market_listings",
		"create policy seller_delete_own_listings on market.market_listings",
		"create policy seller_update_listing_order_dispatch on market.harvest_orders",
		"create policy seller_create_listing_delivery on logistics.deliveries",
		"create policy seller_create_listing_tracking on logistics.tracking_logs",
	} {
		if !strings.Contains(sql, required) {
			t.Errorf("migration 008 is missing required security/schema element %q", required)
		}
	}

	for _, unsafe := range []string{
		"grant all on all tables",
		"disable row level security",
		"bypassrls",
	} {
		if strings.Contains(sql, unsafe) {
			t.Errorf("migration 008 contains unsafe statement %q", unsafe)
		}
	}
}

func TestRLSRecursionAndCropLandMigration009EnforcesSecurity(t *testing.T) {
	path := filepath.Join("..", "..", "..", "database", "migrations", "009_fix_rls_recursion_and_cropland_policies.sql")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	sql := normalizeMarketplaceSQL(string(raw))

	for _, required := range []string{
		"create or replace function inventory.buyer_has_warehouse_booking(p_warehouse_id uuid)",
		"set search_path = pg_catalog, inventory, pg_temp",
		"create policy buyer_read_booked_warehouses on inventory.warehouses",
		"inventory.buyer_has_warehouse_booking(id)",
		"create or replace function crop_land.can_read_listed_harvest(p_harvest_id uuid)",
		"create or replace function crop_land.can_read_listed_crop(p_crop_id uuid)",
		"create or replace function crop_land.can_read_listed_crop_profile(p_crop_profile_id uuid)",
		"create or replace function crop_land.can_read_listed_region(p_region_id uuid)",
		"create policy buyer_read_listed_harvests on crop_land.harvests",
		"create policy buyer_read_listed_crops on crop_land.crops",
		"create policy buyer_read_crop_categories on crop_land.crop_profiles",
		"create policy buyer_read_market_regions on crop_land.region_profiles",
	} {
		if !strings.Contains(sql, required) {
			t.Errorf("migration 009 is missing required security/schema element %q", required)
		}
	}

	for _, unsafe := range []string{
		"grant all on all tables",
		"disable row level security",
		"bypassrls",
	} {
		if strings.Contains(sql, unsafe) {
			t.Errorf("migration 009 contains unsafe statement %q", unsafe)
		}
	}
}
func normalizeMarketplaceSQL(raw string) string {
	return strings.Join(strings.Fields(strings.ToLower(raw)), " ")
}
