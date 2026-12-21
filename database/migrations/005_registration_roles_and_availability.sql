-- REVIEW ONLY: expands self-registration roles and adds an account-availability
-- lookup plus Firebase-challenge-bound development role authorization.
begin;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 005 must be reviewed/applied by an approved database administrator';
  end if;
  if to_regclass('identity.users') is null
    or to_regclass('identity.firebase_identities') is null
    or to_regclass('identity.password_credentials') is null
    or to_regclass('identity.sessions') is null
    or to_regclass('identity.firebase_verification_challenges') is null
    or to_regclass('identity.profiles') is null
    or to_regclass('auth.users') is null then
    raise exception 'migration 004 authentication objects must exist before migration 005';
  end if;
  if to_regprocedure('identity.registration_mobile_available(text)') is not null
    or to_regprocedure('identity.create_firebase_challenge_with_roles(text,text,text,bytea,boolean)') is not null
    or exists (
      select 1
      from pg_attribute
      where attrelid = 'identity.firebase_verification_challenges'::regclass
        and attname = 'development_roles_authorized'
        and attnum > 0 and not attisdropped
    ) then
    raise exception 'one or more migration 005 objects already exist; inspect database state manually';
  end if;
  if not exists (
    select 1 from pg_roles
    where rolname = 'agritech_runtime' and not rolcanlogin and not rolsuper
      and not rolcreatedb and not rolcreaterole and not rolreplication
      and not rolbypassrls and not rolinherit
  ) or not exists (
    select 1 from pg_roles
    where rolname = 'agritech_api' and rolcanlogin and not rolsuper
      and not rolcreatedb and not rolcreaterole and not rolreplication
      and not rolbypassrls and rolinherit
  ) then
    raise exception 'restricted agritech_api/agritech_runtime roles are required';
  end if;
  if not exists (
    select 1
    from pg_auth_members m
    where m.member = (select oid from pg_roles where rolname = 'agritech_api')
      and m.roleid = (select oid from pg_roles where rolname = 'agritech_runtime')
      and not m.admin_option
  ) or exists (
    select 1 from pg_auth_members m
    where m.member = (select oid from pg_roles where rolname = 'agritech_api')
      and m.roleid <> (select oid from pg_roles where rolname = 'agritech_runtime')
  ) then
    raise exception 'agritech_api must have only its restricted agritech_runtime membership';
  end if;
  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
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

alter table identity.firebase_verification_challenges
  add column development_roles_authorized boolean not null default false;

insert into identity.roles (code, description) values
  ('farmer', 'Farmer'),
  ('landowner', 'Landowner'),
  ('buyer', 'Buyer'),
  ('seller', 'Seller'),
  ('transport_requester', 'Transport Requester'),
  ('vehicle_owner', 'Vehicle Owner'),
  ('driver', 'Driver'),
  ('warehouse_operator', 'Warehouse Operator'),
  ('financial_institution', 'Financial Institution'),
  ('regulatory_authority', 'Regulatory Authority'),
  ('exporter', 'Exporter'),
  ('input_manufacturer', 'Input Manufacturer'),
  ('super_admin', 'Super Admin'),
  ('agriculture_officer', 'Agriculture Officer'),
  ('land_registry_officer', 'Land Registry Officer'),
  ('environmental_officer', 'Environmental Officer'),
  ('consumer_affairs_officer', 'Consumer Affairs Officer'),
  ('bank_officer', 'Bank Officer'),
  ('auditor', 'Auditor')
on conflict (code) do nothing;

create function identity.registration_mobile_available(p_phone text)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
declare
  normalized_phone text;
begin
  normalized_phone := identity.normalize_mobile(p_phone);
  if normalized_phone is null or normalized_phone <> p_phone then
    raise exception using errcode = '22023', message = 'phone number must be normalized E.164';
  end if;

  return not (
    exists (
      select 1 from identity.firebase_identities fi
      where fi.phone_number = normalized_phone
    )
    or exists (
      select 1 from auth.users legacy_user
      where identity.normalize_mobile(legacy_user.phone) = normalized_phone
    )
    or exists (
      select 1 from identity.profiles legacy_profile
      where identity.normalize_mobile(legacy_profile.contact_no) = normalized_phone
    )
  );
