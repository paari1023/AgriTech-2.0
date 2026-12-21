-- AgriTech migration 008: Logistics Driver Workspace (additive schema, RLS, atomic RPCs).
-- REVIEW ONLY: do not apply to shared Supabase without explicit DBA approval.
begin;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 008 must be reviewed and applied by an approved database administrator';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'agritech_runtime')
    or not exists (select 1 from pg_roles where rolname = 'agritech_api') then
    raise exception 'restricted agritech_runtime and agritech_api roles must exist before migration 008';
  end if;
end
$$;

-- 1. Additive driver profile fields (verification_status remains server/admin-owned)
alter table identity.driver_profiles
  add column if not exists issuing_authority text,
  add column if not exists verification_status text not null default 'pending'
    check (verification_status in ('pending', 'verified', 'rejected', 'expired')),
  add column if not exists verified_at timestamptz,
  add column if not exists location_sharing_enabled boolean not null default false,
  add column if not exists updated_at timestamptz not null default pg_catalog.now();

-- 2. Additive shipment / route / tracking metadata for Driver Workspace
alter table logistics.deliveries
  add column if not exists shipment_code text,
  add column if not exists produce_summary text,
  add column if not exists crate_count int check (crate_count is null or crate_count >= 0),
  add column if not exists pickup_label text,
  add column if not exists drop_label text,
  add column if not exists distance_km numeric check (distance_km is null or distance_km >= 0),
  add column if not exists offered_fee numeric(16, 2) check (offered_fee is null or offered_fee >= 0),
  add column if not exists currency text not null default 'LKR',
  add column if not exists scheduled_pickup_at timestamptz,
  add column if not exists offer_expires_at timestamptz;

create unique index if not exists idx_logistics_deliveries_shipment_code
  on logistics.deliveries (shipment_code)
  where shipment_code is not null;

create index if not exists idx_logistics_deliveries_open_offers
  on logistics.deliveries (delivery_status, requested_date desc)
  where driver_id is null and delivery_status = 'requested';

alter table logistics.optimized_routes
  add column if not exists batch_code text,
  add column if not exists driver_id uuid references identity.driver_profiles(user_id),
  add column if not exists route_status text not null default 'scheduled'
    check (route_status in ('scheduled', 'in_transit', 'completed', 'cancelled')),
  add column if not exists title text;

create unique index if not exists idx_logistics_optimized_routes_batch_code
  on logistics.optimized_routes (batch_code)
  where batch_code is not null;

create index if not exists idx_logistics_optimized_routes_driver_id
  on logistics.optimized_routes (driver_id);

alter table logistics.tracking_logs
  add column if not exists accuracy_meters numeric check (accuracy_meters is null or accuracy_meters >= 0),
  add column if not exists speed_kmh numeric check (speed_kmh is null or speed_kmh >= 0),
  add column if not exists heading_deg numeric check (heading_deg is null or (heading_deg >= 0 and heading_deg <= 360)),
  add column if not exists battery_percent int check (battery_percent is null or (battery_percent >= 0 and battery_percent <= 100)),
  add column if not exists signal_label text;

create index if not exists idx_logistics_tracking_logs_delivery_time
  on logistics.tracking_logs (delivery_id, log_time desc);

-- 3. Driver offer declines (per-driver opt-out without cancelling open offers for others)
create table if not exists logistics.driver_job_declines (
  delivery_id uuid not null references logistics.deliveries(id) on delete cascade,
  driver_id uuid not null references identity.driver_profiles(user_id) on delete cascade,
  declined_at timestamptz not null default pg_catalog.now(),
  reason text,
  primary key (delivery_id, driver_id)
);

alter table logistics.driver_job_declines enable row level security;
revoke all on table logistics.driver_job_declines from public, anon, authenticated;
grant select, insert, delete on table logistics.driver_job_declines to service_role;
create index if not exists idx_logistics_driver_job_declines_driver_id
  on logistics.driver_job_declines (driver_id);

