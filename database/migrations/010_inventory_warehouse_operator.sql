-- AgriTech migration 010: Inventory Warehouse Operator Workspace (additive schema, RLS, atomic RPCs).
-- REVIEW ONLY: do not apply to shared Supabase without explicit DBA approval.
begin;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 010 must be reviewed and applied by an approved database administrator';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'agritech_runtime')
    or not exists (select 1 from pg_roles where rolname = 'agritech_api') then
    raise exception 'restricted agritech_runtime and agritech_api roles must exist before migration 010';
  end if;
  if to_regprocedure('logistics.is_active_vehicle_owner(uuid)') is null then
    raise exception 'migration 009 objects must exist before migration 010';
  end if;
end
$$;

-- 1. Additive warehouse settings & telemetry fields (verification_status remains authority/admin-owned)
alter table inventory.warehouses
  add column if not exists warehouse_code text,
  add column if not exists operator_organization text,
  add column if not exists address text,
  add column if not exists registration_number text,
  add column if not exists cold_capacity_tonnes numeric not null default 0 check (cold_capacity_tonnes >= 0),
  add column if not exists dry_capacity_tonnes numeric not null default 0 check (dry_capacity_tonnes >= 0),
  add column if not exists cold_temp_range text default '2–8 °C',
  add column if not exists current_temp_celsius numeric,
  add column if not exists temp_status text not null default 'normal'
    check (temp_status in ('normal', 'warning', 'critical')),
  add column if not exists temp_recorded_at timestamptz,
  add column if not exists verified_at timestamptz,
  add column if not exists verified_authority text,
  add column if not exists created_at timestamptz not null default pg_catalog.now(),
  add column if not exists updated_at timestamptz not null default pg_catalog.now();

create unique index if not exists idx_inventory_warehouses_code
  on inventory.warehouses (warehouse_code)
  where warehouse_code is not null;

create index if not exists idx_inventory_warehouses_operator
  on inventory.warehouses (operator_id);

-- 2. Additive bay metadata & posted-stock balance
alter table inventory.bay_profiles
  add column if not exists bay_code text,
  add column if not exists storage_kind text not null default 'dry'
    check (storage_kind in ('cold', 'dry')),
  add column if not exists current_stock_kg numeric not null default 0
    check (current_stock_kg >= 0);

create unique index if not exists idx_inventory_bay_profiles_wh_code
  on inventory.bay_profiles (warehouse_id, bay_code)
  where bay_code is not null;

-- 3. Additive storage booking fee / status context
alter table inventory.storage_bookings
  add column if not exists booking_code text,
  add column if not exists planned_fee numeric(16, 2) check (planned_fee is null or planned_fee >= 0),
  add column if not exists currency text not null default 'LKR',
  add column if not exists provider_payment_state text not null default 'awaiting_booking',
  add column if not exists escrow_status text not null default 'terms_not_confirmed',
  add column if not exists notes text,
  add column if not exists created_at timestamptz not null default pg_catalog.now();

create unique index if not exists idx_inventory_storage_bookings_code
  on inventory.storage_bookings (booking_code)
  where booking_code is not null;

-- 4. Additive stock movement fields supporting posted vs draft receipts & lot tracking
alter table inventory.stock_movements
  alter column booking_id drop not null,
  add column if not exists warehouse_id uuid references inventory.warehouses(id),
  add column if not exists bay_id uuid references inventory.bay_profiles(id),
  add column if not exists movement_code text,
  add column if not exists lot_ref text,
  add column if not exists commodity text,
  add column if not exists owner_order_ref text,
  add column if not exists bay_label text,
  add column if not exists storage_kind text not null default 'dry'
    check (storage_kind in ('cold', 'dry')),
  add column if not exists condition_note text,
  add column if not exists posting_status text not null default 'posted'
    check (posting_status in ('draft', 'posted')),
  add column if not exists balance_after_kg numeric check (balance_after_kg is null or balance_after_kg >= 0),
  add column if not exists received_by_label text;

create unique index if not exists idx_inventory_stock_movements_code
  on inventory.stock_movements (movement_code)
  where movement_code is not null;

create index if not exists idx_inventory_stock_movements_wh_posted
  on inventory.stock_movements (warehouse_id, posting_status, recorded_at desc);

-- 5. Helper check for active warehouse_operator role (invoker-safe, pinned search_path)
create or replace function inventory.is_active_warehouse_operator(p_user_id uuid)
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
      and ur.role_code = 'warehouse_operator'
  );
