-- REVIEW ONLY: run after migration 005 as an approved database administrator.
\set ON_ERROR_STOP on

begin;
set transaction read only;

do $$
declare
  expected_roles text[] := array[
    'farmer', 'landowner', 'buyer', 'seller', 'transport_requester',
    'vehicle_owner', 'driver', 'warehouse_operator', 'financial_institution',
    'regulatory_authority', 'exporter', 'input_manufacturer', 'super_admin',
    'agriculture_officer', 'land_registry_officer', 'environmental_officer',
    'consumer_affairs_officer', 'bank_officer', 'auditor'
  ];
  role_count integer;
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'postflight must run as an approved database administrator';
  end if;
  select count(*) into role_count from identity.roles where code = any(expected_roles);
  if role_count <> cardinality(expected_roles) then
    raise exception 'expected role codes are missing after migration 005';
  end if;
  if not exists (
    select 1
    from pg_attribute a join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'identity'
      and c.relname = 'firebase_verification_challenges'
      and a.attname = 'development_roles_authorized'
      and a.atttypid = 'boolean'::regtype
      and a.attnotnull and not a.attisdropped
      and exists (
        select 1 from pg_attrdef d
        where d.adrelid = a.attrelid
          and d.adnum = a.attnum
          and pg_get_expr(d.adbin, d.adrelid) = 'false'
      )
  ) then
    raise exception 'challenge authorization flag is missing or not default false';
  end if;
  if exists (
    select 1
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'identity'
      and c.relname in ('users', 'firebase_identities', 'password_credentials', 'sessions', 'firebase_verification_challenges')
      and not c.relrowsecurity
  ) then
    raise exception 'migration 005 disabled RLS on a protected authentication table';
  end if;
  if exists (
    select 1
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'identity'
      and c.relname in ('users', 'firebase_identities', 'password_credentials', 'sessions', 'firebase_verification_challenges')
      and (
        has_table_privilege('agritech_runtime', c.oid, 'select')
        or has_table_privilege('agritech_runtime', c.oid, 'insert')
        or has_table_privilege('agritech_runtime', c.oid, 'update')
        or has_table_privilege('agritech_runtime', c.oid, 'delete')
        or has_any_column_privilege('agritech_runtime', c.oid, 'select')
        or has_any_column_privilege('agritech_runtime', c.oid, 'insert')
        or has_any_column_privilege('agritech_runtime', c.oid, 'update')
      )
  ) then
    raise exception 'runtime role has direct access to protected authentication tables';
  end if;
  if exists (
    select 1
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'identity'
      and p.proname in ('registration_mobile_available', 'create_firebase_challenge_with_roles', 'register_firebase_identity')
      and (
        not p.prosecdef
        or p.proconfig is null
        or array_to_string(p.proconfig, ',') not like '%search_path=pg_catalog, identity, pg_temp%'
        or p.proowner in (select oid from pg_roles where rolname in ('agritech_runtime', 'agritech_api'))
      )
  ) then
    raise exception 'registration functions are not owned by an administrator with a pinned search path';
  end if;
  if exists (
    select 1
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    cross join (values ('anon'), ('authenticated'), ('service_role')) callers(role_name)
    where n.nspname = 'identity'
      and p.proname in ('registration_mobile_available', 'create_firebase_challenge_with_roles', 'register_firebase_identity')
      and has_function_privilege(callers.role_name, p.oid, 'execute')
  ) or exists (
    select 1
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
    where n.nspname = 'identity'
      and p.proname in ('registration_mobile_available', 'create_firebase_challenge_with_roles', 'register_firebase_identity')
      and acl.grantee in (0, (select oid from pg_roles where rolname = 'agritech_api'))
      and acl.privilege_type = 'EXECUTE'
  ) then
    raise exception 'a client role or PUBLIC can execute a protected registration function';
  end if;
  if exists (
    select 1
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'identity'
      and p.proname in ('registration_mobile_available', 'create_firebase_challenge_with_roles', 'register_firebase_identity')
      and not has_function_privilege('agritech_runtime', p.oid, 'execute')
  ) then
    raise exception 'restricted runtime is missing a required registration function grant';
  end if;
end
$$;

commit;

select 'migration 005 postflight passed' as status;
