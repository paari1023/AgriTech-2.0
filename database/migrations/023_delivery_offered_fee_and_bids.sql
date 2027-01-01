-- REVIEW ONLY: Do NOT execute against shared database automatically.
-- 023_delivery_offered_fee_and_bids.sql
-- Adds offered_fee on logistics.deliveries and logistics.delivery_bids for driver counter-bids.
begin;

do $$
begin
  if to_regrole('agritech_runtime') is null then
    raise exception 'agritech_runtime must exist before migration 023 is applied';
  end if;
  if to_regclass('logistics.deliveries') is null then
    raise exception 'logistics.deliveries must exist before migration 023 is applied';
  end if;
end
$$;

alter table logistics.deliveries
  add column if not exists offered_fee numeric check (offered_fee is null or offered_fee >= 0);

grant select (offered_fee) on logistics.deliveries to agritech_runtime;
grant insert (offered_fee) on logistics.deliveries to agritech_runtime;
grant update (offered_fee) on logistics.deliveries to agritech_runtime;

create table if not exists logistics.delivery_bids (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null references logistics.deliveries(id) on delete cascade,
  driver_id uuid not null references identity.profiles(id),
  bid_amount numeric not null check (bid_amount > 0),
  note text,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists delivery_bids_delivery_id_idx on logistics.delivery_bids (delivery_id);
create index if not exists delivery_bids_driver_id_idx on logistics.delivery_bids (driver_id);

alter table logistics.delivery_bids enable row level security;

revoke all on logistics.delivery_bids from public, anon, authenticated, service_role;
grant select, insert, update on logistics.delivery_bids to agritech_runtime;

drop policy if exists delivery_bids_select_participant on logistics.delivery_bids;
create policy delivery_bids_select_participant
  on logistics.delivery_bids
  for select to agritech_runtime
  using (
    driver_id::text = current_setting('request.jwt.claim.sub', true)
    or exists (
      select 1 from logistics.deliveries d
      where d.id = delivery_id
        and d.requester_id::text = current_setting('request.jwt.claim.sub', true)
    )
  );

drop policy if exists delivery_bids_insert_driver on logistics.delivery_bids;
create policy delivery_bids_insert_driver
  on logistics.delivery_bids
  for insert to agritech_runtime
  with check (driver_id::text = current_setting('request.jwt.claim.sub', true));

drop policy if exists delivery_bids_update_requester on logistics.delivery_bids;
create policy delivery_bids_update_requester
  on logistics.delivery_bids
  for update to agritech_runtime
  using (
    exists (
      select 1 from logistics.deliveries d
      where d.id = delivery_id
        and d.requester_id::text = current_setting('request.jwt.claim.sub', true)
    )
  )
  with check (
    exists (
      select 1 from logistics.deliveries d
      where d.id = delivery_id
        and d.requester_id::text = current_setting('request.jwt.claim.sub', true)
    )
  );

commit;
