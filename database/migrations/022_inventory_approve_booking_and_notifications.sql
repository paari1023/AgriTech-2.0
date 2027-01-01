-- AgriTech migration 022: Inventory Storage Booking Approval & Operator Notifications
-- Supports:
--   1. Warehouse operator approving & allocating buyer storage requests (inventory.approve_storage_booking)
--   2. Automatic notifications to warehouse operator on new buyer storage requests & deallocation requests
--
-- REVIEW ONLY: do not apply to shared Supabase without explicit DBA approval.
begin;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 022 must be reviewed and applied by an approved database administrator';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'agritech_runtime')
    or not exists (select 1 from pg_roles where rolname = 'agritech_api') then
    raise exception 'restricted agritech_runtime and agritech_api roles must exist before migration 022';
  end if;
  if to_regprocedure('inventory.is_active_warehouse_operator(uuid)') is null then
    raise exception 'migration 010 objects must exist before migration 022';
  end if;
end
$$;

-- ============================================================================
-- 1. Approve & allocate a buyer's storage booking request
-- ============================================================================
create or replace function inventory.approve_storage_booking(
  p_booking_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_operator_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  v_status text;
  v_requester_id uuid;
  v_requested_qty numeric;
  v_warehouse_name text;
begin
  if v_operator_id is null or not inventory.is_active_warehouse_operator(v_operator_id) then
    raise exception 'Active warehouse operator role is required.' using errcode = '42501';
  end if;

  if p_booking_id is null then
    raise exception 'Booking ID is required.' using errcode = '22023';
  end if;

  select sb.status, sb.requester_id, sb.requested_qty, w.warehouse_name
  into v_status, v_requester_id, v_requested_qty, v_warehouse_name
  from inventory.storage_bookings sb
  join inventory.warehouses w on w.id = sb.warehouse_id
  where sb.id = p_booking_id
    and w.operator_id = v_operator_id
  for update of sb;

  if not found then
    raise exception 'Storage booking not found for your warehouse.' using errcode = 'P0002';
  end if;

  if lower(coalesce(v_status, '')) not in ('requested', 'pending', 'planned', 'rejected', 'declined') then
    raise exception 'Storage booking cannot be approved in its current status.' using errcode = 'AG305';
  end if;

  update inventory.storage_bookings
  set status = 'allocated',
      allocated_qty = requested_qty
  where id = p_booking_id;

  -- Notify the buyer that their storage booking has been approved & allocated
  insert into identity.notifications (user_id, notif_type, subject_ref, message, sent_datetime, channel, read_status)
  values (
    v_requester_id,
    'storage_booking_allocated',
    p_booking_id::text,
    'Your storage request of ' || pg_catalog.round(coalesce(v_requested_qty, 0), 1)::text ||
      ' kg at ' || coalesce(v_warehouse_name, 'the warehouse') || ' has been approved and allocated.',
    pg_catalog.now(),
    'in_app',
    false
  );

  return true;
end;
$$;

revoke all on function inventory.approve_storage_booking(uuid)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function inventory.approve_storage_booking(uuid)
  to agritech_runtime;

-- ============================================================================
-- 1b. Decline a buyer's storage booking request
-- ============================================================================
create or replace function inventory.decline_storage_booking(
  p_booking_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_operator_id uuid := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  v_status text;
  v_requester_id uuid;
  v_requested_qty numeric;
  v_warehouse_name text;
begin
  if v_operator_id is null or not inventory.is_active_warehouse_operator(v_operator_id) then
    raise exception 'Active warehouse operator role is required.' using errcode = '42501';
  end if;

  if p_booking_id is null then
    raise exception 'Booking ID is required.' using errcode = '22023';
  end if;

  select sb.status, sb.requester_id, sb.requested_qty, w.warehouse_name
  into v_status, v_requester_id, v_requested_qty, v_warehouse_name
  from inventory.storage_bookings sb
  join inventory.warehouses w on w.id = sb.warehouse_id
  where sb.id = p_booking_id
    and w.operator_id = v_operator_id
  for update of sb;

  if not found then
    raise exception 'Storage booking not found for your warehouse.' using errcode = 'P0002';
  end if;

  if lower(coalesce(v_status, '')) not in ('requested', 'pending', 'planned', 'allocated', 'confirmed', 'active') then
    raise exception 'Storage booking cannot be declined in its current status.' using errcode = 'AG305';
  end if;

  update inventory.storage_bookings
  set status = 'rejected',
      allocated_qty = 0
  where id = p_booking_id;

  insert into identity.notifications (user_id, notif_type, subject_ref, message, sent_datetime, channel, read_status)
  values (
    v_requester_id,
    'storage_booking_declined',
    p_booking_id::text,
    'Your storage request of ' || pg_catalog.round(coalesce(v_requested_qty, 0), 1)::text ||
      ' kg at ' || coalesce(v_warehouse_name, 'the warehouse') || ' was declined.',
    pg_catalog.now(),
    'in_app',
    false
  );

  return true;
end;
$$;

revoke all on function inventory.decline_storage_booking(uuid)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function inventory.decline_storage_booking(uuid)
  to agritech_runtime;

-- ============================================================================
-- 2. Notify warehouse operator on new buyer storage request / deallocation request
-- ============================================================================
create or replace function inventory.notify_operator_on_storage_booking_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_operator_id uuid;
  v_warehouse_name text;
  v_booking_code text;
begin
  select w.operator_id, w.warehouse_name
  into v_operator_id, v_warehouse_name
  from inventory.warehouses w
  where w.id = new.warehouse_id;

  if v_operator_id is null then
    return new;
  end if;

  v_booking_code := coalesce(nullif(new.booking_code, ''), 'BKG-' || pg_catalog.upper(pg_catalog.left(new.id::text, 5)));

  if tg_op = 'INSERT' and lower(coalesce(new.status, 'requested')) in ('requested', 'pending', 'planned') then
    insert into identity.notifications (user_id, notif_type, subject_ref, message, sent_datetime, channel, read_status)
    values (
      v_operator_id,
      'storage_booking_requested',
      new.id::text,
      'New storage request ' || v_booking_code || ' (' ||
        pg_catalog.round(coalesce(new.requested_qty, 0), 1)::text || ' kg) for ' ||
        coalesce(v_warehouse_name, 'your warehouse') || '.',
      pg_catalog.now(),
      'in_app',
      false
    );
  elsif tg_op = 'UPDATE'
    and lower(coalesce(new.status, '')) = 'deallocation_requested'
    and lower(coalesce(old.status, '')) <> 'deallocation_requested' then
    insert into identity.notifications (user_id, notif_type, subject_ref, message, sent_datetime, channel, read_status)
    values (
      v_operator_id,
      'storage_deallocation_requested',
      new.id::text,
      'Buyer requested deallocation for storage booking ' || v_booking_code || ' at ' ||
        coalesce(v_warehouse_name, 'your warehouse') || '.',
      pg_catalog.now(),
      'in_app',
      false
    );
  end if;

  return new;
end;
$$;

revoke all on function inventory.notify_operator_on_storage_booking_change()
  from public, anon, authenticated, service_role, agritech_api;

drop trigger if exists trg_inventory_notify_operator_on_booking on inventory.storage_bookings;
create trigger trg_inventory_notify_operator_on_booking
  after insert or update of status on inventory.storage_bookings
  for each row
  execute function inventory.notify_operator_on_storage_booking_change();

commit;