$$;

revoke all on function inventory.is_active_warehouse_operator(uuid)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function inventory.is_active_warehouse_operator(uuid) to agritech_runtime;

-- 6. Least-privilege runtime grants (explicit column grants; verification_status is NOT updatable)
grant usage on schema inventory to agritech_runtime;

grant select (
  id, operator_id, warehouse_name, availability, total_capacity, verification_status,
  warehouse_code, operator_organization, address, registration_number,
  cold_capacity_tonnes, dry_capacity_tonnes, cold_temp_range,
  current_temp_celsius, temp_status, temp_recorded_at,
  verified_at, verified_authority, created_at, updated_at
) on inventory.warehouses to agritech_runtime;

revoke insert, update, delete on table inventory.warehouses from agritech_runtime;

grant select (
  id, warehouse_id, type, capacity, availability, bay_code, storage_kind, current_stock_kg
) on inventory.bay_profiles to agritech_runtime;

revoke insert, update, delete on table inventory.bay_profiles from agritech_runtime;

grant select (
  id, requester_id, warehouse_id, bay_id, requested_qty, allocated_qty,
  from_date, to_date, deallocated_date, status, booking_code, planned_fee,
  currency, provider_payment_state, escrow_status, notes, created_at
) on inventory.storage_bookings to agritech_runtime;

revoke insert, update, delete on table inventory.storage_bookings from agritech_runtime;

grant select (
  id, booking_id, delivery_id, recorded_by, movement_type, quantity, recorded_at,
  warehouse_id, bay_id, movement_code, lot_ref, commodity, owner_order_ref,
  bay_label, storage_kind, condition_note, posting_status, balance_after_kg, received_by_label
) on inventory.stock_movements to agritech_runtime;

revoke insert, update, delete on table inventory.stock_movements from agritech_runtime;

grant select (id, warehouse_id, metric, threshold)
  on inventory.alert_thresholds to agritech_runtime;

-- Payment read-only grant for booking_id (already has id, payee_id, amount, currency, timestamp, payment_method, status)
grant select (booking_id) on payment.transactions to agritech_runtime;

-- 7. Row Level Security policies
-- Extend self-service profile update policy to cover active drivers, vehicle owners, and warehouse operators
drop policy if exists agritech_runtime_update_own_profile on identity.profiles;
create policy agritech_runtime_update_own_profile on identity.profiles
  for update to agritech_runtime
  using (
    id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and status = 'active'
    and (
      (select logistics.is_active_driver(id))
      or (select logistics.is_active_vehicle_owner(id))
      or (select inventory.is_active_warehouse_operator(id))
    )
  )
  with check (
    id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and status = 'active'
    and (
      (select logistics.is_active_driver(id))
      or (select logistics.is_active_vehicle_owner(id))
      or (select inventory.is_active_warehouse_operator(id))
    )
  );

drop policy if exists agritech_runtime_operator_select_warehouses on inventory.warehouses;
create policy agritech_runtime_operator_select_warehouses on inventory.warehouses
  for select to agritech_runtime
  using (
    operator_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and (select inventory.is_active_warehouse_operator(operator_id))
  );

drop policy if exists agritech_runtime_operator_select_bays on inventory.bay_profiles;
create policy agritech_runtime_operator_select_bays on inventory.bay_profiles
  for select to agritech_runtime
  using (
    exists (
      select 1
      from inventory.warehouses w
      where w.id = inventory.bay_profiles.warehouse_id
        and w.operator_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
        and (select inventory.is_active_warehouse_operator(w.operator_id))
    )
  );

drop policy if exists agritech_runtime_operator_select_bookings on inventory.storage_bookings;
create policy agritech_runtime_operator_select_bookings on inventory.storage_bookings
  for select to agritech_runtime
  using (
    exists (
      select 1
      from inventory.warehouses w
      where w.id = inventory.storage_bookings.warehouse_id
        and w.operator_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
        and (select inventory.is_active_warehouse_operator(w.operator_id))
    )
  );

drop policy if exists agritech_runtime_operator_select_movements on inventory.stock_movements;
create policy agritech_runtime_operator_select_movements on inventory.stock_movements
  for select to agritech_runtime
  using (
    (
      warehouse_id is not null
      and exists (
        select 1
        from inventory.warehouses w
        where w.id = inventory.stock_movements.warehouse_id
          and w.operator_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
          and (select inventory.is_active_warehouse_operator(w.operator_id))
      )
    )
    or (
      booking_id is not null
      and exists (
        select 1
        from inventory.storage_bookings sb
        join inventory.warehouses w on w.id = sb.warehouse_id
        where sb.id = inventory.stock_movements.booking_id
          and w.operator_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
          and (select inventory.is_active_warehouse_operator(w.operator_id))
      )
    )
  );

