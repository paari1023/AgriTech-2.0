-- REVIEW ONLY: read-only postflight verification after applying migration 013.
\set ON_ERROR_STOP on

begin;
set transaction read only;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'postflight must run as an approved database administrator';
  end if;

  if to_regclass('crop_land.agronomic_tasks') is null
    or to_regclass('crop_land.soil_readings') is null
    or to_regclass('crop_land.input_applications') is null then
    raise exception 'one or more migration 013 tables are missing';
  end if;

  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'crop_land'
      and c.relname in ('agronomic_tasks', 'soil_readings', 'input_applications')
      and not c.relrowsecurity
  ) then
    raise exception 'RLS is not enabled on all migration 013 tables';
  end if;

  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'crop_land'
      and c.relname in ('agronomic_tasks', 'soil_readings', 'input_applications')
      and (
        has_table_privilege('agritech_runtime', c.oid, 'delete')
        or has_table_privilege('agritech_runtime', c.oid, 'truncate')
        or has_table_privilege('public', c.oid, 'select')
        or has_any_column_privilege('public', c.oid, 'select')
      )
  ) then
    raise exception 'unexpected DELETE, TRUNCATE, or PUBLIC access exists on migration 013 tables';
  end if;

  if has_column_privilege('agritech_runtime', 'crop_land.agronomic_tasks', 'crop_id', 'update')
    or has_column_privilege('agritech_runtime', 'crop_land.agronomic_tasks', 'auto_generated', 'update')
    or has_any_column_privilege('agritech_runtime', 'crop_land.soil_readings', 'update')
    or has_any_column_privilege('agritech_runtime', 'crop_land.input_applications', 'update') then
    raise exception 'append-only or immutable columns on migration 013 tables are unexpectedly updatable';
  end if;

  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'crop_land'
      and p.proname in ('can_read_plot_soil', 'can_record_plot_soil', 'max_safe_harvest_date', 'can_read_harvest_passport', 'get_harvest_passport_bundle')
      and (
        not p.prosecdef
        or p.proconfig is null
        or array_to_string(p.proconfig, ',') not like '%search_path=pg_catalog, crop_land%'
        or p.proowner in (select oid from pg_roles where rolname in ('agritech_runtime', 'agritech_api'))
      )
  ) then
    raise exception 'migration 013 SECURITY DEFINER functions lack pinned search_path or administrator ownership';
  end if;

  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    cross join (values ('anon'), ('authenticated'), ('service_role')) callers(role_name)
    where n.nspname = 'crop_land'
      and p.proname in ('can_read_plot_soil', 'can_record_plot_soil', 'max_safe_harvest_date', 'can_read_harvest_passport', 'get_harvest_passport_bundle')
      and has_function_privilege(callers.role_name, p.oid, 'execute')
  ) or exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
    where n.nspname = 'crop_land'
      and p.proname in ('can_read_plot_soil', 'can_record_plot_soil', 'max_safe_harvest_date', 'can_read_harvest_passport', 'get_harvest_passport_bundle')
      and acl.grantee in (0, (select oid from pg_roles where rolname = 'agritech_api'))
      and acl.privilege_type = 'EXECUTE'
  ) then
    raise exception 'PUBLIC, client roles, or agritech_api directly hold EXECUTE on migration 013 functions';
  end if;
end
$$;

commit;

select 'migration 013 postflight passed' as status;
