-- REVIEW ONLY. Run after migrations 007 and 011 ONLY on a disposable local
-- PostgreSQL database (never on the shared Supabase database without explicit approval).
-- All fixtures, role grants, and mutations roll back cleanly at the end.
\set ON_ERROR_STOP on

begin;

do $$
declare
  v_super_admin_id uuid;
  v_sector_id uuid;
  v_inv_id uuid;
  v_expired_inv_id uuid;
  v_revoked_inv_id uuid;
  v_dup_inv_id uuid;
  v_created_user_id uuid;
  v_session_expires timestamptz;
  v_role_count integer;
  v_gov_profile_count integer;
  v_assignment_count integer;
  v_profile_email text;
  v_profile_phone text;
  v_firebase_uid text;
  v_inv_status text;
  v_failed_user_count integer;
  v_password_hash text :=
    '$argon2id$v=19$m=65536,t=3,p=1$MDEyMzQ1Njc4OWFiY2RlZg$' || pg_catalog.repeat('A', 43);
  v_valid_token_hash bytea := pg_catalog.decode(pg_catalog.repeat('a1', 32), 'hex');
  v_expired_token_hash bytea := pg_catalog.decode(pg_catalog.repeat('a2', 32), 'hex');
  v_revoked_token_hash bytea := pg_catalog.decode(pg_catalog.repeat('a3', 32), 'hex');
  v_dup_token_hash bytea := pg_catalog.decode(pg_catalog.repeat('a4', 32), 'hex');
  v_missing_token_hash bytea := pg_catalog.decode(pg_catalog.repeat('a5', 32), 'hex');
  v_valid_challenge_hash bytea := pg_catalog.decode(pg_catalog.repeat('b1', 32), 'hex');
  v_dup_phone_challenge_hash bytea := pg_catalog.decode(pg_catalog.repeat('b2', 32), 'hex');
  v_bad_challenge_hash bytea := pg_catalog.decode(pg_catalog.repeat('b3', 32), 'hex');
  v_session_hash bytea := pg_catalog.decode(pg_catalog.repeat('c1', 32), 'hex');
  v_session_hash_2 bytea := pg_catalog.decode(pg_catalog.repeat('c2', 32), 'hex');
  v_caught_state text;
