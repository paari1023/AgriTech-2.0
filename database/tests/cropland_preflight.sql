-- REVIEW ONLY: read-only preflight before applying migration 012 as an approved administrator.
\set ON_ERROR_STOP on

begin;
set transaction read only;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'preflight must run as an approved database administrator';
  end if;

  if to_regclass('crop_land.region_profiles') is null
    or to_regclass('crop_land.crop_profiles') is null
    or to_regclass('crop_land.land_plots') is null
    or to_regclass('crop_land.land_agreements') is null
    or to_regclass('crop_land.cultivation_plans') is null
    or to_regclass('crop_land.crops') is null
    or to_regclass('crop_land.crop_observations') is null
    or to_regclass('crop_land.harvests') is null then
    raise exception 'one or more crop_land baseline tables are missing';
  end if;

  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'crop_land'
      and c.relkind in ('r', 'p')
      and not c.relrowsecurity
  ) then
    raise exception 'one or more crop_land tables do not have RLS enabled';
  end if;

  if to_regprocedure('crop_land.current_actor_uuid()') is not null then
    raise exception 'migration 012 helper functions already exist';
  end if;

  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'crop_land'
      and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and (
        has_table_privilege('public', c.oid, 'select')
        or has_any_column_privilege('public', c.oid, 'select')
        or has_any_column_privilege('public', c.oid, 'insert')
      )
  ) then
    raise exception 'PUBLIC has unexpected privileges on crop_land';
  end if;
end
$$;

commit;

select 'migration 012 preflight passed' as status;
