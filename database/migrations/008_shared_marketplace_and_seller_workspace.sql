-- REVIEW ONLY: apply through the approved migration process to an isolated
-- development/test database first. This migration is additive and is not run
-- automatically by the Go API.
begin;

do $$
begin
  if to_regrole('agritech_runtime') is null then
    raise exception 'agritech_runtime must exist before migration 008 is applied';
  end if;
  if to_regclass('market.market_listings') is null
    or to_regclass('market.bids') is null
    or to_regclass('market.harvest_orders') is null
    or to_regclass('market.seller_reviews') is null
    or to_regclass('logistics.deliveries') is null
    or to_regclass('logistics.tracking_logs') is null
    or to_regclass('payment.transactions') is null then
    raise exception 'The initial AgriTech schema and Buyer migration 007 must exist before migration 008';
  end if;
end
$$;

-- Allow Seller-created direct listings alongside existing harvest-backed listings.
alter table market.market_listings alter column harvest_id drop not null;
alter table market.market_listings add column if not exists product_name text;
alter table market.market_listings add column if not exists category text;
alter table market.market_listings add column if not exists variety text;
alter table market.market_listings add column if not exists quality_grade text;
alter table market.market_listings add column if not exists location text;
alter table market.market_listings add column if not exists minimum_order_qty numeric
  check (minimum_order_qty is null or minimum_order_qty >= 0);
alter table market.market_listings add column if not exists harvest_date date;
alter table market.market_listings add column if not exists image_url text;
alter table market.market_listings add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'market_listings_product_source_check'
      and conrelid = 'market.market_listings'::regclass
  ) then
    alter table market.market_listings
      add constraint market_listings_product_source_check
      check (harvest_id is not null or nullif(btrim(product_name), '') is not null);
  end if;
end
$$;

alter table market.seller_reviews add column if not exists created_at timestamptz not null default now();

alter table logistics.deliveries add column if not exists pickup_address text;
alter table logistics.deliveries add column if not exists drop_address text;
alter table logistics.deliveries add column if not exists vehicle_type text;
alter table logistics.deliveries add column if not exists notes text;

create index if not exists seller_market_listings_owner_date_idx
  on market.market_listings (seller_id, listed_date desc);
create index if not exists market_listings_category_status_idx
  on market.market_listings (lower(listing_status), lower(category));
create index if not exists market_bids_listing_status_idx
  on market.bids (listing_id, bid_status, bid_timestamp desc);
create index if not exists market_orders_listing_date_idx
  on market.harvest_orders (listing_id, order_date desc);
create unique index if not exists market_seller_reviews_order_unique_idx
  on market.seller_reviews (order_id);

insert into identity.permissions (code, description) values
  ('seller.market.read', 'Browse published marketplace listings and seller summaries'),
  ('seller.market.listings.manage', 'Create, edit, publish, and remove the seller''s own listings'),
  ('seller.market.bids.manage', 'Review bids received for the seller''s listings'),
  ('seller.orders.manage', 'View and update dispatch progress for orders on the seller''s listings'),
  ('seller.logistics.manage', 'Request and update transport deliveries for the seller''s orders'),
  ('seller.payment.read', 'View the seller''s own payment records and receipts')
on conflict (code) do nothing;

insert into identity.role_permissions (role_code, permission_code)
select mapping.role_code, mapping.permission_code
from (values
  ('seller', 'seller.market.read'),
  ('seller', 'seller.market.listings.manage'),
  ('seller', 'seller.market.bids.manage'),
  ('seller', 'seller.orders.manage'),
  ('seller', 'seller.logistics.manage'),
  ('seller', 'seller.payment.read')
) as mapping(role_code, permission_code)
where exists (select 1 from identity.roles r where r.code = mapping.role_code)
on conflict (role_code, permission_code) do nothing;

-- Least-privilege runtime grants for Seller listing, dispatch, and logistics operations.
grant insert (
  seller_id, harvest_id, price_id, product_name, category, variety, quality_grade,
  description, location, quantity, minimum_order_qty, asking_price, expiry_date,
  harvest_date, image_url, listing_status
) on market.market_listings to agritech_runtime;
grant update (
  product_name, category, variety, quality_grade, description, location,
  quantity, minimum_order_qty, asking_price, expiry_date, harvest_date,
  image_url, listing_status, updated_at
) on market.market_listings to agritech_runtime;
grant delete on market.market_listings to agritech_runtime;