begin
  -- Verify function definition no longer contains the ambiguous ON CONFLICT clause.
  if pg_get_functiondef(
    to_regprocedure('identity.accept_admin_invitation_new_user(bytea,text,bytea,text,text,bytea)')
  ) ilike '%on conflict (user_id, role_code)%' then
    raise exception 'accept_admin_invitation_new_user still contains ambiguous ON CONFLICT (user_id, role_code)';
  end if;

  -- Provision disposable Super Admin fixture and find active agriculture sector.
  v_super_admin_id := identity.provision_super_admin(
    'Invite Test Super Admin',
    'invite-test-super-admin@agritech.test',
    '+94709990001',
    v_password_hash
  );
  select s.id into v_sector_id
  from identity.admin_sectors s
  where s.code = 'agriculture' and s.status = 'active';
  if v_sector_id is null then
    raise exception 'active agriculture sector fixture is missing';
  end if;

  -- Create a valid pending invitation for agriculture_officer.
  v_inv_id := identity.admin_create_invitation(
    v_super_admin_id,
    'invited.officer@agritech.test',
    v_valid_token_hash,
    'agriculture_officer',
    v_sector_id,
    null,
    'sector',
    array['records.read', 'reports.read'],
    pg_catalog.statement_timestamp() + interval '48 hours'
  );

  -- Create a registration phone challenge for the invited user.
  perform identity.create_firebase_challenge_with_roles(
    'fb-invite-it-uid-1',
    '+94709990002',
    'registration',
    v_valid_challenge_hash,
    false
  );

  -- 1, 2, 3, 7: Valid invitation acceptance must succeed without SQLSTATE 42702,
  -- preserving role, gov_profiles subtype, assignment, verified email, and mobile.
  select a.user_id, a.expires_at
  into v_created_user_id, v_session_expires
  from identity.accept_admin_invitation_new_user(
    v_valid_token_hash,
    'invited.officer@agritech.test',
    v_valid_challenge_hash,
    v_password_hash,
    'Nimal Officer',
    v_session_hash
  ) as a;

  if v_created_user_id is null or v_session_expires is null then
    raise exception 'accept_admin_invitation_new_user returned null user_id or expires_at';
  end if;

  select count(*) into v_role_count
  from identity.user_roles ur
  where ur.user_id = v_created_user_id and ur.role_code = 'agriculture_officer';
  if v_role_count <> 1 then
    raise exception 'assigned role agriculture_officer was not preserved (count=%)', v_role_count;
  end if;

  select count(*) into v_gov_profile_count
  from identity.gov_profiles gp
  where gp.user_id = v_created_user_id;
  if v_gov_profile_count <> 1 then
    raise exception 'gov_profiles row was not created for agriculture_officer';
  end if;

  select count(*) into v_assignment_count
  from identity.admin_assignments aa
  where aa.user_id = v_created_user_id
    and aa.role_code = 'agriculture_officer'
    and aa.sector_id = v_sector_id
    and aa.status = 'active';
  if v_assignment_count <> 1 then
    raise exception 'admin_assignments row was not created (count=%)', v_assignment_count;
  end if;

  select p.email, p.contact_no into v_profile_email, v_profile_phone
  from identity.profiles p
  where p.id = v_created_user_id;
  select fi.firebase_uid into v_firebase_uid
  from identity.firebase_identities fi
  where fi.user_id = v_created_user_id;
  if v_profile_email <> 'invited.officer@agritech.test'
    or v_profile_phone <> '+94709990002'
    or v_firebase_uid <> 'fb-invite-it-uid-1' then
    raise exception 'verified email/phone/firebase identity mismatch: email=%, phone=%, uid=%',
      v_profile_email, v_profile_phone, v_firebase_uid;
  end if;

  select i.status into v_inv_status
  from identity.admin_invitations i
  where i.id = v_inv_id;
  if v_inv_status <> 'accepted' then
    raise exception 'invitation status was not marked accepted (got %)', v_inv_status;
  end if;

  -- 4a: Re-accepting an already-accepted invitation must fail with SQLSTATE 28000.
  v_caught_state := null;
  begin
    perform * from identity.accept_admin_invitation_new_user(
      v_valid_token_hash, 'invited.officer@agritech.test', v_bad_challenge_hash,
      v_password_hash, 'Replay User', v_session_hash_2
    );
  exception when others then
    v_caught_state := sqlstate;
  end;
  if v_caught_state <> '28000' then
    raise exception 'accepted invitation replay returned sqlstate %, want 28000', coalesce(v_caught_state, '<none>');
  end if;

  -- 4b: Unknown invitation token must fail with SQLSTATE 28000.
  v_caught_state := null;
  begin
    perform * from identity.accept_admin_invitation_new_user(
      v_missing_token_hash, 'missing@agritech.test', v_bad_challenge_hash,
      v_password_hash, 'Unknown User', v_session_hash_2
    );
  exception when others then
    v_caught_state := sqlstate;
  end;
  if v_caught_state <> '28000' then
    raise exception 'unknown invitation returned sqlstate %, want 28000', coalesce(v_caught_state, '<none>');
  end if;

  -- 4c: Expired invitation must fail with SQLSTATE 28000.
  v_expired_inv_id := identity.admin_create_invitation(
    v_super_admin_id, 'expired.officer@agritech.test', v_expired_token_hash,
    'agriculture_officer', v_sector_id, null, 'sector', array['records.read'],
    pg_catalog.statement_timestamp() + interval '1 hour'
  );
  update identity.admin_invitations
  set expires_at = pg_catalog.statement_timestamp() - interval '1 minute'
  where id = v_expired_inv_id;

  v_caught_state := null;
  begin
    perform * from identity.accept_admin_invitation_new_user(
      v_expired_token_hash, 'expired.officer@agritech.test', v_bad_challenge_hash,
      v_password_hash, 'Expired User', v_session_hash_2
    );
  exception when others then
    v_caught_state := sqlstate;
  end;
  if v_caught_state <> '28000' then
    raise exception 'expired invitation returned sqlstate %, want 28000', coalesce(v_caught_state, '<none>');
  end if;

  -- 4d: Revoked invitation must fail with SQLSTATE 28000.
  v_revoked_inv_id := identity.admin_create_invitation(
    v_super_admin_id, 'revoked.officer@agritech.test', v_revoked_token_hash,
    'agriculture_officer', v_sector_id, null, 'sector', array['records.read'],
    pg_catalog.statement_timestamp() + interval '1 hour'
  );
  perform identity.admin_revoke_invitation(v_super_admin_id, v_revoked_inv_id);

  v_caught_state := null;
  begin
    perform * from identity.accept_admin_invitation_new_user(
      v_revoked_token_hash, 'revoked.officer@agritech.test', v_bad_challenge_hash,
      v_password_hash, 'Revoked User', v_session_hash_2
    );
  exception when others then
    v_caught_state := sqlstate;
  end;
  if v_caught_state <> '28000' then
    raise exception 'revoked invitation returned sqlstate %, want 28000', coalesce(v_caught_state, '<none>');
  end if;

  -- 5 & 6: Duplicate email registration must fail with SQLSTATE 23505 and leave no partial account.
  v_dup_inv_id := identity.admin_create_invitation(
    v_super_admin_id, 'invited.officer@agritech.test', v_dup_token_hash,
    'agriculture_officer', v_sector_id, null, 'sector', array['records.read'],
    pg_catalog.statement_timestamp() + interval '24 hours'
  );
  v_caught_state := null;
  begin
    perform * from identity.accept_admin_invitation_new_user(
      v_dup_token_hash, 'invited.officer@agritech.test', v_dup_phone_challenge_hash,
      v_password_hash, 'Duplicate Email User', v_session_hash_2
    );
  exception when others then
    v_caught_state := sqlstate;
  end;
  if v_caught_state <> '23505' then
    raise exception 'duplicate email acceptance returned sqlstate %, want 23505', coalesce(v_caught_state, '<none>');
  end if;

  -- 6: Failed phone challenge must fail with AG002 and leave zero partial user/profile records.
  delete from identity.admin_invitations where id = v_dup_inv_id;
  v_dup_inv_id := identity.admin_create_invitation(
    v_super_admin_id, 'atomic.rollback@agritech.test', v_dup_token_hash,
    'agriculture_officer', v_sector_id, null, 'sector', array['records.read'],
    pg_catalog.statement_timestamp() + interval '24 hours'
  );
  v_caught_state := null;
  begin
    perform * from identity.accept_admin_invitation_new_user(
      v_dup_token_hash, 'atomic.rollback@agritech.test', v_bad_challenge_hash,
      v_password_hash, 'Atomic Rollback User', v_session_hash_2
    );
  exception when others then
    v_caught_state := sqlstate;
  end;
  if v_caught_state <> 'AG002' then
    raise exception 'invalid phone challenge returned sqlstate %, want AG002', coalesce(v_caught_state, '<none>');
  end if;

  select count(*) into v_failed_user_count
  from identity.profiles p
  where lower(p.email) = 'atomic.rollback@agritech.test';
  if v_failed_user_count <> 0 then
    raise exception 'failed invitation acceptance left % partial profile rows', v_failed_user_count;
  end if;
end
$$;

rollback;
