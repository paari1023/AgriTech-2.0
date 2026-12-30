-- REVIEW ONLY: Do NOT execute against shared database automatically.
-- 020_google_maps_place_fields.sql
-- Additive, nullable columns for Google Place IDs and coordinate fetch timestamps.
-- Does NOT store Google routes, distance, or duration.
-- Existing rows are untouched.
begin;

do $$
begin
  if to_regrole('agritech_runtime') is null then
    raise exception 'agritech_runtime must exist before migration 020 is applied';
  end if;
  if to_regclass('logistics.deliveries') is null then
    raise exception 'logistics.deliveries must exist before migration 020 is applied';
  end if;
end
$$;

alter table logistics.deliveries
  add column if not exists pickup_place_id text,
  add column if not exists pickup_coords_fetched_at timestamptz,
  add column if not exists drop_place_id text,
  add column if not exists drop_coords_fetched_at timestamptz;

grant select (
  pickup_place_id,
  pickup_coords_fetched_at,
  drop_place_id,
  drop_coords_fetched_at
) on logistics.deliveries to agritech_runtime;

grant insert (
  pickup_place_id,
  pickup_coords_fetched_at,
  drop_place_id,
  drop_coords_fetched_at
) on logistics.deliveries to agritech_runtime;

grant update (
  pickup_place_id,
  pickup_coords_fetched_at,
  drop_place_id,
  drop_coords_fetched_at
) on logistics.deliveries to agritech_runtime;

commit;
