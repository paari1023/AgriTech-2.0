-- REVIEW ONLY: proposed Firebase phone verification and Go-owned
-- password/session authentication. Do not apply without database-owner approval.
begin;

do $$
declare
  profile_id_attnum smallint;
  auth_profile_fk_count integer;
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 004 must be reviewed/applied by an approved database administrator';
  end if;
  if to_regclass('identity.profiles') is null or to_regclass('auth.users') is null then
    raise exception 'identity.profiles and auth.users must exist before migration 004';
  end if;
  if not exists (
    select 1 from pg_attribute
    where attrelid = 'auth.users'::regclass
      and attname = 'phone' and attnum > 0 and not attisdropped
  ) then
    raise exception 'auth.users.phone is required to reserve legacy phone numbers';
  end if;

  select attnum into profile_id_attnum
  from pg_attribute
  where attrelid = 'identity.profiles'::regclass
    and attname = 'id' and attnum > 0 and not attisdropped;

  select count(*) into auth_profile_fk_count
  from pg_constraint
  where conrelid = 'identity.profiles'::regclass
    and confrelid = 'auth.users'::regclass
    and contype = 'f'
    and cardinality(conkey) = 1
    and conkey[1] = profile_id_attnum;

  if auth_profile_fk_count <> 1 then
    raise exception 'expected exactly one identity.profiles.id foreign key to auth.users(id)';
  end if;

  if to_regclass('identity.users') is not null
    or to_regclass('identity.firebase_identities') is not null
    or to_regclass('identity.password_credentials') is not null
    or to_regclass('identity.sessions') is not null
    or to_regclass('identity.firebase_verification_challenges') is not null
    or to_regprocedure('identity.register_firebase_identity(bytea,text,text,text[],bytea)') is not null
    or to_regprocedure('identity.lookup_password_credential(text)') is not null
    or to_regprocedure('identity.recover_password_with_firebase(bytea,text)') is not null
    or to_regprocedure('identity.create_session(uuid,bigint,bytea)') is not null
    or to_regprocedure('identity.lookup_session(bytea)') is not null
    or to_regprocedure('identity.rotate_session(bytea,bytea)') is not null
    or to_regprocedure('identity.revoke_session(bytea)') is not null
    or to_regprocedure('identity.create_firebase_challenge(text,text,text,bytea)') is not null
    or to_regprocedure('identity.normalize_mobile(text)') is not null then
    raise exception 'one or more migration 004 objects already exist; inspect database state manually';
  end if;

  if not exists (
    select 1 from pg_roles
    where rolname = 'agritech_runtime' and not rolcanlogin and not rolsuper
      and not rolcreatedb and not rolcreaterole and not rolreplication
      and not rolbypassrls and not rolinherit
  ) then
    raise exception 'agritech_runtime is missing or has unsafe attributes';
  end if;
  if exists (
    select requested.rolname
    from (values ('agritech_api'), ('anon'), ('authenticated'), ('service_role')) as requested(rolname)
    where not exists (select 1 from pg_roles r where r.rolname = requested.rolname)
  ) then
    raise exception 'one or more expected Supabase/runtime roles are missing';
  end if;
  if exists (
    select 1 from pg_auth_members
    where member = (select oid from pg_roles where rolname = 'agritech_runtime')
  ) then
    raise exception 'agritech_runtime has unexpected role memberships';
  end if;
  if not exists (
    select 1 from pg_roles
    where rolname = 'agritech_api' and rolcanlogin and not rolsuper
      and not rolcreatedb and not rolcreaterole and not rolreplication
      and not rolbypassrls and rolinherit
  ) then
    raise exception 'agritech_api is missing or has unsafe attributes';
  end if;
  if not exists (
    select 1 from pg_auth_members m
    join pg_roles member_role on member_role.oid = m.member
    join pg_roles granted_role on granted_role.oid = m.roleid
    where member_role.rolname = 'agritech_api'
      and granted_role.rolname = 'agritech_runtime'
      and not m.admin_option
  ) then
    raise exception 'agritech_api must be a non-admin member of agritech_runtime';
  end if;
  if exists (
    select 1 from pg_auth_members m
    where m.member = (select oid from pg_roles where rolname = 'agritech_api')
      and m.roleid <> (select oid from pg_roles where rolname = 'agritech_runtime')
  ) then
    raise exception 'agritech_api has unexpected role memberships';
  end if;
  if exists (
    select 1
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'identity'
      and c.relname in ('users', 'firebase_identities', 'password_credentials', 'sessions', 'firebase_verification_challenges')
      and c.relowner in (select oid from pg_roles where rolname in ('agritech_runtime', 'agritech_api'))
  ) then
    raise exception 'runtime roles must not own migration 004 tables';
  end if;
