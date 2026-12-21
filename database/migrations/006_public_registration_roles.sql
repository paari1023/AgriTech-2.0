-- Limit the application registration function to the seven public stakeholder roles.
begin;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 006 must be reviewed/applied by an approved database administrator';
  end if;
  if to_regclass('identity.users') is null
    or to_regclass('identity.firebase_verification_challenges') is null
    or to_regprocedure('identity.register_firebase_identity(bytea,text,text,text[],bytea)') is null then
    raise exception 'migrations 004 and 005 authentication objects must exist before migration 006';
  end if;
  if not exists (
    select 1
    from pg_proc p
    where p.oid = to_regprocedure('identity.register_firebase_identity(bytea,text,text,text[],bytea)')
      and p.prosecdef
      and p.proconfig is not null
      and array_to_string(p.proconfig, ',') like '%search_path%'
      and has_function_privilege('agritech_runtime', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute')
      and not has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('service_role', p.oid, 'execute')
  ) then
    raise exception 'registration function security or runtime grants are not in the expected state';
  end if;
  if pg_get_functiondef(
    to_regprocedure('identity.register_firebase_identity(bytea,text,text,text[],bytea)')
  ) like '%not between 1 and 7%' then
    raise exception 'migration 006 registration policy already appears to be applied; inspect database state manually';
  end if;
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
  if p_roles is null or pg_catalog.cardinality(p_roles) not between 1 and 7
    or exists (
      select 1
      from pg_catalog.unnest(p_roles) as requested(code)
      where code is null or code not in (
        'farmer', 'landowner', 'seller', 'buyer', 'vehicle_owner', 'driver', 'warehouse_operator'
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
  returning challenge.firebase_uid, challenge.phone_number
    into verified_uid, verified_phone;
  if not found then
    raise exception using errcode = '28000', message = 'registration challenge is invalid or expired';
  end if;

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

commit;
