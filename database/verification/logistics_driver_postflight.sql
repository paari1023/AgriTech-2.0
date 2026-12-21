-- Read-only postflight verification for migration 008_logistics_driver.sql.
begin;
set transaction read only;

-- 1. Verify RLS enabled, table ownership, no public SELECT, and no runtime DELETE
select n.nspname as schema_name,
       c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       pg_get_userbyid(c.relowner) as owner,
       c.relowner not in (
         select oid from pg_roles where rolname in ('agritech_runtime', 'agritech_api')
       ) as owner_is_not_runtime,
       has_table_privilege('public', c.oid, 'select') as public_select,
       has_table_privilege('agritech_runtime', c.oid, 'delete') as runtime_delete
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where (n.nspname = 'logistics' and c.relname in (
        'vehicles', 'deliveries', 'optimized_routes', 'route_deliveries',
        'tracking_logs', 'handovers', 'driver_job_declines', 'gps_issue_reports'
      ))
   or (n.nspname = 'identity' and c.relname in ('driver_profiles', 'verification_documents', 'notifications'))
   or (n.nspname = 'payment' and c.relname in ('transactions', 'settlements'))
order by n.nspname, c.relname;

-- 2. Confirm driver runtime cannot self-verify license status or directly insert handovers
select has_column_privilege('agritech_runtime', 'identity.driver_profiles', 'verification_status', 'update')
         as runtime_can_update_verification_status,
       has_column_privilege('agritech_runtime', 'identity.driver_profiles', 'verified_at', 'update')
         as runtime_can_update_verified_at,
       has_column_privilege('agritech_runtime', 'identity.driver_profiles', 'licence_no', 'update')
         as runtime_can_update_licence_no,
       has_table_privilege('agritech_runtime', 'logistics.handovers', 'insert')
         or has_any_column_privilege('agritech_runtime', 'logistics.handovers', 'insert')
         as runtime_can_direct_insert_handovers;

-- 3. Verify function ownership, search_path, SECURITY DEFINER, and EXECUTE privileges across all roles
select p.proname,
       pg_get_userbyid(p.proowner) as owner,
       p.proowner not in (
         select oid from pg_roles where rolname in ('agritech_runtime', 'agritech_api')
       ) as owner_is_not_runtime,
       p.prosecdef as security_definer,
       array_to_string(p.proconfig, ',') as config,
       has_function_privilege('agritech_runtime', p.oid, 'execute') as runtime_exec,
       has_function_privilege('agritech_api', p.oid, 'execute') as api_effective_exec,
       exists (
         select 1
         from unnest(coalesce(p.proacl, array[]::aclitem[])) as item
         where item::text like 'agritech_api=%'
       ) as api_direct_grant,
       has_function_privilege('service_role', p.oid, 'execute') as service_role_exec,
       has_function_privilege('public', p.oid, 'execute') as public_exec,
       has_function_privilege('anon', p.oid, 'execute') as anon_exec,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'logistics'
  and p.proname in ('is_active_driver', 'accept_driver_offer', 'update_driver_delivery_status')
order by p.proname;

commit;
