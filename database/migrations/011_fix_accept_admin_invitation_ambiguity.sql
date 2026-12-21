-- REVIEW ONLY: fixes PostgreSQL SQLSTATE 42702 ("column reference \"user_id\" is ambiguous")
-- in identity.accept_admin_invitation_new_user caused by ON CONFLICT (user_id, role_code)
-- colliding with the RETURNS TABLE (user_id uuid, expires_at timestamptz) OUT parameter.
begin;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 011 must be reviewed/applied by an approved database administrator';
  end if;
  if to_regclass('identity.users') is null
    or to_regclass('identity.profiles') is null
    or to_regclass('identity.user_roles') is null
    or to_regclass('identity.admin_invitations') is null
    or to_regclass('identity.admin_assignments') is null
    or to_regprocedure('identity.accept_admin_invitation_new_user(bytea,text,bytea,text,text,bytea)') is null then
    raise exception 'migration 007 super admin portal objects must exist before migration 011';
  end if;
  if not exists (
    select 1
    from pg_constraint c
    where c.conrelid = 'identity.user_roles'::regclass
      and c.contype = 'p'
      and c.conname = 'user_roles_pkey'
  ) then
    raise exception 'expected primary key constraint user_roles_pkey on identity.user_roles';
  end if;
  if not exists (
    select 1
    from pg_proc p
    where p.oid = to_regprocedure('identity.accept_admin_invitation_new_user(bytea,text,bytea,text,text,bytea)')
      and p.prosecdef
      and p.proconfig is not null
      and array_to_string(p.proconfig, ',') like '%search_path%'
      and has_function_privilege('agritech_runtime', p.oid, 'execute')
      and not has_function_privilege('public', p.oid, 'execute')
      and not has_function_privilege('anon', p.oid, 'execute')
      and not has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('service_role', p.oid, 'execute')
  ) then
    raise exception 'accept_admin_invitation_new_user security or runtime grants are not in the expected state';
  end if;
end
$$;

