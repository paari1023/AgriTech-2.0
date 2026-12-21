-- Read-only postflight verification for migration 011_fix_accept_admin_invitation_ambiguity.sql.
begin;
set transaction read only;

select c.conname as pk_constraint_name,
       pg_get_constraintdef(c.oid) as pk_definition
from pg_constraint c
where c.conrelid = 'identity.user_roles'::regclass
  and c.contype = 'p';

select p.proname,
       pg_get_userbyid(p.proowner) as owner,
       p.prosecdef as security_definer,
       array_to_string(p.proconfig, ',') as config,
       has_function_privilege('agritech_runtime', p.oid, 'execute') as runtime_exec,
       has_function_privilege('agritech_api', p.oid, 'execute') as api_direct_exec,
       has_function_privilege('public', p.oid, 'execute') as public_exec,
       has_function_privilege('anon', p.oid, 'execute') as anon_exec,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
       has_function_privilege('service_role', p.oid, 'execute') as service_role_exec,
       (pg_get_functiondef(p.oid) ilike '%on conflict on constraint user_roles_pkey do nothing%') as uses_pk_constraint_conflict,
       (pg_get_functiondef(p.oid) ilike '%on conflict (user_id, role_code)%') as has_ambiguous_on_conflict
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'identity'
  and p.oid = to_regprocedure('identity.accept_admin_invitation_new_user(bytea,text,bytea,text,text,bytea)');

commit;