grant insert (
  requester_id, harvest_order_id, cargo_qty, delivery_status, pickup_time,
  estimated_arrival_time, pickup_address, drop_address, vehicle_type, notes
) on logistics.deliveries to agritech_runtime;
grant update (
  delivery_status, pickup_time, arrival_time, estimated_arrival_time,
  pickup_address, drop_address, vehicle_type, notes
) on logistics.deliveries to agritech_runtime;
grant insert (delivery_id, status_note) on logistics.tracking_logs to agritech_runtime;

-- Keep Buyer views compatible with both harvest-backed and direct Seller listings.
create or replace view market.buyer_bid_details
with (security_barrier = true) as
select bid.id, bid.listing_id,
  coalesce(nullif(btrim(listing.product_name), ''), crop.crop_name) as product,
  bid.bid_qty, bid.bid_amount, bid.bid_status, bid.bid_timestamp
from market.bids bid
join market.market_listings listing on listing.id = bid.listing_id
left join crop_land.harvests harvest on harvest.id = listing.harvest_id
left join crop_land.crops crop on crop.id = harvest.crop_id
where bid.buyer_id::text = current_setting('request.jwt.claim.sub', true);
revoke all on market.buyer_bid_details from public, anon, authenticated, service_role;
grant select on market.buyer_bid_details to agritech_runtime;

create or replace view market.buyer_order_details
with (security_barrier = true) as
select order_record.id, order_record.listing_id, order_record.bid_id,
  coalesce(nullif(btrim(listing.product_name), ''), crop.crop_name) as product,
  seller.display_name as seller_name,
  order_record.quantity, order_record.total_amount, order_record.status,
  order_record.buyer_delivery_address, order_record.buyer_notes,
  order_record.order_date, order_record.hold_expires_at
from market.harvest_orders order_record
join market.market_listings listing on listing.id = order_record.listing_id
left join crop_land.harvests harvest on harvest.id = listing.harvest_id
left join crop_land.crops crop on crop.id = harvest.crop_id
join identity.profiles seller on seller.id = listing.seller_id
where order_record.buyer_id::text = current_setting('request.jwt.claim.sub', true);
revoke all on market.buyer_order_details from public, anon, authenticated, service_role;
grant select on market.buyer_order_details to agritech_runtime;

-- Public-safe seller reviews view for shared Marketplace listing details.
create or replace view market.marketplace_seller_reviews
with (security_barrier = true) as
select review.id,
  listing.seller_id,
  review.order_id,
  coalesce(nullif(btrim(listing.product_name), ''), crop.crop_name) as product,
  reviewer.display_name as reviewer_name,
  review.rating,
  coalesce(review.comment, '') as comment,
  review.created_at
from market.seller_reviews review
join market.harvest_orders order_record on order_record.id = review.order_id
join market.market_listings listing on listing.id = order_record.listing_id
left join crop_land.harvests harvest on harvest.id = listing.harvest_id
left join crop_land.crops crop on crop.id = harvest.crop_id
join identity.profiles reviewer on reviewer.id = review.reviewer_id
where lower(order_record.status) = 'delivered'
  and exists (
    select 1 from identity.user_roles ur
    where ur.user_id::text = current_setting('request.jwt.claim.sub', true)
      and ur.role_code in ('buyer', 'seller')
  );
revoke all on market.marketplace_seller_reviews from public, anon, authenticated, service_role;
grant select on market.marketplace_seller_reviews to agritech_runtime;

-- Allow both Buyer and Seller roles to read live available quantity on published listings
-- and allow Sellers to inspect available quantity on their own listings regardless of status.
create or replace function market.buyer_available_listing_quantity(p_listing_id uuid)
returns numeric
language plpgsql
security definer
set search_path = pg_catalog, market, identity, pg_temp
as $$
declare
  subject_id uuid;
  is_buyer boolean;
  is_seller boolean;
  available_qty numeric;