create or replace function identity.accept_admin_invitation_new_user(
  p_token_hash bytea,
  p_expected_email text,
  p_challenge_hash bytea,
  p_password_hash text,
  p_display_name text,
  p_session_hash bytea
)
returns table (user_id uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  inv record;
  verified_uid text;
  verified_phone text;
  new_user_id uuid;
  clean_display_name text;
begin
  if p_token_hash is null or pg_catalog.octet_length(p_token_hash) <> 32
    or p_challenge_hash is null or pg_catalog.octet_length(p_challenge_hash) <> 32
    or p_session_hash is null or pg_catalog.octet_length(p_session_hash) <> 32 then
    raise exception using errcode = '22023', message = 'invalid invitation acceptance parameters';
  end if;
  if p_password_hash is null or p_password_hash !~
    '^\$argon2id\$v=19\$m=(194(5[6-9]|[6-9][0-9])|19[5-9][0-9]{2}|[2-9][0-9]{4}),t=(10|[2-9]),p=[1-8]\$[A-Za-z0-9+/]{22,}={0,2}\$[A-Za-z0-9+/]{43,}={0,2}$' then
    raise exception using errcode = '22023', message = 'password must use the approved Argon2id format';
  end if;
  clean_display_name := pg_catalog.btrim(coalesce(p_display_name, ''));
  if pg_catalog.char_length(clean_display_name) not between 2 and 100 then
    raise exception using errcode = '22023', message = 'display name must contain 2 to 100 characters';
  end if;

  select * into inv
  from identity.admin_invitations i
  where i.token_hash = p_token_hash
  for update;
  if not found or inv.status <> 'pending' or inv.expires_at <= pg_catalog.statement_timestamp() then
    raise exception using errcode = '28000', message = 'invitation is invalid, expired, or already used';
  end if;
  if lower(pg_catalog.btrim(coalesce(p_expected_email, ''))) <> inv.email then
    raise exception using errcode = '42501', message = 'invitation email does not match';
  end if;
  if not exists (select 1 from identity.admin_sectors s where s.id = inv.sector_id and s.status = 'active')
    or not exists (select 1 from identity.admin_sector_roles sr where sr.sector_id = inv.sector_id and sr.role_code = inv.role_code)
    or (inv.unit_id is not null and not exists (select 1 from identity.admin_units u where u.id = inv.unit_id and u.sector_id = inv.sector_id and u.status = 'active')) then
    raise exception using errcode = '28000', message = 'invitation sector, unit, or role is no longer active';
  end if;
  if exists (select 1 from identity.profiles p where lower(p.email) = inv.email) then
    raise exception using errcode = '23505', message = 'an account with this email already exists; sign in to accept';
  end if;

  delete from identity.firebase_verification_challenges challenge
  where challenge.token_hash = p_challenge_hash
    and challenge.purpose = 'registration'
    and challenge.expires_at > pg_catalog.statement_timestamp()
  returning challenge.firebase_uid, challenge.phone_number
    into verified_uid, verified_phone;
  if not found then
    raise exception using errcode = 'AG002', message = 'phone verification challenge is invalid or expired';
  end if;

  if not identity.registration_mobile_available(verified_phone) then
    raise exception using errcode = '23505', message = 'phone number already belongs to an existing account';
  end if;

  insert into identity.users default values returning identity.users.id into new_user_id;
  insert into identity.firebase_identities (user_id, firebase_uid, phone_number, phone_verified_at)
  values (new_user_id, verified_uid, verified_phone, pg_catalog.statement_timestamp());
  insert into identity.password_credentials (user_id, password_hash)
  values (new_user_id, p_password_hash);
  insert into identity.profiles (id, display_name, email, contact_no, account_type, status)
  values (new_user_id, clean_display_name, inv.email, verified_phone, 'person', 'active');
  insert into identity.persons (user_id) values (new_user_id);

  -- Target the explicit primary key constraint instead of (user_id, role_code)
  -- because RETURNS TABLE (user_id uuid, expires_at timestamptz) exposes user_id
  -- as a PL/pgSQL OUT variable, making an unqualified column list ambiguous (42702).
  insert into identity.user_roles (user_id, role_code, assigned_by)
  values (new_user_id, inv.role_code, inv.invited_by)
  on conflict on constraint user_roles_pkey do nothing;

  if inv.role_code in ('agriculture_officer', 'land_registry_officer', 'environmental_officer', 'consumer_affairs_officer') then
    insert into identity.gov_profiles (user_id) values (new_user_id) on conflict do nothing;
  end if;

  insert into identity.admin_assignments (
    user_id, role_code, sector_id, unit_id, scope_level, permissions, status, assigned_by
  ) values (
    new_user_id, inv.role_code, inv.sector_id, inv.unit_id, inv.scope_level, inv.permissions, 'active', inv.invited_by
  );

  update identity.admin_invitations i
  set status = 'accepted',
      accepted_by = new_user_id,
      accepted_at = pg_catalog.statement_timestamp()
  where i.id = inv.id;

  insert into identity.notifications (user_id, notif_type, subject_ref, message, sent_datetime, channel, read_status)
  values (
    inv.invited_by, 'admin_invitation_accepted', 'invitation:' || inv.id::text,
    clean_display_name || ' (' || inv.email || ') accepted the ' || inv.role_code || ' invitation.',
    pg_catalog.statement_timestamp(), 'in_app', false
  );

  perform identity.write_admin_audit(
    new_user_id, 'invitation.accepted', 'invitation:' || inv.id::text,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object('status', 'accepted', 'userId', new_user_id::text, 'email', inv.email, 'roleCode', inv.role_code)
  );

  insert into identity.sessions (user_id, auth_version, token_hash, expires_at)
  values (new_user_id, 1, p_session_hash, pg_catalog.statement_timestamp() + interval '8 hours')
  returning identity.sessions.expires_at into expires_at;

  user_id := new_user_id;
  return next;
end
$$;

revoke all on function identity.accept_admin_invitation_new_user(bytea,text,bytea,text,text,bytea)
  from public, anon, authenticated, service_role, agritech_api;
grant execute on function identity.accept_admin_invitation_new_user(bytea,text,bytea,text,text,bytea)
  to agritech_runtime;

commit;
