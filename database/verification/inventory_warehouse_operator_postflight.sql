-- Read-only postflight verification for migration 010_inventory_warehouse_operator.sql.
begin;
set transaction read only;

-- 1. Verify RLS enabled, ownership, no public SELECT, and no runtime DELETE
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
where n.nspname = 'inventory'
  and c.relname in ('warehouses', 'bay_profiles', 'storage_bookings', 'stock_movements', 'alert_thresholds')
order by c.relname;

-- 2. Confirm operator runtime cannot self-verify warehouses or directly insert/update stock_movements
select has_column_privilege('agritech_runtime', 'inventory.warehouses', 'verification_status', 'update')
         as runtime_can_update_warehouse_verification,
       has_table_privilege('agritech_runtime', 'inventory.warehouses', 'update')
         or has_any_column_privilege('agritech_runtime', 'inventory.warehouses', 'update')
         as runtime_can_direct_update_warehouses,
       has_table_privilege('agritech_runtime', 'inventory.stock_movements', 'insert')
         or has_any_column_privilege('agritech_runtime', 'inventory.stock_movements', 'insert')
         as runtime_can_direct_insert_movements,
       has_table_privilege('agritech_runtime', 'inventory.storage_bookings', 'update')
         or has_any_column_privilege('agritech_runtime', 'inventory.storage_bookings', 'update')
         as runtime_can_direct_update_bookings;

-- 3. Verify function ownership, search_path, SECURITY DEFINER, and EXECUTE privileges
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
where n.nspname = 'inventory'
  and p.proname in (
    'is_active_warehouse_operator',
    'save_warehouse_settings',
    'record_warehouse_stock_movement'
  )
order by p.proname;

commit;
