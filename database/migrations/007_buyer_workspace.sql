-- REVIEW ONLY: apply through the approved migration process to an isolated
-- development/test database first. This migration is additive and is not run
-- automatically by the Go API.
begin;

do $$
begin
  if to_regrole('agritech_runtime') is null then
    raise exception 'agritech_runtime must exist before Buyer module grants are added';
  end if;
  if to_regclass('market.market_listings') is null
    or to_regclass('market.bids') is null
    or to_regclass('market.harvest_orders') is null
    or to_regclass('inventory.warehouses') is null
    or to_regclass('inventory.storage_bookings') is null
    or to_regclass('payment.transactions') is null
    or to_regclass('governance.demand_thresholds') is null then
    raise exception 'The initial AgriTech module schema must exist before Buyer migration 007';
  end if;
end
$$;

alter table crop_land.crop_profiles add column if not exists category text;
alter table market.market_listings add column if not exists description text;
alter table market.harvest_orders add column if not exists buyer_delivery_address text;
alter table market.harvest_orders add column if not exists buyer_notes text;
alter table market.harvest_orders add column if not exists hold_expires_at timestamptz;
alter table inventory.warehouses add column if not exists region text;
alter table inventory.warehouses add column if not exists address text;
alter table inventory.bay_profiles add column if not exists rate_per_kg_day numeric(12,2)
  check (rate_per_kg_day is null or rate_per_kg_day >= 0);
alter table inventory.bay_profiles add column if not exists storage_conditions text;

create index if not exists buyer_market_listings_public_idx
  on market.market_listings (listing_status, expiry_date);
create index if not exists buyer_market_listings_harvest_idx
  on market.market_listings (harvest_id);
create index if not exists buyer_bids_owner_status_idx
  on market.bids (buyer_id, bid_status, listing_id);
create index if not exists buyer_orders_owner_status_idx
  on market.harvest_orders (buyer_id, status, order_date desc);
create index if not exists buyer_storage_bookings_owner_idx
  on inventory.storage_bookings (requester_id, from_date, to_date);
create index if not exists buyer_transactions_payer_date_idx
  on payment.transactions (payer_id, timestamp desc);

insert into identity.permissions (code, description) values
  ('buyer.market.read', 'Browse published produce and seller summaries'),
  ('buyer.market.bid', 'Create and manage the buyer''s own bids'),
  ('buyer.orders.manage', 'Create and manage the buyer''s own orders and reviews'),
  ('buyer.storage.read', 'Browse storage and view the buyer''s storage records'),
  ('buyer.storage.manage', 'Request or cancel the buyer''s own storage bookings'),
  ('buyer.logistics.read', 'View delivery progress for the buyer''s own orders'),
  ('buyer.insights.read', 'View configured crop demand thresholds'),
  ('buyer.payment.read', 'View the buyer''s own payment records and receipts'),
  ('buyer.disputes.manage', 'Create and view disputes raised by the buyer'),
  ('seller.market.bids.manage', 'Review bids received for the seller''s listings')
on conflict (code) do nothing;

insert into identity.role_permissions (role_code, permission_code)
select mapping.role_code, mapping.permission_code
from (values
  ('buyer', 'buyer.market.read'),
  ('buyer', 'buyer.market.bid'),
  ('buyer', 'buyer.orders.manage'),
  ('buyer', 'buyer.storage.read'),
  ('buyer', 'buyer.storage.manage'),
  ('buyer', 'buyer.logistics.read'),
  ('buyer', 'buyer.insights.read'),
  ('buyer', 'buyer.payment.read'),
  ('buyer', 'buyer.disputes.manage'),
  ('seller', 'seller.market.bids.manage')
) as mapping(role_code, permission_code)
where exists (select 1 from identity.roles r where r.code = mapping.role_code)
on conflict (role_code, permission_code) do nothing;

grant usage on schema crop_land, market, logistics, inventory, governance, payment to agritech_runtime;

grant select on crop_land.harvests, crop_land.crops, crop_land.crop_profiles,
  crop_land.region_profiles to agritech_runtime;
grant select on market.market_listings, market.bids, market.harvest_orders,
  market.seller_reviews to agritech_runtime;
