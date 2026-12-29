-- REVIEW ONLY: apply through the approved migration process to an isolated
-- development/test database first. This migration is additive and is not run
-- automatically by the Go API.
--
-- 019_market_orders_locations_and_transport_ownership.sql
-- Adds structured nearest-town + map coordinate fields for seller pickup locations
-- and buyer delivery locations, plus order status history for visual order tracking
-- and buyer transport request permission grants.
begin;

do $$
begin
  if to_regrole('agritech_runtime') is null then
    raise exception 'agritech_runtime must exist before migration 019 is applied';
  end if;
  if to_regclass('market.market_listings') is null
    or to_regclass('market.harvest_orders') is null then
    raise exception 'market.market_listings and market.harvest_orders must exist before migration 019 is applied';
  end if;
end
$$;

-- 1. Pickup location fields on product listings
alter table market.market_listings
  add column if not exists nearest_town text,
  add column if not exists pickup_address text,
  add column if not exists pickup_lat double precision,
  add column if not exists pickup_lng double precision;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'market_listings_pickup_lat_range'
      and conrelid = 'market.market_listings'::regclass
  ) then
    alter table market.market_listings
      add constraint market_listings_pickup_lat_range
        check (pickup_lat is null or (pickup_lat between -90 and 90));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'market_listings_pickup_lng_range'
      and conrelid = 'market.market_listings'::regclass
  ) then
    alter table market.market_listings
      add constraint market_listings_pickup_lng_range
        check (pickup_lng is null or (pickup_lng between -180 and 180));
  end if;
end
$$;

grant select (nearest_town, pickup_address, pickup_lat, pickup_lng)
  on market.market_listings to agritech_runtime;
grant insert (nearest_town, pickup_address, pickup_lat, pickup_lng)
  on market.market_listings to agritech_runtime;
grant update (nearest_town, pickup_address, pickup_lat, pickup_lng)
  on market.market_listings to agritech_runtime;

-- 2. Delivery location fields on harvest orders
alter table market.harvest_orders
  add column if not exists delivery_nearest_town text,
  add column if not exists delivery_lat double precision,
  add column if not exists delivery_lng double precision;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'harvest_orders_delivery_lat_range'
      and conrelid = 'market.harvest_orders'::regclass
  ) then
    alter table market.harvest_orders
      add constraint harvest_orders_delivery_lat_range
        check (delivery_lat is null or (delivery_lat between -90 and 90));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'harvest_orders_delivery_lng_range'
      and conrelid = 'market.harvest_orders'::regclass
  ) then
    alter table market.harvest_orders
      add constraint harvest_orders_delivery_lng_range
        check (delivery_lng is null or (delivery_lng between -180 and 180));
  end if;
end
$$;

grant select (delivery_nearest_town, delivery_lat, delivery_lng)
  on market.harvest_orders to agritech_runtime;
grant insert (delivery_nearest_town, delivery_lat, delivery_lng)
  on market.harvest_orders to agritech_runtime;

-- 3. Order status history table for visual order tracking timeline
create table if not exists market.harvest_order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references market.harvest_orders(id) on delete cascade,
  status text not null,
  note text,
  actor_id uuid references identity.profiles(id),
  recorded_at timestamptz not null default now()
);

create index if not exists harvest_order_status_history_order_id_idx
  on market.harvest_order_status_history (order_id, recorded_at asc);

alter table market.harvest_order_status_history enable row level security;

revoke all on market.harvest_order_status_history from public, anon, authenticated, service_role;
grant select (id, order_id, status, note, actor_id, recorded_at)
  on market.harvest_order_status_history to agritech_runtime;
grant insert (order_id, status, note, actor_id)
  on market.harvest_order_status_history to agritech_runtime;

drop policy if exists harvest_order_status_history_select_participant on market.harvest_order_status_history;
create policy harvest_order_status_history_select_participant
  on market.harvest_order_status_history
  for select to agritech_runtime
  using (
    exists (
      select 1
      from market.harvest_orders o
      join market.market_listings l on l.id = o.listing_id
      where o.id = market.harvest_order_status_history.order_id
        and (
          o.buyer_id::text = current_setting('request.jwt.claim.sub', true)
          or l.seller_id::text = current_setting('request.jwt.claim.sub', true)
        )
    )
  );

drop policy if exists harvest_order_status_history_insert_participant on market.harvest_order_status_history;
create policy harvest_order_status_history_insert_participant
  on market.harvest_order_status_history
  for insert to agritech_runtime
  with check (
    (actor_id is null or actor_id::text = current_setting('request.jwt.claim.sub', true))
    and exists (
      select 1
      from market.harvest_orders o
      join market.market_listings l on l.id = o.listing_id
      where o.id = market.harvest_order_status_history.order_id
        and (
          o.buyer_id::text = current_setting('request.jwt.claim.sub', true)
          or l.seller_id::text = current_setting('request.jwt.claim.sub', true)
        )
    )
  );

-- 4. Grant buyer permission to manage their own transport requests
insert into identity.permissions (code, description)
values ('buyer.logistics.manage', 'Allow buyers to request transport for their own orders')
on conflict (code) do nothing;

insert into identity.role_permissions (role_code, permission_code)
select 'buyer', 'buyer.logistics.manage'
where exists (select 1 from identity.roles r where r.code = 'buyer')
on conflict (role_code, permission_code) do nothing;

-- 5. Allow sellers to bid on and purchase OTHER sellers' published listings
-- while strictly preserving own-listing exclusion (listing.seller_id <> buyer_id).
drop policy if exists buyer_create_own_bids on market.bids;
create policy buyer_create_own_bids on market.bids
  for insert to agritech_runtime
  with check (
    buyer_id::text = current_setting('request.jwt.claim.sub', true)
    and lower(bid_status) = 'pending'
    and exists (
      select 1 from market.market_listings listing
      where listing.id = market.bids.listing_id
        and lower(listing.listing_status) = 'published'
        and listing.seller_id <> market.bids.buyer_id
    )
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id = market.bids.buyer_id and ur.role_code in ('buyer', 'seller')
    )
  );

drop policy if exists buyer_create_own_order_intents on market.harvest_orders;
create policy buyer_create_own_order_intents on market.harvest_orders
  for insert to agritech_runtime
  with check (
    buyer_id::text = current_setting('request.jwt.claim.sub', true)
    and lower(status) = 'awaiting_payment'
    and (hold_expires_at is null or hold_expires_at > statement_timestamp())
    and exists (
      select 1 from market.market_listings listing
      where listing.id = market.harvest_orders.listing_id
        and lower(listing.listing_status) = 'published'
        and listing.seller_id <> market.harvest_orders.buyer_id
    )
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id = market.harvest_orders.buyer_id and ur.role_code in ('buyer', 'seller')
    )
  );

commit;