drop policy if exists agritech_runtime_operator_select_alerts on inventory.alert_thresholds;
create policy agritech_runtime_operator_select_alerts on inventory.alert_thresholds
  for select to agritech_runtime
  using (
    exists (
      select 1
      from inventory.warehouses w
      where w.id = inventory.alert_thresholds.warehouse_id
        and w.operator_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
        and (select inventory.is_active_warehouse_operator(w.operator_id))
    )
  );

drop policy if exists agritech_runtime_operator_select_booking_transactions on payment.transactions;
create policy agritech_runtime_operator_select_booking_transactions on payment.transactions
  for select to agritech_runtime
  using (
    payee_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and booking_id is not null
    and (select inventory.is_active_warehouse_operator(payee_id))
  );

-- 8. Atomic SECURITY DEFINER RPCs for warehouse registration/settings and stock movements
create or replace function inventory.save_warehouse_settings(
  p_warehouse_name text,
  p_operator_organization text,
  p_address text,
  p_registration_number text,
  p_cold_capacity_tonnes numeric,
  p_dry_capacity_tonnes numeric,
  p_cold_temp_range text default '2–8 °C'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_operator_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  v_existing_id uuid;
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

  select id into v_existing_id
  from inventory.warehouses
  where operator_id = v_operator_id
  order by created_at asc, id asc
  limit 1
  for update;

  if v_existing_id is null then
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
    returning id into v_existing_id;

    -- Seed initial cold and dry bays proportional to declared capacity
    if p_cold_capacity_tonnes > 0 then
      insert into inventory.bay_profiles (warehouse_id, bay_code, type, storage_kind, capacity, availability)
      values (v_existing_id, 'C-01', 'Cold storage', 'cold', p_cold_capacity_tonnes * 1000, true);
    end if;
    if p_dry_capacity_tonnes > 0 then
      insert into inventory.bay_profiles (warehouse_id, bay_code, type, storage_kind, capacity, availability)
      values (v_existing_id, 'D-01', 'Dry storage', 'dry', p_dry_capacity_tonnes * 1000, true);
    end if;
  else
    -- Authority verification_status, verified_at, and verified_authority remain immutable to operator
    update inventory.warehouses
    set warehouse_name = pg_catalog.left(pg_catalog.btrim(p_warehouse_name), 120),
        operator_organization = nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_operator_organization, '')), 160), ''),
        address = nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_address, '')), 240), ''),
        registration_number = nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_registration_number, '')), 80), ''),
        cold_capacity_tonnes = p_cold_capacity_tonnes,
        dry_capacity_tonnes = p_dry_capacity_tonnes,
        cold_temp_range = coalesce(nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_cold_temp_range, '')), 40), ''), cold_temp_range),
        total_capacity = v_total_tonnes,
        updated_at = pg_catalog.now()
    where id = v_existing_id
      and operator_id = v_operator_id;
  end if;

  return v_existing_id;
end;
$$;

revoke all on function inventory.save_warehouse_settings(text, text, text, text, numeric, numeric, text)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function inventory.save_warehouse_settings(text, text, text, text, numeric, numeric, text) to agritech_runtime;

create or replace function inventory.record_warehouse_stock_movement(
  p_movement_type text,
  p_posting_status text,
  p_quantity_kg numeric,
  p_lot_ref text,
  p_commodity text,
  p_storage_kind text,
  p_bay_label text,
  p_owner_order_ref text default null,
  p_condition_note text default null,
  p_received_by_label text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_operator_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  v_wh inventory.warehouses%rowtype;
  v_bay_id uuid;
  v_bay_stock numeric;
  v_posted_kind_kg numeric;
  v_kind_cap_kg numeric;
  v_balance_after numeric;
  v_move_code text;
  v_move_id uuid;
  v_clean_bay text := nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_bay_label, '')), 60), '');
