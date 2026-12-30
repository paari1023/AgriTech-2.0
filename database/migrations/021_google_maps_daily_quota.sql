-- REVIEW ONLY: Do NOT execute against shared database automatically.
-- 021_google_maps_daily_quota.sql
-- Tracks daily outbound Google Maps API calls per service (Pacific day).
-- Contains NO personal data.
begin;

do $$
begin
  if to_regrole('agritech_runtime') is null then
    raise exception 'agritech_runtime must exist before migration 021 is applied';
  end if;
end
$$;

create table if not exists logistics.maps_daily_quota (
  quota_day date not null,
  service text not null check (service in ('autocomplete', 'place_details', 'geocode', 'routes')),
  call_count integer not null default 0 check (call_count >= 0),
  capped boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (quota_day, service)
);

alter table logistics.maps_daily_quota enable row level security;

revoke all on logistics.maps_daily_quota from public, anon, authenticated, service_role;
grant select, insert, update on logistics.maps_daily_quota to agritech_runtime;

drop policy if exists maps_daily_quota_runtime_all on logistics.maps_daily_quota;
create policy maps_daily_quota_runtime_all
  on logistics.maps_daily_quota
  for all to agritech_runtime
  using (true)
  with check (true);

commit;