end
$$;

create function identity.create_firebase_challenge_with_roles(
  p_firebase_uid text,
  p_phone text,
  p_purpose text,
  p_token_hash bytea,
  p_development_roles_authorized boolean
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
    or p_token_hash is null or pg_catalog.octet_length(p_token_hash) <> 32
    or p_development_roles_authorized is null
    or (p_development_roles_authorized and p_purpose <> 'registration') then
    raise exception using errcode = '22023', message = 'invalid Firebase challenge parameters';
  end if;
  normalized_phone := identity.normalize_mobile(p_phone);
  if normalized_phone is null or normalized_phone <> p_phone then
    raise exception using errcode = '22023', message = 'phone number must be normalized E.164';
  end if;
  if p_purpose = 'registration' and not identity.registration_mobile_available(normalized_phone) then
    raise exception using errcode = '23505', message = 'phone is claimed by an existing account';
  end if;

  delete from identity.firebase_verification_challenges
  where expires_at <= pg_catalog.statement_timestamp();

  insert into identity.firebase_verification_challenges
    (token_hash, firebase_uid, phone_number, purpose, expires_at, development_roles_authorized)
  values
    (p_token_hash, p_firebase_uid, normalized_phone, p_purpose,
      pg_catalog.statement_timestamp() + interval '5 minutes', p_development_roles_authorized);
end
$$;

create or replace function identity.register_firebase_identity(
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
  verified_development_roles boolean;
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
  if p_roles is null or pg_catalog.cardinality(p_roles) not between 1 and 19
    or exists (
      select 1 from pg_catalog.unnest(p_roles) as requested(code)
      where code not in (
        'farmer', 'landowner', 'buyer', 'seller', 'transport_requester',
        'vehicle_owner', 'driver', 'warehouse_operator', 'financial_institution',
        'regulatory_authority', 'exporter', 'input_manufacturer', 'super_admin',
        'agriculture_officer', 'land_registry_officer', 'environmental_officer',
        'consumer_affairs_officer', 'bank_officer', 'auditor'
      )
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
  returning challenge.firebase_uid, challenge.phone_number, challenge.development_roles_authorized
    into verified_uid, verified_phone, verified_development_roles;
  if not found then
    raise exception using errcode = '28000', message = 'registration challenge is invalid or expired';
  end if;
  if not verified_development_roles and exists (
    select 1
    from pg_catalog.unnest(p_roles) as requested(code)
    where code in (
      'super_admin', 'agriculture_officer', 'land_registry_officer', 'environmental_officer',
      'consumer_affairs_officer', 'bank_officer', 'auditor'
    )
  ) then
    raise exception using errcode = 'AG001', message = 'development role assignment is not authorized';
  end if;

  -- Existing Supabase Auth users remain unlinked; their matching numbers stay reserved.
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
  insert into identity.exporter_profiles (user_id)
  select new_user_id where 'exporter' = any(p_roles);
  insert into identity.input_manufacturers (user_id)
  select new_user_id where 'input_manufacturer' = any(p_roles);
  insert into identity.gov_profiles (user_id)
  select new_user_id
  where p_roles && array[
    'regulatory_authority', 'agriculture_officer', 'land_registry_officer',
    'environmental_officer', 'consumer_affairs_officer'
  ]::text[];

  insert into identity.sessions (user_id, auth_version, token_hash, expires_at)
  values (new_user_id, 1, p_session_hash, pg_catalog.statement_timestamp() + interval '8 hours')
  returning identity.sessions.expires_at into expires_at;

  user_id := new_user_id;
  return next;
end
$$;

revoke all on function identity.registration_mobile_available(text)
  from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.create_firebase_challenge_with_roles(text,text,text,bytea,boolean)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function identity.registration_mobile_available(text) to agritech_runtime;
grant execute on function identity.create_firebase_challenge_with_roles(text,text,text,bytea,boolean) to agritech_runtime;
revoke all on function identity.register_firebase_identity(bytea,text,text,text[],bytea)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function identity.register_firebase_identity(bytea,text,text,text[],bytea) to agritech_runtime;

commit;