begin
  subject_id := nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  if subject_id is null then
    raise exception using errcode = '42501', message = 'buyer or seller role required';
  end if;
  select exists (
      select 1 from identity.user_roles where user_id = subject_id and role_code = 'buyer'
    ),
    exists (
      select 1 from identity.user_roles where user_id = subject_id and role_code = 'seller'
    )
    into is_buyer, is_seller;
  if not (is_buyer or is_seller) then
    raise exception using errcode = '42501', message = 'buyer or seller role required';
  end if;

  select greatest(
      0,
      listing.quantity
        - coalesce((
          select sum(order_record.quantity)
          from market.harvest_orders order_record
          where order_record.listing_id = listing.id
            and lower(order_record.status) not in ('cancelled', 'rejected', 'refunded')
            and (
              lower(order_record.status) <> 'awaiting_payment'
              or order_record.hold_expires_at is null
              or order_record.hold_expires_at > statement_timestamp()
            )
        ), 0)
        - coalesce((
          select sum(bid.bid_qty)
          from market.bids bid
          where bid.listing_id = listing.id
            and lower(bid.bid_status) = 'accepted'
            and not exists (
              select 1 from market.harvest_orders order_record
              where order_record.bid_id = bid.id
            )
        ), 0)
    )
    into available_qty
  from market.market_listings listing
  where listing.id = p_listing_id
    and (
      (
        lower(listing.listing_status) = 'published'
        and (listing.expiry_date is null or listing.expiry_date >= current_date)
      )
      or (is_seller and listing.seller_id = subject_id)
    );

  return available_qty;
end
$$;
revoke all on function market.buyer_available_listing_quantity(uuid)
  from public, anon, authenticated, service_role;
grant execute on function market.buyer_available_listing_quantity(uuid)
  to agritech_runtime;

-- RLS policies for Shared Marketplace browsing by Sellers and Seller-owned management.
drop policy if exists seller_read_published_listings on market.market_listings;
create policy seller_read_published_listings on market.market_listings
  for select to agritech_runtime
  using (
    lower(listing_status) = 'published'
    and (expiry_date is null or expiry_date >= current_date)
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id::text = current_setting('request.jwt.claim.sub', true)
        and ur.role_code = 'seller'
    )
  );

drop policy if exists seller_create_own_listings on market.market_listings;
create policy seller_create_own_listings on market.market_listings
  for insert to agritech_runtime
  with check (
    seller_id::text = current_setting('request.jwt.claim.sub', true)
    and lower(listing_status) in ('draft', 'published', 'inactive', 'unavailable')
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id = market.market_listings.seller_id
        and ur.role_code = 'seller'
    )
  );

drop policy if exists seller_update_own_listings on market.market_listings;
create policy seller_update_own_listings on market.market_listings
  for update to agritech_runtime
  using (
    seller_id::text = current_setting('request.jwt.claim.sub', true)
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id = market.market_listings.seller_id
        and ur.role_code = 'seller'
    )
  )
  with check (
    seller_id::text = current_setting('request.jwt.claim.sub', true)
    and lower(listing_status) in ('draft', 'published', 'inactive', 'unavailable')
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id = market.market_listings.seller_id
        and ur.role_code = 'seller'
    )
  );

drop policy if exists seller_delete_own_listings on market.market_listings;
create policy seller_delete_own_listings on market.market_listings
  for delete to agritech_runtime
  using (
    seller_id::text = current_setting('request.jwt.claim.sub', true)
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id = market.market_listings.seller_id
        and ur.role_code = 'seller'
    )
  );

drop policy if exists seller_read_marketplace_and_counterparty_profiles on identity.profiles;
create policy seller_read_marketplace_and_counterparty_profiles on identity.profiles
  for select to agritech_runtime
  using (
    exists (
      select 1 from identity.user_roles ur
      where ur.user_id::text = current_setting('request.jwt.claim.sub', true)
        and ur.role_code = 'seller'
    )
    and (
      exists (
        select 1 from market.market_listings listing
        where listing.seller_id = identity.profiles.id
          and lower(listing.listing_status) = 'published'
          and (listing.expiry_date is null or listing.expiry_date >= current_date)
      )
      or exists (
        select 1 from market.bids bid
        join market.market_listings listing on listing.id = bid.listing_id
        where bid.buyer_id = identity.profiles.id
          and listing.seller_id::text = current_setting('request.jwt.claim.sub', true)
      )
      or exists (
        select 1 from market.harvest_orders order_record
        join market.market_listings listing on listing.id = order_record.listing_id
        where order_record.buyer_id = identity.profiles.id
          and listing.seller_id::text = current_setting('request.jwt.claim.sub', true)
      )
    )
  );

