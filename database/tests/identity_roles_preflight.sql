-- REVIEW ONLY: run before migration 005 as an approved database administrator.
\set ON_ERROR_STOP on

begin;
set transaction read only;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'preflight must run as an approved database administrator';
  end if;
  if to_regclass('identity.users') is null
    or to_regclass('identity.firebase_identities') is null
    or to_regclass('identity.password_credentials') is null
    or to_regclass('identity.sessions') is null
    or to_regclass('identity.firebase_verification_challenges') is null
    or to_regclass('identity.profiles') is null
    or to_regclass('auth.users') is null then
    raise exception 'migration 004 authentication schema is incomplete';
  end if;
  if to_regprocedure('identity.registration_mobile_available(text)') is not null
    or to_regprocedure('identity.create_firebase_challenge_with_roles(text,text,text,bytea,boolean)') is not null
    or exists (
      select 1 from pg_attribute
      where attrelid = 'identity.firebase_verification_challenges'::regclass
        and attname = 'development_roles_authorized'
        and attnum > 0 and not attisdropped
    ) then
    raise exception 'migration 005 appears partially or fully installed';
  end if;
  if exists (
    select 1
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'identity'
      and c.relname in ('users', 'firebase_identities', 'password_credentials', 'sessions', 'firebase_verification_challenges')
      and not c.relrowsecurity
  ) then
    raise exception 'RLS must remain enabled on every protected authentication table';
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
    raise exception 'runtime role has unexpected direct authentication-table access';
  end if;
end
$$;

commit;

select 'migration 005 preflight passed' as status;
