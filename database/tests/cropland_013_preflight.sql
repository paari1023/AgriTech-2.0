-- REVIEW ONLY: read-only preflight before applying migration 013 as an approved administrator.
\set ON_ERROR_STOP on

begin;
set transaction read only;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'preflight must run as an approved database administrator';
  end if;

  if to_regprocedure('crop_land.current_actor_uuid()') is null
    or to_regclass('crop_land.land_plots') is null
    or to_regclass('crop_land.crops') is null
    or to_regclass('crop_land.harvests') is null then
    raise exception 'migration 012 crop_land objects must exist before migration 013';
  end if;

  if to_regclass('crop_land.agronomic_tasks') is not null
    or to_regclass('crop_land.soil_readings') is not null
    or to_regclass('crop_land.input_applications') is not null then
    raise exception 'one or more migration 013 tables already exist';
  end if;

  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'crop_land'
      and c.relkind in ('r', 'p')
      and not c.relrowsecurity
  ) then
    raise exception 'all existing crop_land tables must have RLS enabled';
  end if;
end
$$;

commit;

select 'migration 013 preflight passed' as status;
