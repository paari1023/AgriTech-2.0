-- REVIEW ONLY: apply through the approved migration process to an isolated
-- development/test database first. This migration is additive and is not run
-- automatically by the Go API.
--
-- 022_seller_order_timeline_stages.sql
-- Implements role-owned Order Progress Timeline stages:
--   - Order Placed / Order Confirmed: buyer placement (direct auto-confirmed) / seller accept (bid)
--   - Processing / Ready for Pickup (ready_for_dispatch): Seller-owned
--   - Dispatched / In Transit / Delivered: Driver-owned via logistics RPCs
--   - Reviewed: marked when Customer submits a review (stored in market.seller_reviews)
begin;

do $$
begin
  if to_regrole('agritech_runtime') is null then
    raise exception 'agritech_runtime must exist before migration 022 is applied';
  end if;
  if to_regclass('market.harvest_orders') is null
    or to_regclass('market.market_listings') is null
    or to_regclass('market.seller_reviews') is null
    or to_regclass('logistics.deliveries') is null then
    raise exception 'market.harvest_orders, market.market_listings, market.seller_reviews, and logistics.deliveries must exist before migration 022 is applied';
  end if;
end
$$;

-- 1. Restrict Seller order status RLS updates strictly to Seller-owned stages.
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
    and lower(status) not in (
      'cancelled',
      'rejected',
      'refunded',
      'ready_for_dispatch',
      'dispatched',
      'in_transit',
      'delivered',
      'completed',
      'closed'
    )
  )
  with check (
    exists (
      select 1 from market.market_listings listing
      where listing.id = market.harvest_orders.listing_id
        and listing.seller_id::text = current_setting('request.jwt.claim.sub', true)
    )
    and lower(status) in ('confirmed', 'processing', 'ready_for_dispatch')
  );