grant insert (listing_id, buyer_id, bid_amount, bid_qty, bid_status)
  on market.bids to agritech_runtime;
grant update (bid_amount, bid_qty, bid_status) on market.bids to agritech_runtime;
grant insert (listing_id, buyer_id, bid_id, demand_id, quantity, total_amount, status,
  buyer_delivery_address, buyer_notes, hold_expires_at)
  on market.harvest_orders to agritech_runtime;
grant update (status, hold_expires_at) on market.harvest_orders to agritech_runtime;
grant insert (order_id, reviewer_id, rating, comment) on market.seller_reviews to agritech_runtime;

grant select on inventory.warehouses, inventory.bay_profiles,
  inventory.storage_bookings, inventory.stock_movements to agritech_runtime;
grant insert (requester_id, warehouse_id, bay_id, requested_qty, allocated_qty,
  from_date, to_date, status) on inventory.storage_bookings to agritech_runtime;
grant update (status, deallocated_date) on inventory.storage_bookings to agritech_runtime;

grant select on logistics.deliveries, logistics.tracking_logs to agritech_runtime;
grant select on payment.transactions, payment.escrows, payment.refunds,
  payment.ledger_entries to agritech_runtime;
grant select (id, transaction_id, receipt_number, issued_at)
  on payment.receipts to agritech_runtime;
grant select (crop_type, region, threshold_qty, effective_from)
  on governance.demand_thresholds to agritech_runtime;
grant select (id, raised_by, assigned_to, subject_ref, raised_date,
  resolution_status, dispute_type, description) on governance.disputes to agritech_runtime;
grant insert (raised_by, subject_ref, dispute_type, description)
  on governance.disputes to agritech_runtime;

create or replace view market.buyer_bid_details
with (security_barrier = true) as
select bid.id, bid.listing_id, crop.crop_name as product, bid.bid_qty,
  bid.bid_amount, bid.bid_status, bid.bid_timestamp
from market.bids bid
join market.market_listings listing on listing.id = bid.listing_id
join crop_land.harvests harvest on harvest.id = listing.harvest_id
join crop_land.crops crop on crop.id = harvest.crop_id
where bid.buyer_id::text = current_setting('request.jwt.claim.sub', true);
revoke all on market.buyer_bid_details from public, anon, authenticated, service_role;
grant select on market.buyer_bid_details to agritech_runtime;

create or replace view market.buyer_order_details
with (security_barrier = true) as
select order_record.id, order_record.listing_id, order_record.bid_id,
  crop.crop_name as product, seller.display_name as seller_name,
  order_record.quantity, order_record.total_amount, order_record.status,
  order_record.buyer_delivery_address, order_record.buyer_notes,
  order_record.order_date, order_record.hold_expires_at
from market.harvest_orders order_record
join market.market_listings listing on listing.id = order_record.listing_id
join crop_land.harvests harvest on harvest.id = listing.harvest_id
join crop_land.crops crop on crop.id = harvest.crop_id
join identity.profiles seller on seller.id = listing.seller_id
where order_record.buyer_id::text = current_setting('request.jwt.claim.sub', true);
revoke all on market.buyer_order_details from public, anon, authenticated, service_role;
grant select on market.buyer_order_details to agritech_runtime;

create policy buyer_read_public_seller_profile on identity.profiles
  for select to agritech_runtime
  using (
    (exists (
        select 1 from identity.user_roles ur
        where ur.user_id::text = current_setting('request.jwt.claim.sub', true)
          and ur.role_code = 'buyer'
      )
      and exists (
        select 1 from market.market_listings listing
        where listing.seller_id = identity.profiles.id
          and lower(listing.listing_status) = 'published'
          and (listing.expiry_date is null or listing.expiry_date >= current_date)
      ))
    or exists (
      select 1 from market.market_listings listing
      where listing.seller_id = identity.profiles.id
        and (
          exists (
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
    )
  );

create policy buyer_read_published_listings on market.market_listings
  for select to agritech_runtime
  using (
    lower(listing_status) = 'published'
    and (expiry_date is null or expiry_date >= current_date)
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id::text = current_setting('request.jwt.claim.sub', true)
        and ur.role_code = 'buyer'
    )
  );
create policy seller_read_own_listings on market.market_listings
  for select to agritech_runtime
  using (
    seller_id::text = current_setting('request.jwt.claim.sub', true)
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id = market.market_listings.seller_id and ur.role_code = 'seller'
    )
  );