-- 4. Driver GPS / telemetry issue reports
create table if not exists logistics.gps_issue_reports (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references identity.driver_profiles(user_id),
  delivery_id uuid references logistics.deliveries(id),
  route_id uuid references logistics.optimized_routes(id),
  issue_type text not null,
  description text not null,
  reported_at timestamptz not null default pg_catalog.now(),
  status text not null default 'open' check (status in ('open', 'acknowledged', 'resolved'))
);

alter table logistics.gps_issue_reports enable row level security;
revoke all on table logistics.gps_issue_reports from public, anon, authenticated;
grant select, insert, update on table logistics.gps_issue_reports to service_role;
create index if not exists idx_logistics_gps_issue_reports_driver_id
  on logistics.gps_issue_reports (driver_id, reported_at desc);

-- 5. Helper check for active driver role (invoker-safe, pinned search_path)
create or replace function logistics.is_active_driver(p_user_id uuid)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select p_user_id is not null and exists (
    select 1
    from identity.profiles p
    join identity.user_roles ur on ur.user_id = p.id
    where p.id = p_user_id
      and p.status = 'active'
      and ur.role_code = 'driver'
  );
$$;

revoke all on function logistics.is_active_driver(uuid)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function logistics.is_active_driver(uuid) to agritech_runtime;

-- 6. Least-privilege runtime grants (explicit column grants only; never ALL, never DELETE)
grant usage on schema logistics to agritech_runtime;
grant usage on schema payment to agritech_runtime;
grant usage on schema extensions to agritech_runtime;

-- Identity self-service reads & safe column updates (verification_status is NOT updatable by runtime)
grant select (email, district, city) on identity.profiles to agritech_runtime;
grant update (display_name, email) on identity.profiles to agritech_runtime;

grant select (
  licence_no, licence_expiry, vehicle_class, is_available,
  issuing_authority, verification_status, verified_at, location_sharing_enabled, updated_at
) on identity.driver_profiles to agritech_runtime;
grant update (
  licence_no, licence_expiry, vehicle_class, is_available,
  issuing_authority, location_sharing_enabled, updated_at
) on identity.driver_profiles to agritech_runtime;

grant select (id, user_id, document_type, storage_path, status, reviewed_at, review_note)
  on identity.verification_documents to agritech_runtime;

grant select (id, user_id, notif_type, subject_ref, message, sent_datetime, channel, due_date, read_status)
  on identity.notifications to agritech_runtime;
grant update (read_status) on identity.notifications to agritech_runtime;

-- Logistics read & append grants
grant select (
  id, owner_id, vehicle_no, vehicle_type, capacity, operating_region, availability, verification_status
) on logistics.vehicles to agritech_runtime;

grant select (
  id, requester_id, vehicle_id, driver_id, harvest_order_id, input_order_id,
  pickup_location, drop_location, cargo_qty, requested_date, assigned_date,
  pickup_time, arrival_time, delivery_status, qr_code, handover_time,
  received_qty, estimated_arrival_time, shipment_code, produce_summary,
  crate_count, pickup_label, drop_label, distance_km, offered_fee,
  currency, scheduled_pickup_at, offer_expires_at
) on logistics.deliveries to agritech_runtime;

grant select (
  id, waypoints, total_distance, estimated_duration, batched_stop_count,
  batch_code, driver_id, route_status, title
) on logistics.optimized_routes to agritech_runtime;

grant select (route_id, delivery_id, stop_order)
  on logistics.route_deliveries to agritech_runtime;

grant select (
  id, delivery_id, route_id, log_time, gps_position, status_note,
  accuracy_meters, speed_kmh, heading_deg, battery_percent, signal_label
) on logistics.tracking_logs to agritech_runtime;
grant insert (
  delivery_id, route_id, log_time, gps_position, status_note,
  accuracy_meters, speed_kmh, heading_deg, battery_percent, signal_label
) on logistics.tracking_logs to agritech_runtime;

grant select (id, delivery_id, confirmed_by, event_type, confirmed_at, received_qty)
  on logistics.handovers to agritech_runtime;
revoke insert on table logistics.handovers from agritech_runtime;

grant select (delivery_id, driver_id, declined_at, reason)
  on logistics.driver_job_declines to agritech_runtime;
grant insert (delivery_id, driver_id, reason)
  on logistics.driver_job_declines to agritech_runtime;

