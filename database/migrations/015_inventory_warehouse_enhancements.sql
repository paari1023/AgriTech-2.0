-- AgriTech migration 015: Inventory Warehouse Operator Enhancements
-- Supports:
--   1. Multi-warehouse registration under the same operator (inventory.create_warehouse)
--   2. Incoming driver deliveries to a warehouse & warehouse handover confirmation
--   3. Storage unit deallocation approval (and buyer deallocation request)
--
-- REVIEW ONLY: do not apply to shared Supabase without explicit DBA approval.
begin;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 015 must be reviewed and applied by an approved database administrator';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'agritech_runtime')
    or not exists (select 1 from pg_roles where rolname = 'agritech_api') then
    raise exception 'restricted agritech_runtime and agritech_api roles must exist before migration 015';
  end if;
  if to_regprocedure('inventory.is_active_warehouse_operator(uuid)') is null then
    raise exception 'migration 010 objects must exist before migration 015';
  end if;
end
$$;

-- ============================================================================
-- 1. Multi-warehouse registration RPC (inserts a new warehouse for the owner)
-- ============================================================================
create or replace function inventory.create_warehouse(
  p_warehouse_name text,
  p_operator_organization text,
  p_address text,
  p_registration_number text default '',
  p_cold_capacity_tonnes numeric default 0,
  p_dry_capacity_tonnes numeric default 0,
  p_cold_temp_range text default '2–8 °C'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_operator_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  v_new_id uuid;
  v_total_tonnes numeric;
  v_wh_code text;
begin
  if v_operator_id is null or not inventory.is_active_warehouse_operator(v_operator_id) then
    raise exception 'Active warehouse operator role is required.' using errcode = '42501';
  end if;

  if p_warehouse_name is null or pg_catalog.length(pg_catalog.btrim(p_warehouse_name)) < 2 then
    raise exception 'Warehouse name is required.' using errcode = '22023';
  end if;

  if p_cold_capacity_tonnes is null or p_cold_capacity_tonnes < 0
     or p_dry_capacity_tonnes is null or p_dry_capacity_tonnes < 0 then
    raise exception 'Cold and dry capacities must be non-negative.' using errcode = '22023';
  end if;

  v_total_tonnes := p_cold_capacity_tonnes + p_dry_capacity_tonnes;
  if v_total_tonnes <= 0 then
    raise exception 'Total warehouse capacity must be greater than zero.' using errcode = '22023';
  end if;

  v_wh_code := 'WH-' || pg_catalog.upper(pg_catalog.left(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 4));

  insert into inventory.warehouses (
    operator_id, warehouse_code, warehouse_name, operator_organization,
    address, registration_number, cold_capacity_tonnes, dry_capacity_tonnes,
    cold_temp_range, total_capacity, availability, verification_status, updated_at
  )
  values (
    v_operator_id,
    v_wh_code,
    pg_catalog.left(pg_catalog.btrim(p_warehouse_name), 120),
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_operator_organization, '')), 160), ''),
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_address, '')), 240), ''),
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_registration_number, '')), 80), ''),
    p_cold_capacity_tonnes,
    p_dry_capacity_tonnes,
    coalesce(nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_cold_temp_range, '')), 40), ''), '2–8 °C'),
    v_total_tonnes,
    true,
    'pending',
    pg_catalog.now()
  )
  returning id into v_new_id;

  if p_cold_capacity_tonnes > 0 then
    insert into inventory.bay_profiles (warehouse_id, bay_code, type, storage_kind, capacity, availability)
    values (v_new_id, 'C-01', 'Cold storage', 'cold', p_cold_capacity_tonnes * 1000, true);
  end if;

  if p_dry_capacity_tonnes > 0 then
    insert into inventory.bay_profiles (warehouse_id, bay_code, type, storage_kind, capacity, availability)
    values (v_new_id, 'D-01', 'Dry storage', 'dry', p_dry_capacity_tonnes * 1000, true);
  end if;

  return v_new_id;
end;
$$;

revoke all on function inventory.create_warehouse(text, text, text, text, numeric, numeric, text)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function inventory.create_warehouse(text, text, text, text, numeric, numeric, text)
  to agritech_runtime;