create policy buyer_read_listed_harvests on crop_land.harvests
  for select to agritech_runtime
  using (exists (
    select 1 from market.market_listings listing
    where listing.harvest_id = crop_land.harvests.id
      and lower(listing.listing_status) = 'published'
      and (listing.expiry_date is null or listing.expiry_date >= current_date)
  ) or exists (
    select 1 from market.market_listings listing
    where listing.harvest_id = crop_land.harvests.id
      and (
        exists (select 1 from market.bids bid where bid.listing_id = listing.id
          and bid.buyer_id::text = current_setting('request.jwt.claim.sub', true))
        or exists (select 1 from market.harvest_orders order_record
          where order_record.listing_id = listing.id
            and order_record.buyer_id::text = current_setting('request.jwt.claim.sub', true))
      )
  ));
create policy buyer_read_listed_crops on crop_land.crops
  for select to agritech_runtime
  using (exists (
    select 1 from crop_land.harvests harvest
    join market.market_listings listing on listing.harvest_id = harvest.id
    where harvest.crop_id = crop_land.crops.id
      and lower(listing.listing_status) = 'published'
      and (listing.expiry_date is null or listing.expiry_date >= current_date)
  ) or exists (
    select 1 from crop_land.harvests harvest
    join market.market_listings listing on listing.harvest_id = harvest.id
    where harvest.crop_id = crop_land.crops.id
      and (
        exists (select 1 from market.bids bid where bid.listing_id = listing.id
          and bid.buyer_id::text = current_setting('request.jwt.claim.sub', true))
        or exists (select 1 from market.harvest_orders order_record
          where order_record.listing_id = listing.id
            and order_record.buyer_id::text = current_setting('request.jwt.claim.sub', true))
      )
  ));
create policy buyer_read_crop_categories on crop_land.crop_profiles
  for select to agritech_runtime
  using (exists (
    select 1 from crop_land.crops crop
    join crop_land.harvests harvest on harvest.crop_id = crop.id
    join market.market_listings listing on listing.harvest_id = harvest.id
    where crop.crop_profile_id = crop_land.crop_profiles.id
      and lower(listing.listing_status) = 'published'
      and (listing.expiry_date is null or listing.expiry_date >= current_date)
  ) or exists (
    select 1 from crop_land.crops crop
    join crop_land.harvests harvest on harvest.crop_id = crop.id
    join market.market_listings listing on listing.harvest_id = harvest.id
    where crop.crop_profile_id = crop_land.crop_profiles.id
      and (
        exists (select 1 from market.bids bid where bid.listing_id = listing.id
          and bid.buyer_id::text = current_setting('request.jwt.claim.sub', true))
        or exists (select 1 from market.harvest_orders order_record
          where order_record.listing_id = listing.id
            and order_record.buyer_id::text = current_setting('request.jwt.claim.sub', true))
      )
  ));
create policy buyer_read_market_regions on crop_land.region_profiles
  for select to agritech_runtime
  using (exists (
    select 1 from crop_land.crop_profiles category
    join crop_land.crops crop on crop.crop_profile_id = category.id
    join crop_land.harvests harvest on harvest.crop_id = crop.id
    join market.market_listings listing on listing.harvest_id = harvest.id
    where category.region_id = crop_land.region_profiles.id
      and lower(listing.listing_status) = 'published'
      and (listing.expiry_date is null or listing.expiry_date >= current_date)
  ) or exists (
    select 1 from crop_land.crop_profiles category
    join crop_land.crops crop on crop.crop_profile_id = category.id
    join crop_land.harvests harvest on harvest.crop_id = crop.id
    join market.market_listings listing on listing.harvest_id = harvest.id
    where category.region_id = crop_land.region_profiles.id
      and (
        exists (select 1 from market.bids bid where bid.listing_id = listing.id
          and bid.buyer_id::text = current_setting('request.jwt.claim.sub', true))
        or exists (select 1 from market.harvest_orders order_record
          where order_record.listing_id = listing.id
            and order_record.buyer_id::text = current_setting('request.jwt.claim.sub', true))
      )
  ));

