-- AgriTech migration 009: Logistics Vehicle Owner Workspace (additive schema, RLS, atomic RPCs).
-- REVIEW ONLY: do not apply to shared Supabase without explicit DBA approval.
begin;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 009 must be reviewed and applied by an approved database administrator';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'agritech_runtime')
    or not exists (select 1 from pg_roles where rolname = 'agritech_api') then
    raise exception 'restricted agritech_runtime and agritech_api roles must exist before migration 009';
  end if;
  if to_regprocedure('logistics.is_active_driver(uuid)') is null then
    raise exception 'migration 008 logistics driver objects must exist before migration 009';
  end if;
end
$$;

-- 1. Additive fleet metadata on logistics.vehicles (verification_status remains admin-owned)
alter table logistics.vehicles
  add column if not exists vehicle_name text,
  add column if not exists daily_rate numeric(16, 2) check (daily_rate is null or daily_rate >= 0),
  add column if not exists currency text not null default 'LKR',
  add column if not exists created_at timestamptz not null default pg_catalog.now(),
  add column if not exists updated_at timestamptz not null default pg_catalog.now();

-- 2. Vehicle rentals table owned by logistics module
create table if not exists logistics.vehicle_rentals (
  id uuid primary key default gen_random_uuid(),
  rental_code text,
  vehicle_id uuid not null references logistics.vehicles(id),
  owner_id uuid not null references identity.profiles(id),
  renter_id uuid not null references identity.profiles(id),
  start_at timestamptz not null,
  end_at timestamptz not null check (end_at > start_at),
  purpose text,
  daily_rate numeric(16, 2) not null check (daily_rate >= 0),
  total_amount numeric(16, 2) not null check (total_amount > 0),
  currency text not null default 'LKR',
  status text not null default 'pending'
    check (status in ('pending', 'active', 'completed', 'declined', 'cancelled')),
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'held', 'released', 'paid_out', 'refunded')),
  handover_at timestamptz,
  returned_at timestamptz,
  return_odometer_km numeric check (return_odometer_km is null or return_odometer_km >= 0),
  return_condition_note text,
  decline_reason text,
  receipt_reference text,
  paid_out_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

alter table logistics.vehicle_rentals enable row level security;
revoke all on table logistics.vehicle_rentals from public, anon, authenticated;
grant select, insert, update on table logistics.vehicle_rentals to service_role;

create unique index if not exists idx_logistics_vehicle_rentals_code
  on logistics.vehicle_rentals (rental_code)
  where rental_code is not null;

create index if not exists idx_logistics_vehicle_rentals_owner_status
  on logistics.vehicle_rentals (owner_id, status, created_at desc);

create index if not exists idx_logistics_vehicle_rentals_vehicle_active
  on logistics.vehicle_rentals (vehicle_id, status)
  where status = 'active';

create index if not exists idx_logistics_vehicle_rentals_renter
  on logistics.vehicle_rentals (renter_id);

-- 3. Helper check for active vehicle_owner role (invoker-safe, pinned search_path)
create or replace function logistics.is_active_vehicle_owner(p_user_id uuid)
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
      and ur.role_code = 'vehicle_owner'
  );
$$;

revoke all on function logistics.is_active_vehicle_owner(uuid)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function logistics.is_active_vehicle_owner(uuid) to agritech_runtime;

-- 4. Least-privilege runtime grants (explicit column grants only; verification_status is NOT updatable)
grant select (vehicle_name, daily_rate, currency, created_at, updated_at)
  on logistics.vehicles to agritech_runtime;

grant insert (
  owner_id, vehicle_no, vehicle_name, vehicle_type, capacity,
  operating_region, daily_rate, currency, availability
) on logistics.vehicles to agritech_runtime;

grant update (
  vehicle_no, vehicle_name, vehicle_type, capacity,
  operating_region, daily_rate, availability, updated_at
) on logistics.vehicles to agritech_runtime;

grant select (
  id, rental_code, vehicle_id, owner_id, renter_id, start_at, end_at,
  purpose, daily_rate, total_amount, currency, status, payment_status,
  handover_at, returned_at, return_odometer_km, return_condition_note,
  decline_reason, receipt_reference, paid_out_at, created_at, updated_at
) on logistics.vehicle_rentals to agritech_runtime;

revoke insert, update, delete on table logistics.vehicle_rentals from agritech_runtime;

-- 5. Row Level Security policies
-- Extend self-service profile update policy to cover active drivers AND active vehicle owners
drop policy if exists agritech_runtime_update_own_profile on identity.profiles;
create policy agritech_runtime_update_own_profile on identity.profiles
  for update to agritech_runtime
  using (
    id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and status = 'active'
    and (
      (select logistics.is_active_driver(id))
      or (select logistics.is_active_vehicle_owner(id))
    )
  )
  with check (
    id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and status = 'active'
    and (
      (select logistics.is_active_driver(id))
      or (select logistics.is_active_vehicle_owner(id))
    )
  );

