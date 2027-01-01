-- REVIEW ONLY: Do NOT execute against shared database automatically.
-- 022_buyer_request_transport_rls.sql
-- Allows buyers to insert transport requests into logistics.deliveries
-- and view their own standalone/order-linked requests under agritech_runtime + RLS.
begin;

do $$
begin
  if to_regrole('agritech_runtime') is null then
    raise exception 'agritech_runtime must exist before migration 022 is applied';
  end if;
  if to_regclass('logistics.deliveries') is null then
    raise exception 'logistics.deliveries must exist before migration 022 is applied';
  end if;
end
$$;

grant insert (
  requester_id,
  harvest_order_id,
  delivery_status,
  vehicle_type,
  pickup_time,
  pickup_address,
  drop_address,
  notes,
  requested_date
) on logistics.deliveries to agritech_runtime;

grant select (
  id,
  requester_id,
  harvest_order_id,
  delivery_status,
  vehicle_type,
  pickup_time,
  pickup_address,
  drop_address,
  notes,
  requested_date,
  estimated_arrival_time
) on logistics.deliveries to agritech_runtime;

drop policy if exists deliveries_insert_requester on logistics.deliveries;
create policy deliveries_insert_requester
  on logistics.deliveries
  for insert to agritech_runtime
  with check (requester_id::text = current_setting('request.jwt.claim.sub', true));

commit;
