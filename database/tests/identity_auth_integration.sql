-- REVIEW ONLY. Run after migrations 004-006 only on a disposable PostgreSQL/Supabase-local
-- database or an explicitly approved fresh development database. Fixtures and role grants roll back.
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
  if to_regclass('identity.users') is null
    or to_regclass('identity.firebase_identities') is null
    or to_regclass('identity.password_credentials') is null
    or to_regclass('identity.sessions') is null
    or to_regclass('identity.firebase_verification_challenges') is null then
    raise exception 'migration 004 prerequisites are missing';
  end if;
  if exists (
    select 1 from identity.firebase_identities
    where firebase_uid like 'auth-it-firebase-%'
      or phone_number in ('+94700000001', '+94700000002')
  ) or exists (
    select 1 from identity.firebase_verification_challenges
    where token_hash in (
      pg_catalog.decode(pg_catalog.repeat('01', 32), 'hex'),
      pg_catalog.decode(pg_catalog.repeat('02', 32), 'hex'),
      pg_catalog.decode(pg_catalog.repeat('03', 32), 'hex'),
      pg_catalog.decode(pg_catalog.repeat('06', 32), 'hex'),
      pg_catalog.decode(pg_catalog.repeat('07', 32), 'hex')
    )
  ) or exists (
    select 1 from identity.sessions
    where token_hash in (
      pg_catalog.decode(pg_catalog.repeat('02', 32), 'hex'),
      pg_catalog.decode(pg_catalog.repeat('04', 32), 'hex'),
      pg_catalog.decode(pg_catalog.repeat('05', 32), 'hex')
    )
  ) or exists (
    select 1 from auth.users
    where identity.normalize_mobile(phone) in ('+94700000001', '+94700000002')
  ) or exists (
    select 1 from identity.profiles
    where identity.normalize_mobile(contact_no) in ('+94700000001', '+94700000002')
  ) then
    raise exception 'integration fixture UID or phone already exists; choose a fresh disposable database';
  end if;
end
$$;

set local role agritech_api;

do $$
declare
  created_user_id uuid;
  session_expiry timestamptz;
  rotated_expiry timestamptz;
  expected_password_hash text :=
    '$argon2id$v=19$m=65536,t=3,p=1$MDEyMzQ1Njc4OWFiY2RlZg$' || pg_catalog.repeat('A', 43);
  replacement_hash text :=
    '$argon2id$v=19$m=65536,t=3,p=1$MDEyMzQ1Njc4OWFiY2RlZg$' || pg_catalog.repeat('B', 43);
  final_hash text :=
    '$argon2id$v=19$m=65536,t=3,p=1$MDEyMzQ1Njc4OWFiY2RlZg$' || pg_catalog.repeat('C', 43);
  challenge_hash bytea := pg_catalog.decode(pg_catalog.repeat('01', 32), 'hex');
  retry_hash bytea := pg_catalog.decode(pg_catalog.repeat('02', 32), 'hex');
  recovery_hash bytea := pg_catalog.decode(pg_catalog.repeat('03', 32), 'hex');
  session_hash bytea := pg_catalog.decode(pg_catalog.repeat('04', 32), 'hex');
  rotated_hash bytea := pg_catalog.decode(pg_catalog.repeat('05', 32), 'hex');
  second_recovery_hash bytea := pg_catalog.decode(pg_catalog.repeat('06', 32), 'hex');
  unknown_recovery_hash bytea := pg_catalog.decode(pg_catalog.repeat('07', 32), 'hex');
  row_count integer;
  current_version bigint;
  denied_role text;