drop policy if exists agritech_runtime_owner_insert_vehicles on logistics.vehicles;
create policy agritech_runtime_owner_insert_vehicles on logistics.vehicles
  for insert to agritech_runtime
  with check (
    owner_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and (select logistics.is_active_vehicle_owner(owner_id))
    and verification_status = 'pending'
  );

drop policy if exists agritech_runtime_owner_update_vehicles on logistics.vehicles;
create policy agritech_runtime_owner_update_vehicles on logistics.vehicles
  for update to agritech_runtime
  using (
    owner_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and (select logistics.is_active_vehicle_owner(owner_id))
  )
  with check (
    owner_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and (select logistics.is_active_vehicle_owner(owner_id))
  );

drop policy if exists agritech_runtime_owner_select_rentals on logistics.vehicle_rentals;
create policy agritech_runtime_owner_select_rentals on logistics.vehicle_rentals
  for select to agritech_runtime
  using (
    owner_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and (select logistics.is_active_vehicle_owner(owner_id))
  );

-- 6. Narrow SECURITY DEFINER helper to read renter display name & verification badge ONLY for owner's rentals
create or replace function logistics.get_owner_renter_summary(p_renter_id uuid)
returns table (
  display_name text,
  driver_verified boolean,
  avg_rating numeric
)
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_owner_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
begin
  if v_owner_id is null or p_renter_id is null or not logistics.is_active_vehicle_owner(v_owner_id) then
    return;
  end if;

  if not exists (
    select 1
    from logistics.vehicle_rentals vr
    where vr.owner_id = v_owner_id
      and vr.renter_id = p_renter_id
  ) then
    return;
  end if;

  return query
  select
    p.display_name,
    coalesce(dp.verification_status = 'verified', false) as driver_verified,
    (
      select pg_catalog.round(avg(dr.rating)::numeric, 1)
      from logistics.driver_reviews dr
      join logistics.deliveries d on d.id = dr.delivery_id
      where d.driver_id = p_renter_id
    ) as avg_rating
  from identity.profiles p
  left join identity.driver_profiles dp on dp.user_id = p.id
  where p.id = p_renter_id;
end;
$$;

revoke all on function logistics.get_owner_renter_summary(uuid)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function logistics.get_owner_renter_summary(uuid) to agritech_runtime;

-- 7. Atomic SECURITY DEFINER RPCs for rental lifecycle & dual Driver mode
create or replace function logistics.approve_vehicle_rental(p_rental_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_owner_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  v_rental logistics.vehicle_rentals%rowtype;
  v_vehicle logistics.vehicles%rowtype;
begin
  if v_owner_id is null or not logistics.is_active_vehicle_owner(v_owner_id) then
    raise exception 'Active vehicle owner role is required.' using errcode = '42501';
  end if;

  if p_rental_id is null then
    raise exception 'Rental ID is required.' using errcode = '22023';
  end if;

  select * into v_rental
  from logistics.vehicle_rentals
  where id = p_rental_id
  for update;

  if not found then
    raise exception 'Rental request not found.' using errcode = 'P0002';
  end if;

  if v_rental.owner_id is distinct from v_owner_id then
    raise exception 'You do not own this rental request.' using errcode = '42501';
  end if;

  if v_rental.status <> 'pending' then
    raise exception 'Only pending rental requests can be approved.' using errcode = 'AG201';
  end if;

  select * into v_vehicle
  from logistics.vehicles
  where id = v_rental.vehicle_id
  for update;

  if not found or v_vehicle.owner_id is distinct from v_owner_id then
    raise exception 'Vehicle not found for this owner.' using errcode = '42501';
  end if;

  if v_vehicle.verification_status <> 'verified' then
    raise exception 'Vehicle documents must be verified before approving a rental.' using errcode = 'AG202';
  end if;

  if exists (
    select 1
    from logistics.vehicle_rentals other
    where other.vehicle_id = v_rental.vehicle_id
      and other.id <> v_rental.id
      and other.status = 'active'
  ) then
    raise exception 'This vehicle already has an active rental in progress.' using errcode = 'AG201';
  end if;

  update logistics.vehicle_rentals
  set status = 'active',
      payment_status = case when payment_status = 'unpaid' then 'held' else payment_status end,
      handover_at = coalesce(handover_at, pg_catalog.now()),
      updated_at = pg_catalog.now()
  where id = p_rental_id;

  update logistics.vehicles
  set availability = false,
      updated_at = pg_catalog.now()
  where id = v_rental.vehicle_id;

  return p_rental_id;
end;
$$;

revoke all on function logistics.approve_vehicle_rental(uuid)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function logistics.approve_vehicle_rental(uuid) to agritech_runtime;

create or replace function logistics.decline_vehicle_rental(
  p_rental_id uuid,
  p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_owner_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  v_rental logistics.vehicle_rentals%rowtype;
begin
  if v_owner_id is null or not logistics.is_active_vehicle_owner(v_owner_id) then
    raise exception 'Active vehicle owner role is required.' using errcode = '42501';
  end if;

  if p_rental_id is null then
    raise exception 'Rental ID is required.' using errcode = '22023';
  end if;

  select * into v_rental
  from logistics.vehicle_rentals
  where id = p_rental_id
  for update;

  if not found then
    raise exception 'Rental request not found.' using errcode = 'P0002';
  end if;

  if v_rental.owner_id is distinct from v_owner_id then
    raise exception 'You do not own this rental request.' using errcode = '42501';
  end if;

  if v_rental.status <> 'pending' then
    raise exception 'Only pending rental requests can be declined.' using errcode = 'AG201';
  end if;

  update logistics.vehicle_rentals
  set status = 'declined',
      decline_reason = nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_reason, '')), 240), ''),
      updated_at = pg_catalog.now()
  where id = p_rental_id;

  return p_rental_id;