create policy buyer_read_own_bids on market.bids
  for select to agritech_runtime
  using (buyer_id::text = current_setting('request.jwt.claim.sub', true));
create policy seller_read_listing_bids on market.bids
  for select to agritech_runtime
  using (exists (
    select 1 from market.market_listings listing
    where listing.id = market.bids.listing_id
      and listing.seller_id::text = current_setting('request.jwt.claim.sub', true)
  ));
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
      where ur.user_id = market.bids.buyer_id and ur.role_code = 'buyer'
    )
  );
create policy parties_update_pending_bids on market.bids
  for update to agritech_runtime
  using (
    (buyer_id::text = current_setting('request.jwt.claim.sub', true)
      and lower(bid_status) = 'pending')
    or exists (
      select 1 from market.market_listings listing
      where listing.id = market.bids.listing_id
        and listing.seller_id::text = current_setting('request.jwt.claim.sub', true)
        and lower(market.bids.bid_status) = 'pending'
    )
  )
  with check (
    (buyer_id::text = current_setting('request.jwt.claim.sub', true)
      and lower(bid_status) in ('pending', 'withdrawn'))
    or exists (
      select 1 from market.market_listings listing
      where listing.id = market.bids.listing_id
        and listing.seller_id::text = current_setting('request.jwt.claim.sub', true)
        and lower(bid_status) in ('accepted', 'declined')
    )
  );

create policy buyer_read_own_orders on market.harvest_orders
  for select to agritech_runtime
  using (buyer_id::text = current_setting('request.jwt.claim.sub', true));
create policy seller_read_listing_orders on market.harvest_orders
  for select to agritech_runtime
  using (exists (
    select 1 from market.market_listings listing
    where listing.id = market.harvest_orders.listing_id
      and listing.seller_id::text = current_setting('request.jwt.claim.sub', true)
  ));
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
      where ur.user_id = market.harvest_orders.buyer_id and ur.role_code = 'buyer'
    )
  );
create policy buyer_cancel_unpaid_order_intent on market.harvest_orders
  for update to agritech_runtime
  using (
    buyer_id::text = current_setting('request.jwt.claim.sub', true)
    and lower(status) = 'awaiting_payment'
  )
  with check (
    buyer_id::text = current_setting('request.jwt.claim.sub', true)
    and lower(status) in ('awaiting_payment', 'cancelled')
  );

create policy buyer_read_own_reviews on market.seller_reviews
  for select to agritech_runtime
  using (reviewer_id::text = current_setting('request.jwt.claim.sub', true));
create policy buyer_create_review_for_delivered_order on market.seller_reviews
  for insert to agritech_runtime
  with check (
    reviewer_id::text = current_setting('request.jwt.claim.sub', true)
    and exists (
      select 1 from market.harvest_orders order_record
      where order_record.id = market.seller_reviews.order_id
        and order_record.buyer_id = market.seller_reviews.reviewer_id
        and lower(order_record.status) = 'delivered'
    )
  );

create or replace view market.buyer_seller_ratings
with (security_barrier = true) as
select listing.seller_id,
  count(review.id)::bigint as review_count,
  round(avg(review.rating)::numeric, 2) as average_rating
from market.seller_reviews review
join market.harvest_orders order_record on order_record.id = review.order_id
join market.market_listings listing on listing.id = order_record.listing_id
where lower(order_record.status) = 'delivered'
group by listing.seller_id;
revoke all on market.buyer_seller_ratings from public, anon, authenticated, service_role;
grant select on market.buyer_seller_ratings to agritech_runtime;

create or replace view market.buyer_price_history
with (security_barrier = true) as
select crop_type, coalesce(region, '') as region, fair_price,
  effective_from
from market.price_records
where fair_price is not null
  and effective_from is not null
  and effective_from <= statement_timestamp();
revoke all on market.buyer_price_history from public, anon, authenticated, service_role;
grant select on market.buyer_price_history to agritech_runtime;

create or replace function market.buyer_available_listing_quantity(p_listing_id uuid)
returns numeric
language plpgsql
security definer
set search_path = pg_catalog, market, identity, pg_temp
as $$
declare
  subject_id uuid;
  available_qty numeric;