begin
  if v_operator_id is null or not inventory.is_active_warehouse_operator(v_operator_id) then
    raise exception 'Active warehouse operator role is required.' using errcode = '42501';
  end if;

  if p_movement_type not in ('in', 'out') then
    raise exception 'Movement type must be in or out.' using errcode = '22023';
  end if;

  if p_posting_status not in ('draft', 'posted') then
    raise exception 'Posting status must be draft or posted.' using errcode = '22023';
  end if;

  if p_storage_kind not in ('cold', 'dry') then
    raise exception 'Storage kind must be cold or dry.' using errcode = '22023';
  end if;

  if p_quantity_kg is null or p_quantity_kg <= 0 then
    raise exception 'Quantity must be greater than zero.' using errcode = '22023';
  end if;

  select * into v_wh
  from inventory.warehouses
  where operator_id = v_operator_id
  order by created_at asc, id asc
  limit 1
  for update;

  if not found then
    raise exception 'Register your warehouse settings before recording stock movements.' using errcode = 'P0002';
  end if;

  -- Resolve or match bay profile if provided
  if v_clean_bay is not null then
    select id, current_stock_kg into v_bay_id, v_bay_stock
    from inventory.bay_profiles
    where warehouse_id = v_wh.id
      and (
        pg_catalog.lower(coalesce(bay_code, '')) = pg_catalog.lower(v_clean_bay)
        or pg_catalog.lower(v_clean_bay) like '%' || pg_catalog.lower(coalesce(bay_code, '')) || '%'
      )
    order by id asc
    limit 1
    for update;
  end if;

  if p_posting_status = 'posted' then
    -- Compute current posted stock for this storage kind (cold vs dry)
    select coalesce(sum(case when movement_type = 'in' then quantity else -quantity end), 0)
    into v_posted_kind_kg
    from inventory.stock_movements
    where warehouse_id = v_wh.id
      and posting_status = 'posted'
      and storage_kind = p_storage_kind;

    if p_storage_kind = 'cold' then
      v_kind_cap_kg := coalesce(v_wh.cold_capacity_tonnes, 0) * 1000;
    else
      v_kind_cap_kg := coalesce(v_wh.dry_capacity_tonnes, 0) * 1000;
    end if;

    if p_movement_type = 'out' then
      if p_quantity_kg > v_posted_kind_kg then
        raise exception 'Stock-out quantity exceeds posted % balance.', p_storage_kind using errcode = 'AG301';
      end if;
      if v_bay_id is not null and p_quantity_kg > coalesce(v_bay_stock, 0) then
        raise exception 'Stock-out quantity exceeds selected bay balance.' using errcode = 'AG301';
      end if;
    else
      if v_kind_cap_kg > 0 and (v_posted_kind_kg + p_quantity_kg) > v_kind_cap_kg then
        raise exception 'Posted stock-in exceeds available % capacity.', p_storage_kind using errcode = 'AG302';
      end if;
    end if;

    if v_bay_id is not null then
      v_balance_after := case
        when p_movement_type = 'in' then coalesce(v_bay_stock, 0) + p_quantity_kg
        else greatest(0, coalesce(v_bay_stock, 0) - p_quantity_kg)
      end;
      update inventory.bay_profiles
      set current_stock_kg = v_balance_after
      where id = v_bay_id;
    else
      v_balance_after := case
        when p_movement_type = 'in' then v_posted_kind_kg + p_quantity_kg
        else greatest(0, v_posted_kind_kg - p_quantity_kg)
      end;
    end if;
  end if;

  v_move_code := 'MOV-' || pg_catalog.upper(pg_catalog.left(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 5));

  insert into inventory.stock_movements (
    warehouse_id, bay_id, recorded_by, movement_type, quantity, recorded_at,
    movement_code, lot_ref, commodity, owner_order_ref, bay_label,
    storage_kind, condition_note, posting_status, balance_after_kg, received_by_label
  )
  values (
    v_wh.id,
    v_bay_id,
    v_operator_id,
    p_movement_type,
    p_quantity_kg,
    pg_catalog.now(),
    v_move_code,
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_lot_ref, '')), 64), ''),
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_commodity, '')), 80), ''),
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_owner_order_ref, '')), 120), ''),
    v_clean_bay,
    p_storage_kind,
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_condition_note, '')), 240), ''),
    p_posting_status,
    v_balance_after,
    nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_received_by_label, '')), 120), '')
  )
  returning id into v_move_id;

  return v_move_id;
end;
$$;

revoke all on function inventory.record_warehouse_stock_movement(text, text, numeric, text, text, text, text, text, text, text)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function inventory.record_warehouse_stock_movement(text, text, numeric, text, text, text, text, text, text, text) to agritech_runtime;

commit;
