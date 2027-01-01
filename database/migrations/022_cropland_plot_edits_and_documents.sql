-- REVIEW ONLY: Do NOT execute against the shared database automatically.
-- 022_cropland_plot_edits_and_documents.sql
-- Removes latitude/longitude columns from crop_land.land_plots, adds structured
-- 3-line / Google Maps address fields and land registration & ownership document
-- metadata columns, and grants agritech_runtime UPDATE privileges on editable
-- plot detail columns under existing owner-scoped RLS.
begin;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 022 must be reviewed/applied by an approved database administrator';
  end if;

  if to_regclass('crop_land.land_plots') is null then
    raise exception 'crop_land.land_plots must exist before migration 022';
  end if;

  if not exists (
    select 1 from pg_roles
    where rolname = 'agritech_runtime' and not rolcanlogin and not rolsuper
      and not rolcreatedb and not rolcreaterole and not rolreplication
      and not rolbypassrls and not rolinherit
  ) then
    raise exception 'restricted agritech_runtime role is required';
  end if;
end
$$;

alter table crop_land.land_plots
  drop constraint if exists land_plots_coordinates_pair_chk,
  drop column if exists latitude,
  drop column if exists longitude,
  add column if not exists address_line1 text not null default '',
  add column if not exists address_line2 text not null default '',
  add column if not exists address_city text not null default '',
  add column if not exists address_postal_code text not null default '',
  add column if not exists location_place_id text not null default '',
  add column if not exists land_registration_doc_name text not null default '',
  add column if not exists land_registration_doc_mime text not null default '',
  add column if not exists land_registration_doc_sha256 text not null default '',
  add column if not exists land_ownership_doc_name text not null default '',
  add column if not exists land_ownership_doc_mime text not null default '',
  add column if not exists land_ownership_doc_sha256 text not null default '';

grant select (
  address_line1,
  address_line2,
  address_city,
  address_postal_code,
  location_place_id,
  land_registration_doc_name,
  land_registration_doc_mime,
  land_registration_doc_sha256,
  land_ownership_doc_name,
  land_ownership_doc_mime,
  land_ownership_doc_sha256
) on crop_land.land_plots to agritech_runtime;

grant insert (
  address_line1,
  address_line2,
  address_city,
  address_postal_code,
  location_place_id,
  land_registration_doc_name,
  land_registration_doc_mime,
  land_registration_doc_sha256,
  land_ownership_doc_name,
  land_ownership_doc_mime,
  land_ownership_doc_sha256
) on crop_land.land_plots to agritech_runtime;

grant update (
  region_id,
  title,
  location_address,
  extent,
  extent_unit,
  soil_type,
  irrigation_source,
  description,
  address_line1,
  address_line2,
  address_city,
  address_postal_code,
  location_place_id,
  land_registration_doc_name,
  land_registration_doc_mime,
  land_registration_doc_sha256,
  land_ownership_doc_name,
  land_ownership_doc_mime,
  land_ownership_doc_sha256
) on crop_land.land_plots to agritech_runtime;

commit;