create or replace function inventory.update_warehouse(
  p_warehouse_id uuid,
  p_warehouse_name text,
  p_operator_organization text default '',
  p_address text default '',
  p_registration_number text default '',
  p_cold_capacity_tonnes numeric default 0,
  p_dry_capacity_tonnes numeric default 0,
  p_cold_temp_range text default '2–8 °C'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_operator_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  v_total_tonnes numeric;
  v_updated_id uuid;
begin
  if v_operator_id is null or not inventory.is_active_warehouse_operator(v_operator_id) then
    raise exception 'Active warehouse operator role is required.' using errcode = '42501';
  end if;

  if p_warehouse_id is null then
    raise exception 'Warehouse ID is required.' using errcode = '22023';
  end if;

  if p_warehouse_name is null or pg_catalog.length(pg_catalog.btrim(p_warehouse_name)) < 2 then
    raise exception 'Warehouse name is required.' using errcode = '22023';
  end if;

  if p_cold_capacity_tonnes is null or p_cold_capacity_tonnes < 0
     or p_dry_capacity_tonnes is null or p_dry_capacity_tonnes < 0 then
    raise exception 'Cold and dry capacities must be non-negative.' using errcode = '22023';
  end if;

  v_total_tonnes := p_cold_capacity_tonnes + p_dry_capacity_tonnes;
  if v_total_tonnes <= 0 then
    raise exception 'Total warehouse capacity must be greater than zero.' using errcode = '22023';
  end if;

  update inventory.warehouses
  set warehouse_name = pg_catalog.left(pg_catalog.btrim(p_warehouse_name), 120),
      operator_organization = coalesce(nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_operator_organization, '')), 160), ''), operator_organization),
      address = nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_address, '')), 240), ''),
      registration_number = coalesce(nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_registration_number, '')), 80), ''), registration_number),
      cold_capacity_tonnes = p_cold_capacity_tonnes,
      dry_capacity_tonnes = p_dry_capacity_tonnes,
      cold_temp_range = coalesce(nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_cold_temp_range, '')), 40), ''), cold_temp_range),
      total_capacity = v_total_tonnes,
      updated_at = pg_catalog.now()
  where id = p_warehouse_id
    and operator_id = v_operator_id
  returning id into v_updated_id;

  if v_updated_id is null then
    raise exception 'Warehouse not found for operator.' using errcode = 'P0002';
  end if;

  return v_updated_id;
end;
$$;

revoke all on function inventory.update_warehouse(uuid, text, text, text, text, numeric, numeric, text)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function inventory.update_warehouse(uuid, text, text, text, text, numeric, numeric, text)
  to agritech_runtime;

