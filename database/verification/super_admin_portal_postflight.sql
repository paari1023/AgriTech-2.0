-- Read-only postflight verification for migration 007_super_admin_portal.sql.
begin;
set transaction read only;

select n.nspname as schema_name, c.relname as table_name, c.relrowsecurity as rls_enabled,
       pg_get_userbyid(c.relowner) as owner,
       has_table_privilege('agritech_runtime', c.oid, 'select') as runtime_direct_select,
       has_table_privilege('public', c.oid, 'select') as public_select
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'identity'
  and c.relname in (
    'admin_sectors', 'admin_sector_roles', 'admin_units',
    'admin_assignments', 'admin_invitations', 'admin_access_requests'
  )
order by c.relname;

select p.proname,
       pg_get_userbyid(p.proowner) as owner,
       p.prosecdef as security_definer,
       array_to_string(p.proconfig, ',') as config,
       has_function_privilege('agritech_runtime', p.oid, 'execute') as runtime_exec,
       has_function_privilege('public', p.oid, 'execute') as public_exec,
       has_function_privilege('anon', p.oid, 'execute') as anon_exec,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'identity'
  and p.proname in (
    'assert_super_admin', 'write_admin_audit', 'validate_admin_permissions',
    'provision_super_admin', 'lookup_super_admin_credential',
    'record_admin_security_event', 'get_user_admin_context',
    'admin_overview_stats', 'admin_list_sectors', 'admin_create_sector',
    'admin_update_sector', 'admin_list_units', 'admin_create_unit',
    'admin_update_unit', 'admin_list_roles_and_permissions',
    'admin_set_role_permissions', 'admin_create_invitation',
    'admin_list_invitations', 'admin_resend_invitation',
    'admin_revoke_invitation', 'lookup_admin_invitation',
    'accept_admin_invitation_new_user', 'accept_admin_invitation_existing_user',
    'admin_list_administrators', 'admin_update_assignment',
    'admin_set_access_status', 'submit_staff_access_request',
    'list_active_sectors_for_request', 'admin_list_access_requests',
    'admin_review_access_request', 'admin_list_audit_logs'
  )
order by p.proname;

commit;