end
$$;

create table identity.users (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  auth_version bigint not null default 1 check (auth_version > 0),
  created_at timestamptz not null default pg_catalog.now()
);

-- Existing profile UUIDs are copied without changing any identity or FK value.
insert into identity.users (id, created_at)
select p.id, p.reg_date
from identity.profiles p;

do $$
declare
  profile_id_attnum smallint;
  auth_fk record;
begin
  select attnum into profile_id_attnum
  from pg_attribute
  where attrelid = 'identity.profiles'::regclass
    and attname = 'id' and attnum > 0 and not attisdropped;

  for auth_fk in
    select conname
    from pg_constraint
    where conrelid = 'identity.profiles'::regclass
      and confrelid = 'auth.users'::regclass
      and contype = 'f'
      and cardinality(conkey) = 1
      and conkey[1] = profile_id_attnum
  loop
    execute format('alter table identity.profiles drop constraint %I', auth_fk.conname);
  end loop;
end
$$;

alter table identity.profiles
  add constraint profiles_id_internal_user_fkey
  foreign key (id) references identity.users(id);

create table identity.firebase_identities (
  user_id uuid primary key references identity.users(id),
  firebase_uid text not null unique
    check (
      firebase_uid = pg_catalog.btrim(firebase_uid)
      and pg_catalog.char_length(firebase_uid) between 1 and 128
      and firebase_uid !~ '[[:cntrl:]]'
    ),
  phone_number text not null unique check (phone_number ~ '^\+947[0-9]{8}$'),
  phone_verified_at timestamptz not null,
  created_at timestamptz not null default pg_catalog.now()
);

create table identity.password_credentials (
  user_id uuid primary key references identity.users(id),
  password_hash text not null check (
    password_hash ~
      '^\$argon2id\$v=19\$m=(194(5[6-9]|[6-9][0-9])|19[5-9][0-9]{2}|[2-9][0-9]{4}),t=(10|[2-9]),p=[1-8]\$[A-Za-z0-9+/]{22,}={0,2}\$[A-Za-z0-9+/]{43,}={0,2}$'
  ),
  updated_at timestamptz not null default pg_catalog.now()
);