create or replace function inventory.upload_warehouse_document(
  p_document_type text,
  p_file_name text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_operator_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  v_clean_type text := pg_catalog.left(pg_catalog.btrim(coalesce(p_document_type, '')), 80);
  v_clean_name text := pg_catalog.left(pg_catalog.btrim(coalesce(p_file_name, '')), 180);
  v_doc_id uuid;
begin
  if v_operator_id is null or not inventory.is_active_warehouse_operator(v_operator_id) then
    raise exception 'Active warehouse operator role is required.' using errcode = '42501';
  end if;

  if v_clean_type = '' or v_clean_name = '' then
    raise exception 'Document type and file name are required.' using errcode = '22023';
  end if;

  insert into identity.verification_documents (user_id, document_type, storage_path, status)
  values (
    v_operator_id,
    v_clean_type,
    'warehouse/' || v_operator_id::text || '/' || v_clean_name,
    'pending'
  )
  returning id into v_doc_id;

  return v_doc_id;
end;
$$;

revoke all on function inventory.upload_warehouse_document(text, text)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function inventory.upload_warehouse_document(text, text)
  to agritech_runtime;

-- ============================================================================
-- 2. Incoming driver deliveries to warehouses & handover confirmation
-- ============================================================================
alter table logistics.deliveries
  add column if not exists destination_warehouse_id uuid references inventory.warehouses(id),
  add column if not exists warehouse_handover_confirmed_at timestamptz,
  add column if not exists warehouse_handover_confirmed_by uuid references identity.profiles(id);

create index if not exists idx_logistics_deliveries_dest_warehouse
  on logistics.deliveries (destination_warehouse_id, delivery_status, requested_date desc)
  where destination_warehouse_id is not null;

grant select (
  destination_warehouse_id,
  warehouse_handover_confirmed_at,
  warehouse_handover_confirmed_by
) on logistics.deliveries to agritech_runtime;

drop policy if exists agritech_runtime_warehouse_operator_select_incoming_deliveries on logistics.deliveries;
create policy agritech_runtime_warehouse_operator_select_incoming_deliveries on logistics.deliveries
  for select to agritech_runtime
  using (
    destination_warehouse_id is not null
    and lower(coalesce(delivery_status, '')) in ('assigned', 'in_transit', 'arrived', 'completed')
    and exists (
      select 1
      from inventory.warehouses w
      where w.id = logistics.deliveries.destination_warehouse_id
        and w.operator_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
        and (select inventory.is_active_warehouse_operator(w.operator_id))
    )
  );

create or replace function inventory.confirm_warehouse_handover(
  p_delivery_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_operator_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  v_delivery logistics.deliveries%rowtype;
begin
  if v_operator_id is null or not inventory.is_active_warehouse_operator(v_operator_id) then
    raise exception 'Active warehouse operator role is required.' using errcode = '42501';
  end if;

  if p_delivery_id is null then
    raise exception 'Delivery ID is required.' using errcode = '22023';
  end if;

  select d.* into v_delivery
  from logistics.deliveries d
  join inventory.warehouses w on w.id = d.destination_warehouse_id
  where d.id = p_delivery_id
    and w.operator_id = v_operator_id
  for update of d;

  if not found then
    raise exception 'Incoming delivery not found for your warehouse.' using errcode = 'P0002';
  end if;

  if lower(coalesce(v_delivery.delivery_status, '')) <> 'completed' then
    raise exception 'Driver must complete delivery before warehouse handover can be confirmed.' using errcode = 'AG303';
  end if;

  if v_delivery.warehouse_handover_confirmed_at is not null then
    return true;
  end if;

  update logistics.deliveries
  set warehouse_handover_confirmed_at = pg_catalog.now(),
      warehouse_handover_confirmed_by = v_operator_id
  where id = p_delivery_id;

  if to_regclass('logistics.handovers') is not null then
    insert into logistics.handovers (delivery_id, confirmed_by, event_type, confirmed_at, received_qty)
    values (
      p_delivery_id,
      v_operator_id,
      'warehouse_handover_confirmed',
      pg_catalog.now(),
      coalesce(v_delivery.received_qty, v_delivery.cargo_qty)
    );
  end if;

  return true;
end;
$$;

revoke all on function inventory.confirm_warehouse_handover(uuid)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function inventory.confirm_warehouse_handover(uuid)
  to agritech_runtime;

-- ============================================================================
-- 3. Storage unit deallocation approval (and buyer deallocation request)
-- ============================================================================
create or replace function inventory.approve_storage_deallocation(
  p_booking_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_operator_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  v_booking inventory.storage_bookings%rowtype;
begin
  if v_operator_id is null or not inventory.is_active_warehouse_operator(v_operator_id) then
    raise exception 'Active warehouse operator role is required.' using errcode = '42501';
  end if;

  if p_booking_id is null then
    raise exception 'Booking ID is required.' using errcode = '22023';
  end if;

  select sb.* into v_booking
  from inventory.storage_bookings sb
  join inventory.warehouses w on w.id = sb.warehouse_id
  where sb.id = p_booking_id
    and w.operator_id = v_operator_id
  for update of sb;

  if not found then
    raise exception 'Storage booking not found for your warehouse.' using errcode = 'P0002';
  end if;

  if lower(coalesce(v_booking.status, '')) <> 'deallocation_requested' then
    raise exception 'Storage booking is not awaiting deallocation approval.' using errcode = 'AG304';
  end if;

  update inventory.storage_bookings
  set status = 'deallocated',
      allocated_qty = 0,
      deallocated_date = current_date
  where id = p_booking_id;

  return true;
end;
$$;

revoke all on function inventory.approve_storage_deallocation(uuid)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function inventory.approve_storage_deallocation(uuid)
  to agritech_runtime;

create or replace function inventory.request_storage_deallocation(
  p_booking_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_buyer_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  v_booking inventory.storage_bookings%rowtype;
begin
  if v_buyer_id is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  if p_booking_id is null then
    raise exception 'Booking ID is required.' using errcode = '22023';
  end if;

  select * into v_booking
  from inventory.storage_bookings
  where id = p_booking_id
    and requester_id = v_buyer_id
  for update;

  if not found then
    raise exception 'Storage booking not found.' using errcode = 'P0002';
  end if;

  if lower(coalesce(v_booking.status, '')) not in ('allocated', 'confirmed', 'active') then
    raise exception 'Only active allocated bookings can request deallocation.' using errcode = 'AG304';
  end if;

  update inventory.storage_bookings
  set status = 'deallocation_requested'
  where id = p_booking_id;

  return true;
end;
$$;

revoke all on function inventory.request_storage_deallocation(uuid)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function inventory.request_storage_deallocation(uuid)
  to agritech_runtime;

commit;