-- 2. Sync Driver acceptance -> market.harvest_orders 'dispatched' (+ history if migration 019 applied).
create or replace function logistics.accept_driver_offer(p_delivery_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_driver_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  v_existing logistics.deliveries%rowtype;
begin
  if v_driver_id is null or not logistics.is_active_driver(v_driver_id) then
    raise exception 'Active driver role is required.' using errcode = '42501';
  end if;

  if p_delivery_id is null then
    raise exception 'Delivery ID is required.' using errcode = '22023';
  end if;

  insert into identity.driver_profiles (user_id)
  values (v_driver_id)
  on conflict (user_id) do nothing;

  select * into v_existing
  from logistics.deliveries
  where id = p_delivery_id
  for update;

  if not found then
    raise exception 'Delivery offer not found.' using errcode = 'P0002';
  end if;

  if v_existing.driver_id is not null or v_existing.delivery_status <> 'requested' then
    raise exception 'This transport offer is no longer available.' using errcode = 'AG101';
  end if;

  if v_existing.offer_expires_at is not null and v_existing.offer_expires_at <= pg_catalog.now() then
    raise exception 'This transport offer has expired.' using errcode = 'AG101';
  end if;

  if exists (
    select 1
    from logistics.route_deliveries rd
    join logistics.optimized_routes r on r.id = rd.route_id
    where rd.delivery_id = p_delivery_id
      and (
        (r.driver_id is not null and r.driver_id <> v_driver_id)
        or r.route_status = 'cancelled'
      )
  ) then
    raise exception 'This transport offer is already linked to another or cancelled route.' using errcode = 'AG101';
  end if;

  if exists (
    select 1
    from logistics.driver_job_declines
    where delivery_id = p_delivery_id and driver_id = v_driver_id
  ) then
    raise exception 'This transport offer was previously declined.' using errcode = 'AG101';
  end if;

  update logistics.deliveries
  set driver_id = v_driver_id,
      delivery_status = 'assigned',
      assigned_date = pg_catalog.now()
  where id = p_delivery_id;

  if v_existing.harvest_order_id is not null then
    update market.harvest_orders
    set status = 'dispatched'
    where id = v_existing.harvest_order_id
      and lower(status) not in ('cancelled', 'rejected', 'refunded', 'delivered', 'completed');

    if to_regclass('market.harvest_order_status_history') is not null then
      insert into market.harvest_order_status_history (order_id, status, note, actor_id)
      values (
        v_existing.harvest_order_id,
        'dispatched',
        'Driver accepted transport and order was dispatched.',
        v_driver_id
      );
    end if;
  end if;

  return p_delivery_id;
end;
$$;

revoke all on function logistics.accept_driver_offer(uuid)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function logistics.accept_driver_offer(uuid) to agritech_runtime;

-- 3. Sync Driver transit/completion -> market.harvest_orders 'in_transit' / 'delivered' (+ history).
create or replace function logistics.update_driver_delivery_status(
  p_delivery_id uuid,
  p_next_status text,
  p_received_qty numeric default null,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_driver_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  v_existing logistics.deliveries%rowtype;
  v_route_id uuid;
  v_remaining int;
begin
  if v_driver_id is null or not logistics.is_active_driver(v_driver_id) then
    raise exception 'Active driver role is required.' using errcode = '42501';
  end if;

  if p_delivery_id is null then
    raise exception 'Delivery ID is required.' using errcode = '22023';
  end if;

  if p_next_status not in ('in_transit', 'arrived', 'completed') then
    raise exception 'Unsupported delivery status transition.' using errcode = 'AG102';
  end if;

  if p_received_qty is not null and p_received_qty <= 0 then
    raise exception 'Received quantity must be greater than zero.' using errcode = '22023';
  end if;

  select * into v_existing
  from logistics.deliveries
  where id = p_delivery_id
  for update;

  if not found then
    raise exception 'Delivery not found.' using errcode = 'P0002';
  end if;

  if v_existing.driver_id is distinct from v_driver_id then
    raise exception 'You are not assigned to this delivery.' using errcode = '42501';
  end if;

  if not (
    (v_existing.delivery_status = 'assigned' and p_next_status = 'in_transit')
    or (v_existing.delivery_status = 'in_transit' and p_next_status in ('arrived', 'completed'))
    or (v_existing.delivery_status = 'arrived' and p_next_status = 'completed')
  ) then
    raise exception 'Invalid delivery status transition from % to %.', v_existing.delivery_status, p_next_status
      using errcode = 'AG102';
  end if;

  update logistics.deliveries
  set delivery_status = p_next_status,
      pickup_time = case
        when p_next_status = 'in_transit' and pickup_time is null then pg_catalog.now()
        else pickup_time
      end,
      arrival_time = case
        when p_next_status in ('arrived', 'completed') and arrival_time is null then pg_catalog.now()
        else arrival_time
      end,
      handover_time = case
        when p_next_status = 'completed' then pg_catalog.now()
        else handover_time
      end,
      received_qty = case
        when p_next_status = 'completed' then coalesce(p_received_qty, received_qty, cargo_qty)
        else received_qty
      end
  where id = p_delivery_id;

  if p_next_status = 'completed' then
    insert into logistics.handovers (delivery_id, confirmed_by, event_type, confirmed_at, received_qty)
    values (
      p_delivery_id,
      v_driver_id,
      'delivery_completed',
      pg_catalog.now(),
      coalesce(p_received_qty, v_existing.cargo_qty)
    );
  end if;

  if v_existing.harvest_order_id is not null then
    if p_next_status = 'in_transit' then
      update market.harvest_orders
      set status = 'in_transit'
      where id = v_existing.harvest_order_id
        and lower(status) not in ('cancelled', 'rejected', 'refunded', 'delivered', 'completed');

      if to_regclass('market.harvest_order_status_history') is not null then
        insert into market.harvest_order_status_history (order_id, status, note, actor_id)
        values (
          v_existing.harvest_order_id,
          'in_transit',
          coalesce(nullif(pg_catalog.btrim(p_note), ''), 'Driver marked shipment in transit.'),
          v_driver_id
        );
      end if;
    elsif p_next_status = 'completed' then
      update market.harvest_orders
      set status = 'delivered'
      where id = v_existing.harvest_order_id
        and lower(status) not in ('cancelled', 'rejected', 'refunded');

      if to_regclass('market.harvest_order_status_history') is not null then
        insert into market.harvest_order_status_history (order_id, status, note, actor_id)
        values (
          v_existing.harvest_order_id,
          'delivered',
          coalesce(nullif(pg_catalog.btrim(p_note), ''), 'Driver confirmed order delivery.'),
          v_driver_id
        );
      end if;
    end if;
  end if;

  if p_note is not null and pg_catalog.btrim(p_note) <> '' then
    select rd.route_id into v_route_id
    from logistics.route_deliveries rd
    where rd.delivery_id = p_delivery_id
    limit 1;

    insert into logistics.tracking_logs (delivery_id, route_id, log_time, status_note)
    values (p_delivery_id, v_route_id, pg_catalog.now(), pg_catalog.left(pg_catalog.btrim(p_note), 240));
  end if;

  -- Synchronize parent batch route status only when not cancelled and owned by this driver
  for v_route_id in
    select rd.route_id
    from logistics.route_deliveries rd
    join logistics.optimized_routes r on r.id = rd.route_id
    where rd.delivery_id = p_delivery_id
      and r.route_status <> 'cancelled'
      and (r.driver_id is null or r.driver_id = v_driver_id)
  loop
    select count(*) into v_remaining
    from logistics.route_deliveries rd
    join logistics.deliveries d on d.id = rd.delivery_id
    where rd.route_id = v_route_id
      and d.delivery_status <> 'completed';

    update logistics.optimized_routes
    set route_status = case
      when v_remaining = 0 then 'completed'
      when p_next_status in ('in_transit', 'arrived') then 'in_transit'
      else route_status
    end
    where id = v_route_id
      and route_status <> 'cancelled'
      and (driver_id is null or driver_id = v_driver_id);
  end loop;

  return p_next_status;
end;
$$;

revoke all on function logistics.update_driver_delivery_status(uuid, text, numeric, text)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function logistics.update_driver_delivery_status(uuid, text, numeric, text) to agritech_runtime;

-- 4. Keep Buyer reviews enabled and visible for both 'delivered' and 'completed' orders.
drop policy if exists buyer_create_review_for_delivered_order on market.seller_reviews;
create policy buyer_create_review_for_delivered_order on market.seller_reviews
  for insert to agritech_runtime
  with check (
    reviewer_id::text = current_setting('request.jwt.claim.sub', true)
    and exists (
      select 1 from market.harvest_orders order_record
      where order_record.id = market.seller_reviews.order_id
        and order_record.buyer_id = market.seller_reviews.reviewer_id
        and lower(order_record.status) in ('delivered', 'completed')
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
where lower(order_record.status) in ('delivered', 'completed')
group by listing.seller_id;
revoke all on market.buyer_seller_ratings from public, anon, authenticated, service_role;
grant select on market.buyer_seller_ratings to agritech_runtime;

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
where lower(order_record.status) in ('delivered', 'completed')
  and exists (
    select 1 from identity.user_roles ur
    where ur.user_id::text = current_setting('request.jwt.claim.sub', true)
      and ur.role_code in ('buyer', 'seller')
  );
revoke all on market.marketplace_seller_reviews from public, anon, authenticated, service_role;
grant select on market.marketplace_seller_reviews to agritech_runtime;

commit;