end;
$$;

revoke all on function logistics.decline_vehicle_rental(uuid, text)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function logistics.decline_vehicle_rental(uuid, text) to agritech_runtime;

create or replace function logistics.complete_vehicle_rental_return(
  p_rental_id uuid,
  p_odometer_km numeric default null,
  p_condition_note text default null
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_owner_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  v_rental logistics.vehicle_rentals%rowtype;
begin
  if v_owner_id is null or not logistics.is_active_vehicle_owner(v_owner_id) then
    raise exception 'Active vehicle owner role is required.' using errcode = '42501';
  end if;

  if p_rental_id is null then
    raise exception 'Rental ID is required.' using errcode = '22023';
  end if;

  if p_odometer_km is not null and p_odometer_km < 0 then
    raise exception 'Odometer reading cannot be negative.' using errcode = '22023';
  end if;

  select * into v_rental
  from logistics.vehicle_rentals
  where id = p_rental_id
  for update;

  if not found then
    raise exception 'Active rental not found.' using errcode = 'P0002';
  end if;

  if v_rental.owner_id is distinct from v_owner_id then
    raise exception 'You do not own this rental.' using errcode = '42501';
  end if;

  if v_rental.status <> 'active' then
    raise exception 'Only active rentals can be completed.' using errcode = 'AG201';
  end if;

  update logistics.vehicle_rentals
  set status = 'completed',
      payment_status = case when payment_status = 'held' then 'released' else payment_status end,
      returned_at = pg_catalog.now(),
      return_odometer_km = coalesce(p_odometer_km, return_odometer_km),
      return_condition_note = coalesce(
        nullif(pg_catalog.left(pg_catalog.btrim(coalesce(p_condition_note, '')), 300), ''),
        return_condition_note
      ),
      updated_at = pg_catalog.now()
  where id = p_rental_id;

  update logistics.vehicles
  set availability = true,
      updated_at = pg_catalog.now()
  where id = v_rental.vehicle_id
    and owner_id = v_owner_id;

  return 'completed';
end;
$$;

revoke all on function logistics.complete_vehicle_rental_return(uuid, numeric, text)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function logistics.complete_vehicle_rental_return(uuid, numeric, text) to agritech_runtime;

create or replace function logistics.set_vehicle_owner_driver_mode(p_enabled boolean)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_owner_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
begin
  if v_owner_id is null or not logistics.is_active_vehicle_owner(v_owner_id) then
    raise exception 'Active vehicle owner role is required.' using errcode = '42501';
  end if;

  if p_enabled then
    -- 'driver' is an allowed public self-service role; never grants privileged roles.
    insert into identity.user_roles (user_id, role_code)
    values (v_owner_id, 'driver')
    on conflict (user_id, role_code) do nothing;

    insert into identity.driver_profiles (user_id, is_available, updated_at)
    values (v_owner_id, true, pg_catalog.now())
    on conflict (user_id) do update
      set is_available = true,
          updated_at = pg_catalog.now();
    return true;
  end if;

  update identity.driver_profiles
  set is_available = false,
      updated_at = pg_catalog.now()
  where user_id = v_owner_id;

  return false;
end;
$$;

revoke all on function logistics.set_vehicle_owner_driver_mode(boolean)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function logistics.set_vehicle_owner_driver_mode(boolean) to agritech_runtime;

commit;
