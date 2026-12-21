-- REVIEW ONLY. Run after migration 005 only on a disposable local database or
-- an explicitly approved fresh development database. Fixtures and role grants roll back.
\set ON_ERROR_STOP on

select coalesce((
  select m.set_option
  from pg_auth_members m
  where m.member = (select oid from pg_roles where rolname = current_user)
    and m.roleid = (select oid from pg_roles where rolname = 'agritech_api')
), false) as prior_api_set_option \gset

begin;
grant agritech_api to current_user with set true;

do $$
begin
  if exists (
    select 1 from identity.firebase_identities
    where firebase_uid in ('auth-roles-it-general', 'auth-roles-it-admin')
      or phone_number in ('+94700000011', '+94700000012')
  ) or exists (
    select 1 from identity.firebase_verification_challenges
    where token_hash in (
      pg_catalog.decode(pg_catalog.repeat('11', 32), 'hex'),
      pg_catalog.decode(pg_catalog.repeat('12', 32), 'hex')
    )
  ) or exists (
    select 1 from identity.sessions
    where token_hash in (
      pg_catalog.decode(pg_catalog.repeat('21', 32), 'hex'),
      pg_catalog.decode(pg_catalog.repeat('22', 32), 'hex')
    )
  ) or exists (
    select 1 from auth.users
    where identity.normalize_mobile(phone) in ('+94700000011', '+94700000012')
  ) or exists (
    select 1 from identity.profiles
    where identity.normalize_mobile(contact_no) in ('+94700000011', '+94700000012')
  ) then
    raise exception 'integration fixture UID or phone already exists; choose a fresh disposable database';
  end if;
end
$$;

set local role agritech_api;

do $$
declare
  general_user_id uuid;
  admin_user_id uuid;
  role_count integer;
  session_hash bytea := pg_catalog.decode(pg_catalog.repeat('21', 32), 'hex');
  admin_session_hash bytea := pg_catalog.decode(pg_catalog.repeat('22', 32), 'hex');
  general_challenge bytea := pg_catalog.decode(pg_catalog.repeat('11', 32), 'hex');
  admin_challenge bytea := pg_catalog.decode(pg_catalog.repeat('12', 32), 'hex');
  argon_hash text :=
    '$argon2id$v=19$m=65536,t=3,p=1$MDEyMzQ1Njc4OWFiY2RlZg$' || pg_catalog.repeat('A', 43);
  general_roles text[] := array[
    'farmer', 'landowner', 'buyer', 'seller', 'transport_requester',
    'vehicle_owner', 'driver', 'warehouse_operator', 'financial_institution',
    'regulatory_authority', 'exporter', 'input_manufacturer'
  ];
  officer_roles text[] := array[
    'super_admin', 'agriculture_officer', 'land_registry_officer',
    'environmental_officer', 'consumer_affairs_officer', 'bank_officer', 'auditor'
  ];
begin
  if not identity.registration_mobile_available('+94700000011') then
    raise exception 'new fixture phone unexpectedly unavailable';
  end if;
  if exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'identity'
      and c.relname in ('users', 'firebase_identities', 'password_credentials', 'sessions', 'firebase_verification_challenges')
      and (
        has_table_privilege(current_user, c.oid, 'select')
        or has_table_privilege(current_user, c.oid, 'insert')
        or has_table_privilege(current_user, c.oid, 'update')
        or has_table_privilege(current_user, c.oid, 'delete')
        or has_any_column_privilege(current_user, c.oid, 'select')
        or has_any_column_privilege(current_user, c.oid, 'insert')
        or has_any_column_privilege(current_user, c.oid, 'update')
      )
  ) then
    raise exception 'runtime role unexpectedly has direct credential-table access';
  end if;

  perform identity.create_firebase_challenge_with_roles(
    'auth-roles-it-general', '+94700000011', 'registration', general_challenge, false
  );
  begin
    perform * from identity.register_firebase_identity(
      general_challenge, argon_hash, 'General role tester', array['super_admin'], session_hash
    );
    raise exception 'unauthorized administrative role unexpectedly succeeded';
  exception when sqlstate 'AG001' then
    null;
  end;
  select registered.user_id into general_user_id
  from identity.register_firebase_identity(
    general_challenge, argon_hash, 'General role tester', general_roles, session_hash
  ) as registered;
  if general_user_id is null or identity.registration_mobile_available('+94700000011') then
    raise exception 'general role registration or duplicate mobile check failed';
  end if;

  perform identity.create_firebase_challenge_with_roles(
    'auth-roles-it-admin', '+94700000012', 'registration', admin_challenge, true
  );
  select registered.user_id into admin_user_id
  from identity.register_firebase_identity(
    admin_challenge, argon_hash, 'Authorized role tester', officer_roles, admin_session_hash
  ) as registered;
  if admin_user_id is null then
    raise exception 'authorized development role registration failed';
  end if;

  begin
    perform count(*) from identity.password_credentials;
    raise exception 'direct password credential access unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform count(*) from identity.firebase_verification_challenges;
    raise exception 'direct challenge access unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;

  perform pg_catalog.set_config('request.jwt.claim.sub', general_user_id::text, true);
  select count(*) into role_count
  from identity.user_roles
  where user_id = general_user_id and role_code = any(general_roles);
  if role_count <> cardinality(general_roles) then
    raise exception 'selected general roles were not persisted';
  end if;
  if not exists (select 1 from identity.lookup_session(session_hash) as s where s.user_id = general_user_id) then
    raise exception 'registration did not establish the authenticated session';
  end if;

  begin
    perform identity.create_firebase_challenge_with_roles(
      'auth-roles-it-admin', '+94700000012', 'recovery',
      pg_catalog.decode(pg_catalog.repeat('13', 32), 'hex'), true
    );
    raise exception 'development-role authorization was accepted for a recovery challenge';
  exception when invalid_parameter_value then
    null;
  end;
end
$$;

reset role;

do $$
declare
  general_user_id uuid;
  admin_user_id uuid;
begin
  select id into general_user_id from identity.profiles where contact_no = '+94700000011';
  select id into admin_user_id from identity.profiles where contact_no = '+94700000012';
  if general_user_id is null or admin_user_id is null then
    raise exception 'administrator could not verify the registered test identities';
  end if;
  if not exists (select 1 from identity.exporter_profiles where user_id = general_user_id)
    or not exists (select 1 from identity.input_manufacturers where user_id = general_user_id)
    or not exists (select 1 from identity.gov_profiles where user_id = general_user_id) then
    raise exception 'registration did not create an established role subtype profile';
  end if;
  if not exists (
    select 1 from identity.user_roles
    where user_id = admin_user_id and role_code = 'super_admin'
  ) then
    raise exception 'authorized development administrative roles were not persisted';
  end if;
end
$$;

rollback;

select count(*) = 0 as role_fixtures_rolled_back
from identity.firebase_identities
where firebase_uid in ('auth-roles-it-general', 'auth-roles-it-admin')
   or phone_number in ('+94700000011', '+94700000012');

select coalesce((
  select m.set_option
  from pg_auth_members m
  where m.member = (select oid from pg_roles where rolname = current_user)
    and m.roleid = (select oid from pg_roles where rolname = 'agritech_api')
), false) = :'prior_api_set_option'::boolean as temporary_api_membership_rolled_back;