grant select (id, driver_id, delivery_id, route_id, issue_type, description, reported_at, status)
  on logistics.gps_issue_reports to agritech_runtime;
grant insert (driver_id, delivery_id, route_id, issue_type, description)
  on logistics.gps_issue_reports to agritech_runtime;

-- Payment read-only grants for driver's own delivery earnings & payouts
grant select (id, payee_id, amount, currency, timestamp, payment_method, status, delivery_id)
  on payment.transactions to agritech_runtime;
grant select (id, transaction_id, amount, provider_reference, status, settled_at)
  on payment.settlements to agritech_runtime;

-- 7. Row Level Security policies (rows remain invisible when request.jwt.claim.sub is unset)
drop policy if exists agritech_runtime_update_own_profile on identity.profiles;
create policy agritech_runtime_update_own_profile on identity.profiles
  for update to agritech_runtime
  using (
    id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and status = 'active'
    and (select logistics.is_active_driver(id))
  )
  with check (
    id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and status = 'active'
    and (select logistics.is_active_driver(id))
  );

drop policy if exists agritech_runtime_update_own_driver_profile on identity.driver_profiles;
create policy agritech_runtime_update_own_driver_profile on identity.driver_profiles
  for update to agritech_runtime
  using (
    user_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and (select logistics.is_active_driver(user_id))
  )
  with check (
    user_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and (select logistics.is_active_driver(user_id))
  );

