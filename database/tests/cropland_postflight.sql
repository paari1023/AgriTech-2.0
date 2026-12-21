-- REVIEW ONLY: read-only postflight verification after applying migration 012.
\set ON_ERROR_STOP on

begin;
set transaction read only;

do $$
declare
  region_count integer;
  crop_profile_count integer;
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'postflight must run as an approved database administrator';
  end if;

  if not has_schema_privilege('agritech_runtime', 'crop_land', 'usage')
    or has_schema_privilege('agritech_runtime', 'crop_land', 'create')
    or has_schema_privilege('public', 'crop_land', 'usage') then
    raise exception 'crop_land schema privileges do not match the restricted runtime contract';
  end if;

  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'crop_land'
      and c.relkind in ('r', 'p')
      and not c.relrowsecurity
  ) then
    raise exception 'migration 012 left a crop_land table without RLS';
  end if;

  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'crop_land'
      and c.relkind in ('r', 'p')
      and (
        has_table_privilege('agritech_runtime', c.oid, 'delete')
        or has_table_privilege('agritech_runtime', c.oid, 'truncate')
        or has_table_privilege('public', c.oid, 'select')
        or has_any_column_privilege('public', c.oid, 'select')
      )
  ) then
    raise exception 'unexpected DELETE, TRUNCATE, or PUBLIC table privileges exist in crop_land';
  end if;

  if has_column_privilege('agritech_runtime', 'crop_land.land_plots', 'owner_id', 'update')
    or has_column_privilege('agritech_runtime', 'crop_land.land_agreements', 'farmer_id', 'update')
    or has_column_privilege('agritech_runtime', 'crop_land.cultivation_plans', 'farmer_id', 'update')
    or has_column_privilege('agritech_runtime', 'crop_land.crops', 'plan_id', 'update') then
    raise exception 'immutable ownership/foreign-key columns must not be updatable by agritech_runtime';
  end if;

  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'crop_land'
      and (
        not p.prosecdef
        or p.proconfig is null
        or array_to_string(p.proconfig, ',') not like '%search_path=pg_catalog, crop_land%'
        or p.proowner in (select oid from pg_roles where rolname in ('agritech_runtime', 'agritech_api'))
      )
  ) then
    raise exception 'crop_land functions must be administrator-owned SECURITY DEFINER with pinned search_path';
  end if;

  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    cross join (values ('anon'), ('authenticated'), ('service_role')) callers(role_name)
    where n.nspname = 'crop_land'
      and has_function_privilege(callers.role_name, p.oid, 'execute')
  ) or exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
    where n.nspname = 'crop_land'
      and acl.grantee in (0, (select oid from pg_roles where rolname = 'agritech_api'))
      and acl.privilege_type = 'EXECUTE'
  ) then
    raise exception 'PUBLIC, client roles, or agritech_api directly hold EXECUTE on a crop_land function';
  end if;

  select count(*) into region_count from crop_land.region_profiles;
  select count(*) into crop_profile_count from crop_land.crop_profiles;
  if region_count < 4 or crop_profile_count < 9 then
    raise exception 'expected seeded region_profiles and crop_profiles are missing';
  end if;
end
$$;

commit;

select 'migration 012 postflight passed' as status;