begin
  subject_id := nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  if subject_id is null or not (
    exists (select 1 from identity.user_roles where user_id = subject_id and role_code = 'buyer')
    or exists (
      select 1 from identity.user_roles where user_id = subject_id and role_code = 'seller'
    )
  ) then
    raise exception using errcode = '42501', message = 'buyer role required';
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
      exists (select 1 from identity.user_roles where user_id = subject_id and role_code = 'buyer')
      or (
        listing.seller_id = subject_id
        and exists (select 1 from identity.user_roles where user_id = subject_id and role_code = 'seller')
      )
    )
    and lower(listing.listing_status) = 'published'
    and (listing.expiry_date is null or listing.expiry_date >= current_date);

  return available_qty;
end
$$;
revoke all on function market.buyer_available_listing_quantity(uuid)
  from public, anon, authenticated, service_role;
grant execute on function market.buyer_available_listing_quantity(uuid)
  to agritech_runtime;

create policy buyer_read_available_warehouses on inventory.warehouses
  for select to agritech_runtime
  using (
    availability is true and lower(verification_status) = 'verified'
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id::text = current_setting('request.jwt.claim.sub', true)
        and ur.role_code = 'buyer'
    )
  );
create policy warehouse_operator_read_own_warehouses on inventory.warehouses
  for select to agritech_runtime
  using (operator_id::text = current_setting('request.jwt.claim.sub', true));
create policy buyer_read_booked_warehouses on inventory.warehouses
  for select to agritech_runtime
  using (exists (
    select 1 from inventory.storage_bookings booking
    where booking.warehouse_id = inventory.warehouses.id
      and booking.requester_id::text = current_setting('request.jwt.claim.sub', true)
  ));
create policy buyer_read_available_bays on inventory.bay_profiles
  for select to agritech_runtime
  using (
    availability is true
    and exists (
      select 1 from inventory.warehouses warehouse
      where warehouse.id = inventory.bay_profiles.warehouse_id
        and warehouse.availability is true
        and lower(warehouse.verification_status) = 'verified'
    )
  );
create policy buyer_read_own_storage_bookings on inventory.storage_bookings
  for select to agritech_runtime
  using (requester_id::text = current_setting('request.jwt.claim.sub', true));
create policy buyer_create_storage_request on inventory.storage_bookings
  for insert to agritech_runtime
  with check (
    requester_id::text = current_setting('request.jwt.claim.sub', true)
    and coalesce(allocated_qty, 0) = 0
    and lower(status) = 'requested'
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id = inventory.storage_bookings.requester_id and ur.role_code = 'buyer'
    )
  );
create policy buyer_cancel_storage_request on inventory.storage_bookings
  for update to agritech_runtime
  using (
    requester_id::text = current_setting('request.jwt.claim.sub', true)
    and lower(status) = 'requested'
  )
  with check (
    requester_id::text = current_setting('request.jwt.claim.sub', true)
    and lower(status) in ('requested', 'cancelled')
  );
create policy buyer_read_own_stock_movements on inventory.stock_movements
  for select to agritech_runtime
  using (exists (
    select 1 from inventory.storage_bookings booking
    where booking.id = inventory.stock_movements.booking_id
      and booking.requester_id::text = current_setting('request.jwt.claim.sub', true)
  ));

create or replace function inventory.buyer_available_storage_capacity(
  p_warehouse_id uuid,
  p_bay_id uuid,
  p_from date,
  p_to date
)
returns numeric
language plpgsql
security definer
set search_path = pg_catalog, inventory, identity, pg_temp
as $$
declare
  subject_id uuid;
  available_qty numeric;
begin
  subject_id := nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  if subject_id is null or not exists (
    select 1 from identity.user_roles where user_id = subject_id and role_code = 'buyer'
  ) then
    raise exception using errcode = '42501', message = 'buyer role required';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception using errcode = '22023', message = 'invalid storage dates';
  end if;

  select greatest(0, bay.capacity - coalesce(sum(
      greatest(coalesce(booking.allocated_qty, 0), coalesce(booking.requested_qty, 0))
    ), 0))
    into available_qty
  from inventory.warehouses warehouse
  join inventory.bay_profiles bay on bay.warehouse_id = warehouse.id
  left join inventory.storage_bookings booking
    on booking.bay_id = bay.id
    and booking.from_date <= p_to
    and booking.to_date >= p_from
    and lower(booking.status) not in ('cancelled', 'rejected', 'expired', 'released')
  where warehouse.id = p_warehouse_id
    and bay.id = p_bay_id
    and warehouse.availability is true
    and lower(warehouse.verification_status) = 'verified'
    and bay.availability is true
  group by bay.capacity;
  return available_qty;