drop policy if exists agritech_runtime_select_own_verification_docs on identity.verification_documents;
create policy agritech_runtime_select_own_verification_docs on identity.verification_documents
  for select to agritech_runtime
  using (
    user_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

drop policy if exists agritech_runtime_select_own_notifications on identity.notifications;
create policy agritech_runtime_select_own_notifications on identity.notifications
  for select to agritech_runtime
  using (
    user_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

drop policy if exists agritech_runtime_update_own_notifications on identity.notifications;
create policy agritech_runtime_update_own_notifications on identity.notifications
  for update to agritech_runtime
  using (
    user_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  )
  with check (
    user_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

drop policy if exists agritech_runtime_driver_select_vehicles on logistics.vehicles;
create policy agritech_runtime_driver_select_vehicles on logistics.vehicles
  for select to agritech_runtime
  using (
    owner_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    or exists (
      select 1
      from logistics.deliveries d
      where d.vehicle_id = logistics.vehicles.id
        and d.driver_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    )
  );

drop policy if exists agritech_runtime_driver_select_deliveries on logistics.deliveries;
create policy agritech_runtime_driver_select_deliveries on logistics.deliveries
  for select to agritech_runtime
  using (
    (select logistics.is_active_driver(
      nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    ))
    and (
      driver_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
      or (
        driver_id is null
        and delivery_status = 'requested'
        and (offer_expires_at is null or offer_expires_at > pg_catalog.now())
        and not exists (
          select 1
          from logistics.driver_job_declines dec
          where dec.delivery_id = logistics.deliveries.id
            and dec.driver_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
        )
      )
    )
  );

drop policy if exists agritech_runtime_driver_select_routes on logistics.optimized_routes;
create policy agritech_runtime_driver_select_routes on logistics.optimized_routes
  for select to agritech_runtime
  using (
    (select logistics.is_active_driver(
      nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    ))
    and (
      driver_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
      or exists (
        select 1
        from logistics.route_deliveries rd
        join logistics.deliveries d on d.id = rd.delivery_id
        where rd.route_id = logistics.optimized_routes.id
          and d.driver_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
      )
    )
  );

drop policy if exists agritech_runtime_driver_select_route_deliveries on logistics.route_deliveries;
create policy agritech_runtime_driver_select_route_deliveries on logistics.route_deliveries
  for select to agritech_runtime
  using (
    exists (
      select 1
      from logistics.deliveries d
      where d.id = logistics.route_deliveries.delivery_id
        and d.driver_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    )
  );

drop policy if exists agritech_runtime_driver_select_tracking_logs on logistics.tracking_logs;
create policy agritech_runtime_driver_select_tracking_logs on logistics.tracking_logs
  for select to agritech_runtime
  using (
    exists (
      select 1
      from logistics.deliveries d
      where d.id = logistics.tracking_logs.delivery_id
        and d.driver_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    )
  );

drop policy if exists agritech_runtime_driver_insert_tracking_logs on logistics.tracking_logs;
create policy agritech_runtime_driver_insert_tracking_logs on logistics.tracking_logs
  for insert to agritech_runtime
  with check (
    (select logistics.is_active_driver(
      nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    ))
    and exists (
      select 1
      from logistics.deliveries d
      where d.id = logistics.tracking_logs.delivery_id
        and d.driver_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
        and d.delivery_status in ('assigned', 'in_transit', 'arrived')
    )
  );

drop policy if exists agritech_runtime_driver_select_handovers on logistics.handovers;
create policy agritech_runtime_driver_select_handovers on logistics.handovers
  for select to agritech_runtime
  using (
    confirmed_by = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    or exists (
      select 1
      from logistics.deliveries d
      where d.id = logistics.handovers.delivery_id
        and d.driver_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    )
  );

-- Handover records are created exclusively via logistics.update_driver_delivery_status.
drop policy if exists agritech_runtime_driver_insert_handovers on logistics.handovers;

drop policy if exists agritech_runtime_driver_select_declines on logistics.driver_job_declines;
create policy agritech_runtime_driver_select_declines on logistics.driver_job_declines
  for select to agritech_runtime
  using (
    driver_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

drop policy if exists agritech_runtime_driver_insert_declines on logistics.driver_job_declines;
create policy agritech_runtime_driver_insert_declines on logistics.driver_job_declines
  for insert to agritech_runtime
  with check (
    driver_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and (select logistics.is_active_driver(driver_id))
    and exists (
      select 1
      from logistics.deliveries d
      where d.id = logistics.driver_job_declines.delivery_id
        and d.driver_id is null
        and d.delivery_status = 'requested'
        and (d.offer_expires_at is null or d.offer_expires_at > pg_catalog.now())
    )
  );

drop policy if exists agritech_runtime_driver_select_gps_issues on logistics.gps_issue_reports;
create policy agritech_runtime_driver_select_gps_issues on logistics.gps_issue_reports
  for select to agritech_runtime
  using (
    driver_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

drop policy if exists agritech_runtime_driver_insert_gps_issues on logistics.gps_issue_reports;
create policy agritech_runtime_driver_insert_gps_issues on logistics.gps_issue_reports
  for insert to agritech_runtime
  with check (
    driver_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and (select logistics.is_active_driver(driver_id))
    and (
      delivery_id is null
      or exists (
        select 1
        from logistics.deliveries d
        where d.id = logistics.gps_issue_reports.delivery_id
          and d.driver_id = logistics.gps_issue_reports.driver_id
      )
    )
    and (
      route_id is null
      or exists (
        select 1
        from logistics.optimized_routes r
        where r.id = logistics.gps_issue_reports.route_id
          and (
            r.driver_id = logistics.gps_issue_reports.driver_id
            or exists (
              select 1
              from logistics.route_deliveries rd
              join logistics.deliveries d on d.id = rd.delivery_id
              where rd.route_id = r.id
                and d.driver_id = logistics.gps_issue_reports.driver_id
            )
          )
      )
    )
  );

drop policy if exists agritech_runtime_driver_select_transactions on payment.transactions;
create policy agritech_runtime_driver_select_transactions on payment.transactions
  for select to agritech_runtime
  using (
    payee_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and delivery_id is not null
  );

drop policy if exists agritech_runtime_driver_select_settlements on payment.settlements;
create policy agritech_runtime_driver_select_settlements on payment.settlements
  for select to agritech_runtime
  using (
    exists (
      select 1
      from payment.transactions t
      where t.id = payment.settlements.transaction_id
        and t.payee_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
        and t.delivery_id is not null
    )
  );

-- 8. Atomic SECURITY DEFINER functions for driver offer acceptance & delivery status transitions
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

  -- Ensure driver_profiles row exists for verified driver role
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

  return p_delivery_id;
end;
$$;

revoke all on function logistics.accept_driver_offer(uuid)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function logistics.accept_driver_offer(uuid) to agritech_runtime;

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

commit;