create table identity.sessions (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  user_id uuid not null references identity.users(id),
  auth_version bigint not null check (auth_version > 0),
  token_hash bytea not null unique check (pg_catalog.octet_length(token_hash) = 32),
  created_at timestamptz not null default pg_catalog.statement_timestamp(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (expires_at > created_at),
  check (expires_at <= created_at + interval '8 hours'),
  check (revoked_at is null or revoked_at >= created_at)
);

create index sessions_active_user_expiry_idx
  on identity.sessions (user_id, expires_at)
  where revoked_at is null;

create table identity.firebase_verification_challenges (
  token_hash bytea primary key check (pg_catalog.octet_length(token_hash) = 32),
  firebase_uid text not null
    check (
      firebase_uid = pg_catalog.btrim(firebase_uid)
      and pg_catalog.char_length(firebase_uid) between 1 and 128
      and firebase_uid !~ '[[:cntrl:]]'
    ),
  phone_number text not null check (phone_number ~ '^\+947[0-9]{8}$'),
  purpose text not null check (purpose in ('registration', 'recovery')),
  created_at timestamptz not null default pg_catalog.statement_timestamp(),
  expires_at timestamptz not null,
  check (expires_at > created_at),
  check (expires_at <= created_at + interval '5 minutes')
);

create index firebase_challenges_expiry_idx
  on identity.firebase_verification_challenges (expires_at);

alter table identity.users enable row level security;
alter table identity.firebase_identities enable row level security;
alter table identity.password_credentials enable row level security;
alter table identity.sessions enable row level security;
alter table identity.firebase_verification_challenges enable row level security;

revoke all on table identity.users, identity.firebase_identities,
  identity.password_credentials, identity.sessions, identity.firebase_verification_challenges
  from public, anon, authenticated, service_role, agritech_runtime, agritech_api;

create function identity.normalize_mobile(p_phone text)
returns text
language sql
immutable
strict
parallel safe
set search_path = pg_catalog, pg_temp
as $$
  with compact as (
    select pg_catalog.regexp_replace(pg_catalog.btrim(p_phone), '[[:space:]()-]', '', 'g') as value
  )
  select case
    when value ~ '^07[0-9]{8}$' then '+94' || pg_catalog.substr(value, 2)
    when value ~ '^947[0-9]{8}$' then '+' || value
    when value ~ '^\+947[0-9]{8}$' then value
    else null
  end
  from compact
$$;

create function identity.create_firebase_challenge(
  p_firebase_uid text,
  p_phone text,
  p_purpose text,
  p_token_hash bytea
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
declare
  normalized_phone text;
begin
  if p_firebase_uid is null or p_firebase_uid <> pg_catalog.btrim(p_firebase_uid)
    or pg_catalog.char_length(p_firebase_uid) not between 1 and 128
    or p_firebase_uid ~ '[[:cntrl:]]'
    or p_purpose not in ('registration', 'recovery')
    or p_token_hash is null or pg_catalog.octet_length(p_token_hash) <> 32 then
    raise exception using errcode = '22023', message = 'invalid Firebase challenge parameters';
  end if;
  normalized_phone := identity.normalize_mobile(p_phone);
  if normalized_phone is null or normalized_phone <> p_phone then
    raise exception using errcode = '22023', message = 'phone number must be normalized E.164';
  end if;

  delete from identity.firebase_verification_challenges
  where expires_at <= pg_catalog.statement_timestamp();

  insert into identity.firebase_verification_challenges
    (token_hash, firebase_uid, phone_number, purpose, expires_at)
  values
    (p_token_hash, p_firebase_uid, normalized_phone, p_purpose,
      pg_catalog.statement_timestamp() + interval '5 minutes');
end
$$;

create function identity.register_firebase_identity(
  p_challenge_hash bytea,
  p_password_hash text,
  p_display_name text,
  p_roles text[],
  p_session_hash bytea
)
returns table (user_id uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
declare
  new_user_id uuid;
  verified_uid text;
  verified_phone text;
  clean_display_name text;
  inserted_roles integer;
begin
  if p_challenge_hash is null or pg_catalog.octet_length(p_challenge_hash) <> 32
    or p_session_hash is null or pg_catalog.octet_length(p_session_hash) <> 32 then
    raise exception using errcode = '22023', message = 'invalid registration challenge or session';
  end if;
  if p_password_hash is null or p_password_hash !~
    '^\$argon2id\$v=19\$m=(194(5[6-9]|[6-9][0-9])|19[5-9][0-9]{2}|[2-9][0-9]{4}),t=(10|[2-9]),p=[1-8]\$[A-Za-z0-9+/]{22,}={0,2}\$[A-Za-z0-9+/]{43,}={0,2}$' then
    raise exception using errcode = '22023', message = 'password must use the approved Argon2id format';
  end if;
  clean_display_name := pg_catalog.btrim(p_display_name);
  if clean_display_name is null or pg_catalog.char_length(clean_display_name) not between 2 and 100 then
    raise exception using errcode = '22023', message = 'display name must contain 2 to 100 characters';
  end if;
  if p_roles is null or pg_catalog.cardinality(p_roles) not between 1 and 6
    or exists (
      select 1 from pg_catalog.unnest(p_roles) as requested(code)
      where code not in ('farmer', 'landowner', 'buyer', 'vehicle_owner', 'driver', 'warehouse_operator')
    )
    or pg_catalog.cardinality(p_roles) <> (
      select count(distinct code) from pg_catalog.unnest(p_roles) as requested(code)
    ) then
    raise exception using errcode = '22023', message = 'one or more registration roles are invalid';
  end if;

  delete from identity.firebase_verification_challenges challenge
  where challenge.token_hash = p_challenge_hash
    and challenge.purpose = 'registration'
    and challenge.expires_at > pg_catalog.statement_timestamp()
  returning challenge.firebase_uid, challenge.phone_number
    into verified_uid, verified_phone;
  if not found then
    raise exception using errcode = '28000', message = 'registration challenge is invalid or expired';
  end if;

  -- Legacy Supabase users remain unlinked; a matching legacy number is reserved.
  if exists (
    select 1 from auth.users old_user
    where identity.normalize_mobile(old_user.phone) = verified_phone
  ) or exists (
    select 1 from identity.profiles old_profile
    where identity.normalize_mobile(old_profile.contact_no) = verified_phone
  ) then
    raise exception using errcode = '23505', message = 'phone is claimed by a legacy account';
  end if;

  insert into identity.users default values returning id into new_user_id;
  insert into identity.firebase_identities (user_id, firebase_uid, phone_number, phone_verified_at)
  values (new_user_id, verified_uid, verified_phone, pg_catalog.statement_timestamp());
  insert into identity.password_credentials (user_id, password_hash)
  values (new_user_id, p_password_hash);
  insert into identity.profiles (id, display_name, contact_no, account_type, status)
  values (new_user_id, clean_display_name, verified_phone, 'person', 'active');
  insert into identity.persons (user_id) values (new_user_id);

  insert into identity.user_roles (user_id, role_code)
  select new_user_id, requested.code
  from pg_catalog.unnest(p_roles) as requested(code)
  join identity.roles role on role.code = requested.code;
  get diagnostics inserted_roles = row_count;
  if inserted_roles <> pg_catalog.cardinality(p_roles) then
    raise exception using errcode = '22023', message = 'a registration role is unavailable';
  end if;

  insert into identity.farmer_profiles (user_id)
  select new_user_id where 'farmer' = any(p_roles);
  insert into identity.buyer_profiles (user_id)
  select new_user_id where 'buyer' = any(p_roles);
  insert into identity.driver_profiles (user_id)
  select new_user_id where 'driver' = any(p_roles);

  insert into identity.sessions (user_id, auth_version, token_hash, expires_at)
  values (new_user_id, 1, p_session_hash, pg_catalog.statement_timestamp() + interval '8 hours')
  returning identity.sessions.expires_at into expires_at;

  user_id := new_user_id;
  return next;
end
$$;

create function identity.lookup_password_credential(p_phone text)
returns table (user_id uuid, password_hash text, auth_version bigint)
language sql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
  select fi.user_id, pc.password_hash, u.auth_version
  from identity.firebase_identities fi
  join identity.password_credentials pc on pc.user_id = fi.user_id
  join identity.users u on u.id = fi.user_id
  join identity.profiles p on p.id = fi.user_id
  where fi.phone_number = identity.normalize_mobile(p_phone)
    and p.status = 'active'
$$;

create function identity.recover_password_with_firebase(
  p_challenge_hash bytea,
  p_password_hash text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
declare
  verified_uid text;
  verified_phone text;
  target_user_id uuid;
begin
  if p_challenge_hash is null or pg_catalog.octet_length(p_challenge_hash) <> 32
    or p_password_hash is null or p_password_hash !~
      '^\$argon2id\$v=19\$m=(194(5[6-9]|[6-9][0-9])|19[5-9][0-9]{2}|[2-9][0-9]{4}),t=(10|[2-9]),p=[1-8]\$[A-Za-z0-9+/]{22,}={0,2}\$[A-Za-z0-9+/]{43,}={0,2}$' then
    raise exception using errcode = '22023', message = 'invalid Firebase recovery parameters';
  end if;

  delete from identity.firebase_verification_challenges challenge
  where challenge.token_hash = p_challenge_hash
    and challenge.purpose = 'recovery'
    and challenge.expires_at > pg_catalog.statement_timestamp()
  returning challenge.firebase_uid, challenge.phone_number
    into verified_uid, verified_phone;
  if not found then
    raise exception using errcode = '28000', message = 'recovery challenge is invalid or expired';
  end if;

  select fi.user_id into target_user_id
  from identity.firebase_identities fi
  where fi.firebase_uid = verified_uid and fi.phone_number = verified_phone;
  if target_user_id is null then
    return false;
  end if;

  perform 1 from identity.users u where u.id = target_user_id for update;
  if not found then
    return false;
  end if;
  update identity.password_credentials
  set password_hash = p_password_hash, updated_at = pg_catalog.statement_timestamp()
  where identity.password_credentials.user_id = target_user_id;
  if not found then
    return false;
  end if;
  update identity.users
  set auth_version = auth_version + 1
  where id = target_user_id;
  update identity.sessions
  set revoked_at = pg_catalog.statement_timestamp()
  where identity.sessions.user_id = target_user_id
    and identity.sessions.revoked_at is null;
  return true;
end
$$;

create function identity.create_session(
  p_user_id uuid,
  p_auth_version bigint,
  p_token_hash bytea
)
returns timestamptz
language plpgsql
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
declare
  current_auth_version bigint;
  new_expiry timestamptz;
begin
  if p_user_id is null or p_auth_version is null or p_auth_version < 1
    or p_token_hash is null or pg_catalog.octet_length(p_token_hash) <> 32 then
    raise exception using errcode = '22023', message = 'invalid session parameters';
  end if;
  select u.auth_version into current_auth_version
  from identity.users u
  join identity.profiles p on p.id = u.id
  where u.id = p_user_id and p.status = 'active'
  for update of u;
  if not found then
    raise exception using errcode = '28000', message = 'identity is unavailable';
  end if;
  if current_auth_version <> p_auth_version then
    raise exception using errcode = '40001', message = 'credentials changed during authentication';
  end if;
  new_expiry := pg_catalog.statement_timestamp() + interval '8 hours';
  insert into identity.sessions (user_id, auth_version, token_hash, expires_at)
  values (p_user_id, current_auth_version, p_token_hash, new_expiry);
  return new_expiry;
end
$$;

create function identity.lookup_session(p_token_hash bytea)
returns table (user_id uuid, expires_at timestamptz)
language sql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
  select s.user_id, s.expires_at
  from identity.sessions s
  join identity.users u on u.id = s.user_id and u.auth_version = s.auth_version
  join identity.profiles p on p.id = s.user_id
  where s.token_hash = p_token_hash
    and pg_catalog.octet_length(p_token_hash) = 32
    and s.revoked_at is null
    and s.expires_at > pg_catalog.statement_timestamp()
    and p.status = 'active'
$$;

create function identity.rotate_session(p_old_hash bytea, p_new_hash bytea)
returns timestamptz
language plpgsql
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
declare
  target_session_id uuid;
  target_expiry timestamptz;
begin
  if p_old_hash is null or pg_catalog.octet_length(p_old_hash) <> 32
    or p_new_hash is null or pg_catalog.octet_length(p_new_hash) <> 32 then
    raise exception using errcode = '28000', message = 'session is invalid or expired';
  end if;
  select s.id, s.expires_at into target_session_id, target_expiry
  from identity.sessions s
  join identity.users u on u.id = s.user_id and u.auth_version = s.auth_version
  join identity.profiles p on p.id = s.user_id
  where s.token_hash = p_old_hash
    and s.revoked_at is null
    and s.expires_at > pg_catalog.statement_timestamp()
    and p.status = 'active'
  for update of u, s;
  if not found then
    raise exception using errcode = '28000', message = 'session is invalid or expired';
  end if;
  update identity.sessions
  set token_hash = p_new_hash
  where id = target_session_id and revoked_at is null;
  return target_expiry;
end
$$;

create function identity.revoke_session(p_token_hash bytea)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
begin
  if p_token_hash is null or pg_catalog.octet_length(p_token_hash) <> 32 then
    return false;
  end if;
  update identity.sessions
  set revoked_at = pg_catalog.statement_timestamp()
  where token_hash = p_token_hash and revoked_at is null;
  return found;
end
$$;

revoke all on function identity.normalize_mobile(text) from public;
revoke all on function identity.create_firebase_challenge(text,text,text,bytea) from public;
revoke all on function identity.register_firebase_identity(bytea,text,text,text[],bytea) from public;
revoke all on function identity.lookup_password_credential(text) from public;
revoke all on function identity.recover_password_with_firebase(bytea,text) from public;
revoke all on function identity.create_session(uuid,bigint,bytea) from public;
revoke all on function identity.lookup_session(bytea) from public;
revoke all on function identity.rotate_session(bytea,bytea) from public;
revoke all on function identity.revoke_session(bytea) from public;

revoke all on function identity.create_firebase_challenge(text,text,text,bytea)
  from anon, authenticated, service_role, agritech_api;
revoke all on function identity.register_firebase_identity(bytea,text,text,text[],bytea)
  from anon, authenticated, service_role, agritech_api;
revoke all on function identity.lookup_password_credential(text)
  from anon, authenticated, service_role, agritech_api;
revoke all on function identity.recover_password_with_firebase(bytea,text)
  from anon, authenticated, service_role, agritech_api;
revoke all on function identity.create_session(uuid,bigint,bytea)
  from anon, authenticated, service_role, agritech_api;
revoke all on function identity.lookup_session(bytea)
  from anon, authenticated, service_role, agritech_api;
revoke all on function identity.rotate_session(bytea,bytea)
  from anon, authenticated, service_role, agritech_api;
revoke all on function identity.revoke_session(bytea)
  from anon, authenticated, service_role, agritech_api;

grant execute on function identity.create_firebase_challenge(text,text,text,bytea) to agritech_runtime;
grant execute on function identity.register_firebase_identity(bytea,text,text,text[],bytea) to agritech_runtime;
grant execute on function identity.lookup_password_credential(text) to agritech_runtime;
grant execute on function identity.recover_password_with_firebase(bytea,text) to agritech_runtime;
grant execute on function identity.create_session(uuid,bigint,bytea) to agritech_runtime;
grant execute on function identity.lookup_session(bytea) to agritech_runtime;
grant execute on function identity.rotate_session(bytea,bytea) to agritech_runtime;
grant execute on function identity.revoke_session(bytea) to agritech_runtime;

commit;