end
$$;
revoke all on function inventory.buyer_available_storage_capacity(uuid, uuid, date, date)
  from public, anon, authenticated, service_role;
grant execute on function inventory.buyer_available_storage_capacity(uuid, uuid, date, date)
  to agritech_runtime;

create policy buyer_read_own_deliveries on logistics.deliveries
  for select to agritech_runtime
  using (
    requester_id::text = current_setting('request.jwt.claim.sub', true)
    or exists (
      select 1 from market.harvest_orders order_record
      where order_record.id = logistics.deliveries.harvest_order_id
        and order_record.buyer_id::text = current_setting('request.jwt.claim.sub', true)
    )
  );
create policy buyer_read_own_tracking on logistics.tracking_logs
  for select to agritech_runtime
  using (exists (
    select 1 from logistics.deliveries delivery
    where delivery.id = logistics.tracking_logs.delivery_id
      and (
        delivery.requester_id::text = current_setting('request.jwt.claim.sub', true)
        or exists (
          select 1 from market.harvest_orders order_record
          where order_record.id = delivery.harvest_order_id
            and order_record.buyer_id::text = current_setting('request.jwt.claim.sub', true)
        )
      )
  ));

create policy buyer_read_own_transactions on payment.transactions
  for select to agritech_runtime
  using (
    payer_id::text = current_setting('request.jwt.claim.sub', true)
    or payee_id::text = current_setting('request.jwt.claim.sub', true)
  );
create policy buyer_read_own_escrows on payment.escrows
  for select to agritech_runtime
  using (exists (
    select 1 from payment.transactions transaction_record
    where transaction_record.id = payment.escrows.transaction_id
      and (
        transaction_record.payer_id::text = current_setting('request.jwt.claim.sub', true)
        or transaction_record.payee_id::text = current_setting('request.jwt.claim.sub', true)
      )
  ));
create policy buyer_read_own_receipts on payment.receipts
  for select to agritech_runtime
  using (exists (
    select 1 from payment.transactions transaction_record
    where transaction_record.id = payment.receipts.transaction_id
      and (
        transaction_record.payer_id::text = current_setting('request.jwt.claim.sub', true)
        or transaction_record.payee_id::text = current_setting('request.jwt.claim.sub', true)
      )
  ));
create policy buyer_read_own_refunds on payment.refunds
  for select to agritech_runtime
  using (
    requested_by::text = current_setting('request.jwt.claim.sub', true)
    or exists (
      select 1 from payment.transactions transaction_record
      where transaction_record.id = payment.refunds.transaction_id
        and transaction_record.payer_id::text = current_setting('request.jwt.claim.sub', true)
    )
  );
create policy buyer_read_own_ledger_entries on payment.ledger_entries
  for select to agritech_runtime
  using (exists (
    select 1 from payment.transactions transaction_record
    where transaction_record.id = payment.ledger_entries.transaction_id
      and (
        transaction_record.payer_id::text = current_setting('request.jwt.claim.sub', true)
        or transaction_record.payee_id::text = current_setting('request.jwt.claim.sub', true)
      )
  ));

create policy buyer_read_demand_thresholds on governance.demand_thresholds
  for select to agritech_runtime
  using (exists (
    select 1 from identity.user_roles ur
    where ur.user_id::text = current_setting('request.jwt.claim.sub', true)
      and ur.role_code = 'buyer'
  ));
create policy buyer_read_own_disputes on governance.disputes
  for select to agritech_runtime
  using (raised_by::text = current_setting('request.jwt.claim.sub', true));
create policy buyer_create_own_dispute on governance.disputes
  for insert to agritech_runtime
  with check (
    raised_by::text = current_setting('request.jwt.claim.sub', true)
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id = governance.disputes.raised_by and ur.role_code = 'buyer'
    )
  );

commit;
