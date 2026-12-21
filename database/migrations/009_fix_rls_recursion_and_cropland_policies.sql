-- REVIEW ONLY: apply through the approved migration process to an isolated
-- development/test database first. This migration is additive and idempotent
-- and is not executed automatically by the Go API.
--
-- Fixes two confirmed live PostgreSQL RLS issues without disabling RLS:
-- 1. SQLSTATE 42P17 infinite recursion between inventory.warehouses
--    (buyer_read_booked_warehouses) and inventory.storage_bookings
--    (agritech_runtime_operator_select_bookings).
-- 2. Exponential 4-level RLS policy planner expansion across
--    crop_land.{harvests, crops, crop_profiles, region_profiles}
--    when joined from market.market_listings.
begin;

do $$
begin
  if to_regrole('agritech_runtime') is null then
    raise exception 'agritech_runtime must exist before migration 009 is applied';
  end if;
  if to_regclass('inventory.warehouses') is null
    or to_regclass('inventory.storage_bookings') is null
    or to_regclass('crop_land.harvests') is null
    or to_regclass('crop_land.crops') is null
    or to_regclass('crop_land.crop_profiles') is null
    or to_regclass('crop_land.region_profiles') is null
    or to_regclass('market.market_listings') is null then
    raise exception 'Base schema and migrations 007/008 must exist before migration 009';
  end if;
end
$$;

-- 1. Break the warehouses <-> storage_bookings RLS recursion cycle (SQLSTATE 42P17)
--    without modifying the warehouse operator policy on inventory.storage_bookings.
create or replace function inventory.buyer_has_warehouse_booking(p_warehouse_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, inventory, pg_temp
as $$
  select exists (
    select 1
    from inventory.storage_bookings booking
    where booking.warehouse_id = p_warehouse_id
      and booking.requester_id::text = current_setting('request.jwt.claim.sub', true)
  );
$$;
revoke all on function inventory.buyer_has_warehouse_booking(uuid)
  from public, anon, authenticated, service_role;
grant execute on function inventory.buyer_has_warehouse_booking(uuid)
  to agritech_runtime;

drop policy if exists buyer_read_booked_warehouses on inventory.warehouses;
create policy buyer_read_booked_warehouses on inventory.warehouses
  for select to agritech_runtime
  using (inventory.buyer_has_warehouse_booking(id));

-- 2. Replace nested 4-level crop_land RLS subqueries with O(1)-depth
--    SECURITY DEFINER visibility predicates so PostgreSQL never explodes
--    during planning when joining market_listings -> harvests -> crops ->
--    crop_profiles -> region_profiles.
create or replace function crop_land.can_read_listed_harvest(p_harvest_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, market, pg_temp
as $$
  select exists (
    select 1
    from market.market_listings listing
    where listing.harvest_id = p_harvest_id
      and (
        (
          lower(listing.listing_status) = 'published'
          and (listing.expiry_date is null or listing.expiry_date >= current_date)
        )
        or listing.seller_id::text = current_setting('request.jwt.claim.sub', true)
        or exists (
          select 1 from market.bids bid
          where bid.listing_id = listing.id
            and bid.buyer_id::text = current_setting('request.jwt.claim.sub', true)
        )
        or exists (
          select 1 from market.harvest_orders order_record
          where order_record.listing_id = listing.id
            and order_record.buyer_id::text = current_setting('request.jwt.claim.sub', true)
        )
      )
  );
$$;
revoke all on function crop_land.can_read_listed_harvest(uuid)
  from public, anon, authenticated, service_role;
grant execute on function crop_land.can_read_listed_harvest(uuid)
  to agritech_runtime;

create or replace function crop_land.can_read_listed_crop(p_crop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, crop_land, market, pg_temp
as $$
  select exists (
    select 1
    from crop_land.harvests harvest
    where harvest.crop_id = p_crop_id
      and crop_land.can_read_listed_harvest(harvest.id)
  );
$$;
revoke all on function crop_land.can_read_listed_crop(uuid)
  from public, anon, authenticated, service_role;
grant execute on function crop_land.can_read_listed_crop(uuid)
  to agritech_runtime;

create or replace function crop_land.can_read_listed_crop_profile(p_crop_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, crop_land, market, pg_temp
as $$
  select exists (
    select 1
    from crop_land.crops crop
    join crop_land.harvests harvest on harvest.crop_id = crop.id
    where crop.crop_profile_id = p_crop_profile_id
      and crop_land.can_read_listed_harvest(harvest.id)
  );
$$;
revoke all on function crop_land.can_read_listed_crop_profile(uuid)
  from public, anon, authenticated, service_role;
grant execute on function crop_land.can_read_listed_crop_profile(uuid)
  to agritech_runtime;

create or replace function crop_land.can_read_listed_region(p_region_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, crop_land, market, pg_temp
as $$
  select exists (
    select 1
    from crop_land.crop_profiles profile
    join crop_land.crops crop on crop.crop_profile_id = profile.id
    join crop_land.harvests harvest on harvest.crop_id = crop.id
    where profile.region_id = p_region_id
      and crop_land.can_read_listed_harvest(harvest.id)
  );
$$;
revoke all on function crop_land.can_read_listed_region(uuid)
  from public, anon, authenticated, service_role;
grant execute on function crop_land.can_read_listed_region(uuid)
  to agritech_runtime;

drop policy if exists buyer_read_listed_harvests on crop_land.harvests;
create policy buyer_read_listed_harvests on crop_land.harvests
  for select to agritech_runtime
  using (crop_land.can_read_listed_harvest(id));

drop policy if exists buyer_read_listed_crops on crop_land.crops;
create policy buyer_read_listed_crops on crop_land.crops
  for select to agritech_runtime
  using (crop_land.can_read_listed_crop(id));

drop policy if exists buyer_read_crop_categories on crop_land.crop_profiles;
create policy buyer_read_crop_categories on crop_land.crop_profiles
  for select to agritech_runtime
  using (crop_land.can_read_listed_crop_profile(id));

drop policy if exists buyer_read_market_regions on crop_land.region_profiles;
create policy buyer_read_market_regions on crop_land.region_profiles
  for select to agritech_runtime
  using (crop_land.can_read_listed_region(id));

commit;