begin
  if exists (
    select 1
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'identity'
      and c.relname in ('users', 'firebase_identities', 'password_credentials', 'sessions', 'firebase_verification_challenges')
      and (
        has_table_privilege(current_user, c.oid, 'select')
        or has_table_privilege(current_user, c.oid, 'insert')
        or has_table_privilege(current_user, c.oid, 'update')
        or has_table_privilege(current_user, c.oid, 'delete')
        or has_table_privilege(current_user, c.oid, 'truncate')
        or has_table_privilege(current_user, c.oid, 'references')
        or has_table_privilege(current_user, c.oid, 'trigger')
        or has_any_column_privilege(current_user, c.oid, 'select')
        or has_any_column_privilege(current_user, c.oid, 'insert')
        or has_any_column_privilege(current_user, c.oid, 'update')
        or has_any_column_privilege(current_user, c.oid, 'references')
      )
  ) then
    raise exception 'runtime role unexpectedly has direct credential-table access';
  end if;
  if exists (
      select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      cross join (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
      where n.nspname = 'identity'
        and p.proname in (
          'create_firebase_challenge', 'register_firebase_identity',
          'lookup_password_credential', 'recover_password_with_firebase',
          'create_session', 'lookup_session', 'rotate_session',
          'revoke_session', 'normalize_mobile'
        )
        and has_function_privilege(roles.role_name, p.oid, 'execute')
    ) or exists (
      select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
      where n.nspname = 'identity'
        and p.proname in (
          'create_firebase_challenge', 'register_firebase_identity',
          'lookup_password_credential', 'recover_password_with_firebase',
          'create_session', 'lookup_session', 'rotate_session',
          'revoke_session', 'normalize_mobile'
        )
        and acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
    ) then
    raise exception 'a client role or PUBLIC can execute an authentication function';
  end if;

  perform identity.create_firebase_challenge_with_roles(
    'auth-it-firebase-primary', '+94700000001', 'registration', challenge_hash, true
  );
  foreach denied_role in array array[
    'transport_requester', 'financial_institution', 'regulatory_authority', 'exporter',
    'input_manufacturer', 'super_admin', 'agriculture_officer', 'land_registry_officer',
    'environmental_officer', 'consumer_affairs_officer', 'bank_officer', 'auditor', 'unknown'
  ]::text[] loop
    begin
      perform * from identity.register_firebase_identity(
        challenge_hash, expected_password_hash, 'Auth integration user', array[denied_role], session_hash
      );
      raise exception 'non-public registration role % unexpectedly succeeded', denied_role;
    exception when invalid_parameter_value then
      null;
    end;
  end loop;
  begin
    perform * from identity.register_firebase_identity(
      challenge_hash, expected_password_hash, 'Auth integration user', array['farmer', 'auditor'], session_hash
    );
    raise exception 'mixed public and privileged registration roles unexpectedly succeeded';
  exception when invalid_parameter_value then
    null;
  end;
  select registration.user_id, registration.expires_at
into created_user_id, session_expiry
from identity.register_firebase_identity(
    challenge_hash, expected_password_hash, 'Auth integration user',
    array['farmer', 'landowner', 'seller', 'buyer', 'vehicle_owner', 'driver', 'warehouse_operator'],
    session_hash
) as registration;

  if created_user_id is null or session_expiry <= pg_catalog.statement_timestamp()
    or session_expiry > pg_catalog.statement_timestamp() + interval '8 hours' then
    raise exception 'registration did not atomically create an eight-hour session';
  end if;

  perform pg_catalog.set_config('request.jwt.claim.sub', created_user_id::text, true);
  select count(*) into row_count
  from identity.profiles
  where id = created_user_id and contact_no = '+94700000001' and status = 'active';
  if row_count <> 1 then
    raise exception 'registration did not create its RLS-visible profile';
  end if;
  select count(*) into row_count
  from identity.user_roles
  where user_id = created_user_id and role_code in (
    'farmer', 'landowner', 'seller', 'buyer', 'vehicle_owner', 'driver', 'warehouse_operator'
  );
  if row_count <> 7 then
    raise exception 'registration did not atomically assign the selected roles';
  end if;
  select count(*) into row_count
  from identity.lookup_password_credential('+94 7 0000 0001') as credential
  where credential.user_id = created_user_id
    and credential.password_hash = expected_password_hash
    and credential.auth_version = 1;
  if row_count <> 1 then
    raise exception 'normalized phone lookup did not return the Argon2id credential and version';
  end if;
  if not exists (
    select 1 from identity.lookup_session(session_hash) as session
    where session.user_id = created_user_id and session.expires_at = session_expiry
  ) then
    raise exception 'registration did not atomically create its hashed session';
  end if;
  begin
    perform * from identity.register_firebase_identity(
      challenge_hash, expected_password_hash, 'Replay user', array['farmer'], retry_hash
    );
    raise exception 'registration challenge replay unexpectedly succeeded';
  exception when sqlstate '28000' then
    null;
  end;

  perform identity.create_firebase_challenge(
    'auth-it-firebase-primary', '+94700000002', 'registration', retry_hash
  );
  begin
    perform * from identity.register_firebase_identity(
      retry_hash, expected_password_hash, 'Duplicate Firebase user', array['farmer'], rotated_hash
    );
    raise exception 'duplicate Firebase UID unexpectedly succeeded';
  exception when unique_violation then
    null;
  end;
  begin
    perform * from identity.register_firebase_identity(
      retry_hash, expected_password_hash, 'Duplicate Firebase retry', array['farmer'], rotated_hash
    );
    raise exception 'duplicate Firebase UID unexpectedly succeeded on retry';
  exception
    when unique_violation then
      null;
    when sqlstate '28000' then
      raise exception 'failed registration consumed its verification challenge';
  end;

  begin
    perform count(*) from identity.password_credentials;
    raise exception 'direct password credential access unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform count(*) from identity.sessions;
    raise exception 'direct session access unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform count(*) from identity.firebase_verification_challenges;
    raise exception 'direct challenge access unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;

  perform identity.create_firebase_challenge(
    'auth-it-firebase-primary', '+94700000001', 'recovery', recovery_hash
  );
  if not identity.recover_password_with_firebase(recovery_hash, replacement_hash) then
    raise exception 'verified recovery did not update the existing identity';
  end if;
  select credential.auth_version into current_version
  from identity.lookup_password_credential('+94700000001') as credential
  where credential.user_id = created_user_id;
  if current_version <> 2 then
    raise exception 'recovery did not increment the authentication version';
  end if;
  if exists (select 1 from identity.lookup_session(session_hash) as active_session) then
    raise exception 'password recovery did not revoke the existing session';
  end if;
  begin
    perform identity.create_session(created_user_id, 1, rotated_hash);
    raise exception 'login with a pre-reset credential version unexpectedly succeeded';
  exception when serialization_failure then
    null;
  end;

  session_expiry := identity.create_session(created_user_id, 2, rotated_hash);
  if session_expiry > pg_catalog.statement_timestamp() + interval '8 hours' then
    raise exception 'new session exceeds the eight-hour lifetime';
  end if;
  rotated_expiry := identity.rotate_session(rotated_hash, retry_hash);
  if rotated_expiry <> session_expiry
    or exists (select 1 from identity.lookup_session(rotated_hash) as active_session)
    or not exists (select 1 from identity.lookup_session(retry_hash) as active_session) then
    raise exception 'session rotation failed or extended the eight-hour lifetime';
  end if;

  perform identity.create_firebase_challenge(
    'auth-it-firebase-primary', '+94700000001', 'recovery', second_recovery_hash
  );
  if not identity.recover_password_with_firebase(second_recovery_hash, final_hash) then
    raise exception 'second recovery did not update the account';
  end if;
  if exists (select 1 from identity.lookup_session(retry_hash) as active_session) then
    raise exception 'password reset raced with session creation and left a session active';
  end if;
  begin
    perform identity.create_session(created_user_id, 2, retry_hash);
    raise exception 'session creation with a stale auth version unexpectedly succeeded';
  exception when serialization_failure then
    null;
  end;

  perform identity.create_firebase_challenge(
    'auth-it-firebase-unknown', '+94700000002', 'recovery', unknown_recovery_hash
  );
  if identity.recover_password_with_firebase(unknown_recovery_hash, final_hash) then
    raise exception 'recovery unexpectedly found an account for an unlinked Firebase identity';
  end if;
  begin
    perform identity.recover_password_with_firebase(unknown_recovery_hash, final_hash);
    raise exception 'unknown-account recovery challenge was not consumed';
  exception when sqlstate '28000' then
    null;
  end;
end
$$;

reset role;

do $$
declare
  created_user_id uuid;
  row_count integer;
begin
  select count(*) into row_count
  from identity.firebase_verification_challenges
  where token_hash in (
    pg_catalog.decode(pg_catalog.repeat('01', 32), 'hex'),
    pg_catalog.decode(pg_catalog.repeat('03', 32), 'hex'),
    pg_catalog.decode(pg_catalog.repeat('06', 32), 'hex'),
    pg_catalog.decode(pg_catalog.repeat('07', 32), 'hex')
  );
  if row_count <> 0 then
    raise exception 'a successfully used verification challenge remains';
  end if;
  if not exists (
    select 1
    from identity.firebase_verification_challenges
    where token_hash = pg_catalog.decode(pg_catalog.repeat('02', 32), 'hex')
  ) then
    raise exception 'failed registration did not roll back challenge consumption';
  end if;

  select p.id into created_user_id
  from identity.profiles p
  where p.contact_no = '+94700000001';
  if created_user_id is null or not exists (
    select 1
    from identity.firebase_identities fi
    join identity.password_credentials pc on pc.user_id = fi.user_id
    join identity.users u on u.id = fi.user_id
    where fi.user_id = created_user_id
      and fi.firebase_uid = 'auth-it-firebase-primary'
      and fi.phone_number = '+94700000001'
      and pc.password_hash =
        '$argon2id$v=19$m=65536,t=3,p=1$MDEyMzQ1Njc4OWFiY2RlZg$' || pg_catalog.repeat('C', 43)
      and u.auth_version = 3
  ) then
    raise exception 'administrator could not verify the final identity and recovery state';
  end if;

  select count(*) into row_count
  from identity.sessions s
  where s.user_id = created_user_id
    and s.revoked_at is not null;
  if row_count <> 2 then
    raise exception 'password recovery did not revoke all created sessions';
  end if;
end
$$;

rollback;

select count(*) = 0 as firebase_identity_fixture_rolled_back
from identity.firebase_identities
where firebase_uid like 'auth-it-firebase-%'
   or phone_number in ('+94700000001', '+94700000002');

select count(*) = 0 as internal_identity_fixture_rolled_back
from identity.users u join identity.profiles p on p.id = u.id
where p.contact_no = '+94700000001';

select coalesce((
  select m.set_option
  from pg_auth_members m
  where m.member = (select oid from pg_roles where rolname = current_user)
    and m.roleid = (select oid from pg_roles where rolname = 'agritech_api')
), false) = :'prior_api_set_option'::boolean as temporary_api_membership_rolled_back;
