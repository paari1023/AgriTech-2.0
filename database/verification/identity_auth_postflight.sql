-- READ ONLY. Run after 004_firebase_go_auth.sql is approved and applied.
begin;
set transaction read only;

select r.rolname,
       r.rolcanlogin,
       r.rolsuper,
       r.rolcreatedb,
       r.rolcreaterole,
       r.rolreplication,
       r.rolbypassrls,
       r.rolinherit
from pg_roles r
where r.rolname in ('agritech_runtime', 'agritech_api')
order by r.rolname;

select count(*) = 0 as profiles_missing_internal_identity,
       (select count(*) from identity.users) = (select count(*) from identity.profiles)
         as every_internal_identity_has_one_profile,
       to_regclass('auth.users') is not null as legacy_supabase_auth_table_retained
from identity.profiles p
left join identity.users u on u.id = p.id
where u.id is null;

select c.conname,
       c.confrelid = 'identity.users'::regclass as profile_points_to_internal_identity,
       c.confrelid <> 'auth.users'::regclass as profile_no_longer_depends_on_supabase_auth,
       pg_get_constraintdef(c.oid) as definition
from pg_constraint c
where c.conrelid = 'identity.profiles'::regclass
  and c.contype = 'f'
  and c.conkey = array[
    (select a.attnum::smallint
     from pg_attribute a
     where a.attrelid = 'identity.profiles'::regclass
       and a.attname = 'id'
       and a.attnum > 0
       and not a.attisdropped)
  ]::smallint[];

select c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as force_rls,
       pg_get_userbyid(c.relowner) as owner
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'identity'
  and c.relname in ('users', 'firebase_identities', 'password_credentials', 'sessions', 'firebase_verification_challenges')
order by c.relname;

select count(*) = 5 as all_auth_tables_have_rls
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'identity'
  and c.relname in ('users', 'firebase_identities', 'password_credentials', 'sessions', 'firebase_verification_challenges')
  and c.relrowsecurity;

select count(*) = 0 as auth_tables_have_no_direct_policies
from pg_policies
where schemaname = 'identity'
  and tablename in ('users', 'firebase_identities', 'password_credentials', 'sessions', 'firebase_verification_challenges');

select role_name,
       has_table_privilege(role_name, 'identity.users', 'select') as can_select_users,
       has_table_privilege(role_name, 'identity.firebase_identities', 'select') as can_select_firebase_identities,
       has_table_privilege(role_name, 'identity.password_credentials', 'select') as can_select_password_hashes,
       has_table_privilege(role_name, 'identity.sessions', 'select') as can_select_session_rows,
       has_table_privilege(role_name, 'identity.firebase_verification_challenges', 'select') as can_select_challenge_rows,
       has_any_column_privilege(role_name, 'identity.password_credentials', 'select') as can_select_any_password_column,
       has_any_column_privilege(role_name, 'identity.sessions', 'select') as can_select_any_session_column
from (values ('agritech_runtime'), ('agritech_api'), ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
order by role_name;

select role_name,
       count(*) filter (where
         has_table_privilege(role_name, c.oid, 'select')
         or has_table_privilege(role_name, c.oid, 'insert')
         or has_table_privilege(role_name, c.oid, 'update')
         or has_table_privilege(role_name, c.oid, 'delete')
         or has_table_privilege(role_name, c.oid, 'truncate')
         or has_table_privilege(role_name, c.oid, 'references')
         or has_table_privilege(role_name, c.oid, 'trigger')
         or has_any_column_privilege(role_name, c.oid, 'select')
         or has_any_column_privilege(role_name, c.oid, 'insert')
         or has_any_column_privilege(role_name, c.oid, 'update')
         or has_any_column_privilege(role_name, c.oid, 'references')) = 0 as no_direct_table_access
from (values ('agritech_runtime'), ('agritech_api'), ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
cross join pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'identity'
  and c.relname in ('users', 'firebase_identities', 'password_credentials', 'sessions', 'firebase_verification_challenges')
group by role_name
order by role_name;

select function_name,
       has_function_privilege('agritech_runtime', function_name::text, 'execute') as runtime_can_execute,
       has_function_privilege('agritech_api', function_name::text, 'execute') as api_can_execute,
       has_function_privilege('anon', function_name::text, 'execute') as anon_can_execute,
       has_function_privilege('authenticated', function_name::text, 'execute') as authenticated_can_execute,
       has_function_privilege('service_role', function_name::text, 'execute') as service_role_can_execute,
       exists (
         select 1
         from pg_proc p
         cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
         where p.oid = functions.function_name::oid
           and acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
       ) as public_can_execute
from (values
  ('identity.create_firebase_challenge(text,text,text,bytea)'::regprocedure),
  ('identity.register_firebase_identity(bytea,text,text,text[],bytea)'::regprocedure),
  ('identity.lookup_password_credential(text)'::regprocedure),
  ('identity.recover_password_with_firebase(bytea,text)'::regprocedure),
  ('identity.create_session(uuid,bigint,bytea)'::regprocedure),
  ('identity.lookup_session(bytea)'::regprocedure),
  ('identity.rotate_session(bytea,bytea)'::regprocedure),
  ('identity.revoke_session(bytea)'::regprocedure)
) as functions(function_name)
order by function_name::text;

with registration_function as (
  select pg_get_functiondef(
    'identity.register_firebase_identity(bytea,text,text,text[],bytea)'::regprocedure
  ) as definition
)
select definition like '%not between 1 and 7%' as role_limit_is_seven,
       definition like all (array[
         '%farmer%', '%landowner%', '%seller%', '%buyer%',
         '%vehicle_owner%', '%driver%', '%warehouse_operator%'
       ]) as all_public_roles_are_supported,
       not (definition like any (array[
         '%transport_requester%', '%financial_institution%', '%regulatory_authority%',
         '%exporter%', '%input_manufacturer%', '%super_admin%',
         '%agriculture_officer%', '%land_registry_officer%', '%environmental_officer%',
         '%consumer_affairs_officer%', '%bank_officer%', '%auditor%'
       ])) as no_other_role_is_public
from registration_function;

select count(*) = 8 as expected_definer_functions_exist,
       coalesce(bool_and(p.prosecdef), false) as all_auth_functions_are_security_definer,
       coalesce(bool_and(p.proconfig is not null and array_to_string(p.proconfig, ',') like '%search_path%'), false)
         as all_auth_functions_pin_search_path
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'identity'
  and p.proname in (
    'create_firebase_challenge', 'register_firebase_identity',
    'lookup_password_credential', 'recover_password_with_firebase',
    'create_session', 'lookup_session', 'rotate_session', 'revoke_session'
  );

select (select count(*) from identity.firebase_identities) = 0 as no_legacy_firebase_links_created,
       (select count(*) from identity.password_credentials) = 0 as no_legacy_passwords_created,
       (select count(*) from identity.sessions) = 0 as no_legacy_sessions_created,
       (select count(*) from identity.firebase_verification_challenges) = 0 as no_challenges_preexisting;

select pg_get_constraintdef(c.oid) as argon2id_password_format_constraint
from pg_constraint c
where c.conrelid = 'identity.password_credentials'::regclass
  and c.conname = 'password_credentials_password_hash_check';

commit;