drop policy if exists seller_update_listing_order_dispatch on market.harvest_orders;
create policy seller_update_listing_order_dispatch on market.harvest_orders
  for update to agritech_runtime
  using (
    exists (
      select 1 from market.market_listings listing
      where listing.id = market.harvest_orders.listing_id
        and listing.seller_id::text = current_setting('request.jwt.claim.sub', true)
    )
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id::text = current_setting('request.jwt.claim.sub', true)
        and ur.role_code = 'seller'
    )
    and lower(status) not in ('cancelled', 'rejected', 'refunded', 'delivered')
  )
  with check (
    exists (
      select 1 from market.market_listings listing
      where listing.id = market.harvest_orders.listing_id
        and listing.seller_id::text = current_setting('request.jwt.claim.sub', true)
    )
    and lower(status) in ('ready_for_dispatch', 'in_transit', 'delivered')
  );

drop policy if exists seller_read_own_listing_reviews on market.seller_reviews;
create policy seller_read_own_listing_reviews on market.seller_reviews
  for select to agritech_runtime
  using (exists (
    select 1 from market.harvest_orders order_record
    join market.market_listings listing on listing.id = order_record.listing_id
    where order_record.id = market.seller_reviews.order_id
      and listing.seller_id::text = current_setting('request.jwt.claim.sub', true)
  ));

drop policy if exists seller_read_listing_deliveries on logistics.deliveries;
create policy seller_read_listing_deliveries on logistics.deliveries
  for select to agritech_runtime
  using (
    requester_id::text = current_setting('request.jwt.claim.sub', true)
    or exists (
      select 1 from market.harvest_orders order_record
      join market.market_listings listing on listing.id = order_record.listing_id
      where order_record.id = logistics.deliveries.harvest_order_id
        and listing.seller_id::text = current_setting('request.jwt.claim.sub', true)
    )
  );

drop policy if exists seller_create_listing_delivery on logistics.deliveries;
create policy seller_create_listing_delivery on logistics.deliveries
  for insert to agritech_runtime
  with check (
    requester_id::text = current_setting('request.jwt.claim.sub', true)
    and lower(delivery_status) = 'requested'
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id = logistics.deliveries.requester_id
        and ur.role_code = 'seller'
    )
    and exists (
      select 1 from market.harvest_orders order_record
      join market.market_listings listing on listing.id = order_record.listing_id
      where order_record.id = logistics.deliveries.harvest_order_id
        and listing.seller_id = logistics.deliveries.requester_id
    )
  );

drop policy if exists seller_update_listing_delivery on logistics.deliveries;
create policy seller_update_listing_delivery on logistics.deliveries
  for update to agritech_runtime
  using (
    exists (
      select 1 from market.harvest_orders order_record
      join market.market_listings listing on listing.id = order_record.listing_id
      where order_record.id = logistics.deliveries.harvest_order_id
        and listing.seller_id::text = current_setting('request.jwt.claim.sub', true)
    )
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id::text = current_setting('request.jwt.claim.sub', true)
        and ur.role_code = 'seller'
    )
  )
  with check (
    lower(delivery_status) in ('requested', 'assigned', 'in_transit', 'delivered')
  );

drop policy if exists seller_read_listing_tracking on logistics.tracking_logs;
create policy seller_read_listing_tracking on logistics.tracking_logs
  for select to agritech_runtime
  using (exists (
    select 1 from logistics.deliveries delivery
    join market.harvest_orders order_record on order_record.id = delivery.harvest_order_id
    join market.market_listings listing on listing.id = order_record.listing_id
    where delivery.id = logistics.tracking_logs.delivery_id
      and listing.seller_id::text = current_setting('request.jwt.claim.sub', true)
  ));

drop policy if exists seller_create_listing_tracking on logistics.tracking_logs;
create policy seller_create_listing_tracking on logistics.tracking_logs
  for insert to agritech_runtime
  with check (
    exists (
      select 1 from identity.user_roles ur
      where ur.user_id::text = current_setting('request.jwt.claim.sub', true)
        and ur.role_code = 'seller'
    )
    and exists (
      select 1 from logistics.deliveries delivery
      join market.harvest_orders order_record on order_record.id = delivery.harvest_order_id
      join market.market_listings listing on listing.id = order_record.listing_id
      where delivery.id = logistics.tracking_logs.delivery_id
        and listing.seller_id::text = current_setting('request.jwt.claim.sub', true)
    )
  );

commit;
