-- REVIEW ONLY: adds least-privilege runtime functions, column grants, and RLS
-- policies for the Task 1 Sub-Admin Governance Portals:
--   1. department_admin (scoped sector/unit KPIs, unit staff oversight, institutional access requests)
--   2. consumer_affairs_officer (market price monitoring/overrides, demand thresholds, dispute resolution)
--   3. auditor (strictly read-only governance audit logs, transaction ledger, and compliance reports)
-- Do not apply to the shared Supabase database without explicit DBA/owner approval.
begin;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 015 must be reviewed/applied by an approved database administrator';
  end if;
  if to_regrole('agritech_runtime') is null then
    raise exception 'agritech_runtime must exist before migration 015 is applied';
  end if;
  if to_regclass('identity.admin_sectors') is null
    or to_regclass('identity.admin_units') is null
    or to_regclass('identity.admin_assignments') is null
    or to_regclass('identity.admin_access_requests') is null
    or to_regclass('governance.audit_logs') is null
    or to_regclass('governance.disputes') is null
    or to_regclass('governance.demand_thresholds') is null
    or to_regclass('governance.reports') is null
    or to_regclass('governance.anomalies') is null
    or to_regclass('market.price_records') is null
    or to_regclass('payment.transactions') is null then
    raise exception 'baseline schema and migration 007 objects must exist before migration 015';
  end if;
end
$$;

-- ============================================================================
-- 1. IDENTITY SCHEMA: Scoped Department Admin RPCs & Shared Actor Summary RPC
--    (identity.admin_* tables remain completely ungranted to agritech_runtime)
-- ============================================================================

create or replace function identity.assert_department_admin(
  p_actor_id uuid,
  p_required_permission text default null
)
returns void
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
declare
  v_subject uuid;
begin
  v_subject := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  if p_actor_id is null or v_subject is null or v_subject <> p_actor_id then
    raise exception using errcode = '42501', message = 'department admin authority is required';
  end if;
  if not exists (
    select 1
    from identity.profiles p
    join identity.user_roles ur on ur.user_id = p.id
    join identity.admin_assignments aa on aa.user_id = p.id
    where p.id = p_actor_id
      and p.status = 'active'
      and ur.role_code = 'department_admin'
      and aa.role_code = 'department_admin'
      and aa.status = 'active'
  ) then
    raise exception using errcode = '42501', message = 'active department admin assignment is required';
  end if;

  if p_required_permission is not null and pg_catalog.btrim(p_required_permission) <> '' then
    if not (
      exists (
        select 1
        from identity.user_roles ur
        join identity.role_permissions rp on rp.role_code = ur.role_code
        where ur.user_id = p_actor_id
          and ur.role_code = 'department_admin'
          and rp.permission_code = p_required_permission
      )
      or exists (
        select 1
        from identity.admin_assignments aa
        where aa.user_id = p_actor_id
          and aa.role_code = 'department_admin'
          and aa.status = 'active'
          and p_required_permission = any(aa.permissions)
      )
    ) then
      raise exception using errcode = '42501', message = 'required department admin permission is missing';
    end if;
  end if;
end
$$;

create or replace function identity.dept_admin_in_scope(
  p_actor_id uuid,
  p_sector_id uuid,
  p_unit_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
  select exists (
    select 1
    from identity.admin_assignments da
    where da.user_id = p_actor_id
      and da.role_code = 'department_admin'
      and da.status = 'active'
      and da.sector_id = p_sector_id
      and (
        da.scope_level = 'sector'
        or (da.scope_level = 'unit' and p_unit_id is not null and da.unit_id = p_unit_id)
      )
  );
$$;

create or replace function identity.resolve_actor_summaries(
  p_actor_id uuid,
  p_user_ids uuid[]
)
returns table (
  actor_user_id uuid,
  actor_display_name text,
  actor_email text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
declare
  v_subject uuid;
begin
  v_subject := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  if p_actor_id is null or v_subject is null or v_subject <> p_actor_id then
    raise exception using errcode = '42501', message = 'authenticated admin identity is required';
  end if;
  if not exists (
    select 1
    from identity.profiles p
    join identity.user_roles ur on ur.user_id = p.id
    where p.id = p_actor_id
      and p.status = 'active'
      and ur.role_code in (
        'super_admin', 'department_admin', 'agriculture_officer', 'land_registry_officer',
        'environmental_officer', 'consumer_affairs_officer', 'bank_officer', 'auditor'
      )
  ) then
    raise exception using errcode = '42501', message = 'sub-admin authority is required';
  end if;
  if p_user_ids is null or pg_catalog.cardinality(p_user_ids) = 0 then
    return;
  end if;

  return query
  select
    prof.id,
    prof.display_name,
    coalesce(prof.email, '')
  from identity.profiles prof
  where prof.id = any(p_user_ids);
end
$$;

create or replace function identity.dept_admin_overview_stats(p_actor_id uuid)
returns table (
  active_units bigint,
  total_staff bigint,
  active_staff bigint,
  suspended_staff bigint,
  pending_requests bigint,
  reviewed_requests_30d bigint
)
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
begin
  perform identity.assert_department_admin(p_actor_id, 'records.read');
  return query
  select
    (
      select count(*)
      from identity.admin_units u
      where u.status = 'active'
        and identity.dept_admin_in_scope(p_actor_id, u.sector_id, u.id)
    ),
    (
      select count(*)
      from identity.admin_assignments aa
      where aa.role_code <> 'super_admin'
        and aa.status <> 'revoked'
        and identity.dept_admin_in_scope(p_actor_id, aa.sector_id, aa.unit_id)
    ),
    (
      select count(*)
      from identity.admin_assignments aa
      join identity.profiles p on p.id = aa.user_id
      where aa.role_code <> 'super_admin'
        and aa.status = 'active'
        and p.status = 'active'
        and identity.dept_admin_in_scope(p_actor_id, aa.sector_id, aa.unit_id)
    ),
    (
      select count(*)
      from identity.admin_assignments aa
      join identity.profiles p on p.id = aa.user_id
      where aa.role_code <> 'super_admin'
        and aa.status <> 'revoked'
        and (aa.status = 'suspended' or p.status = 'suspended')
        and identity.dept_admin_in_scope(p_actor_id, aa.sector_id, aa.unit_id)
    ),
    (
      select count(*)
      from identity.admin_access_requests r
      where r.status = 'pending'
        and r.requested_role_code <> 'super_admin'
        and identity.dept_admin_in_scope(p_actor_id, r.requested_sector_id, r.requested_unit_id)
    ),
    (
      select count(*)
      from identity.admin_access_requests r
      where r.status in ('approved', 'rejected')
        and r.reviewed_at >= pg_catalog.now() - interval '30 days'
        and identity.dept_admin_in_scope(p_actor_id, r.requested_sector_id, coalesce(r.assigned_unit_id, r.requested_unit_id))
    );
end
$$;

create or replace function identity.dept_admin_list_units(p_actor_id uuid)
returns table (
  unit_id uuid,
  sector_id uuid,
  sector_code text,
  sector_name text,
  unit_type text,
  unit_code text,
  unit_name text,
  unit_status text,
  staff_count bigint
)
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
begin
  perform identity.assert_department_admin(p_actor_id, 'records.read');
  return query
  select
    u.id,
    u.sector_id,
    s.code,
    s.name,
    u.unit_type,
    u.code,
    u.name,
    u.status,
    (
      select count(distinct aa.user_id)
      from identity.admin_assignments aa
      where aa.unit_id = u.id and aa.status = 'active'
    )
  from identity.admin_units u
  join identity.admin_sectors s on s.id = u.sector_id
  where identity.dept_admin_in_scope(p_actor_id, u.sector_id, u.id)
  order by s.name asc, u.unit_type asc, u.name asc;
end
$$;

create or replace function identity.dept_admin_list_staff(
  p_actor_id uuid,
  p_search text,
  p_unit_id uuid,
  p_role_code text,
  p_status text,
  p_limit integer,
  p_offset integer
)
returns table (
  assignment_id uuid,
  staff_user_id uuid,
  display_name text,
  email text,
  contact_no text,
  role_code text,
  sector_id uuid,
  sector_name text,
  unit_id uuid,
  unit_name text,
  unit_type text,
  scope_level text,
  permissions text[],
  account_status text,
  assignment_status text,
  assigned_at timestamptz,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
declare
  v_search text;
  v_limit integer;
  v_offset integer;
begin
  perform identity.assert_department_admin(p_actor_id, 'records.read');
  v_search := pg_catalog.btrim(coalesce(p_search, ''));
  if v_search <> '' then
    v_search := pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(v_search, '\', '\\'), '%', '\%'), '_', '\_');
  end if;
  v_limit := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset := greatest(coalesce(p_offset, 0), 0);

  return query
  select
    aa.id,
    aa.user_id,
    p.display_name,
    coalesce(p.email, ''),
    coalesce(p.contact_no, ''),
    aa.role_code,
    aa.sector_id,
    coalesce(s.name, ''),
    aa.unit_id,
    coalesce(u.name, ''),
    coalesce(u.unit_type, ''),
    aa.scope_level,
    aa.permissions,
    p.status,
    aa.status,
    aa.assigned_at,
    count(*) over ()
  from identity.admin_assignments aa
  join identity.profiles p on p.id = aa.user_id
  left join identity.admin_sectors s on s.id = aa.sector_id
  left join identity.admin_units u on u.id = aa.unit_id
  where aa.role_code <> 'super_admin'
    and aa.status <> 'revoked'
    and identity.dept_admin_in_scope(p_actor_id, aa.sector_id, aa.unit_id)
    and (p_unit_id is null or aa.unit_id = p_unit_id)
    and (p_role_code is null or pg_catalog.btrim(p_role_code) = '' or aa.role_code = p_role_code)
    and (p_status is null or pg_catalog.btrim(p_status) = '' or aa.status = p_status)
    and (
      v_search = ''
      or p.display_name ilike '%' || v_search || '%' escape '\'
      or coalesce(p.email, '') ilike '%' || v_search || '%' escape '\'
      or coalesce(u.name, '') ilike '%' || v_search || '%' escape '\'
    )
  order by aa.assigned_at desc, aa.id desc
  limit v_limit offset v_offset;
end
$$;

create or replace function identity.dept_admin_set_staff_status(
  p_actor_id uuid,
  p_assignment_id uuid,
  p_action text,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  v_target record;
  v_next_status text;
  v_clean_note text;
begin
  perform identity.assert_department_admin(p_actor_id, 'users.unit.manage');
  if p_action not in ('suspend', 'restore') then
    raise exception using errcode = '22023', message = 'action must be suspend or restore';
  end if;
  v_clean_note := pg_catalog.left(pg_catalog.btrim(coalesce(p_note, '')), 500);

  select aa.id, aa.user_id, aa.role_code, aa.sector_id, aa.unit_id, aa.status
    into v_target
  from identity.admin_assignments aa
  where aa.id = p_assignment_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'staff assignment not found';
  end if;
  if v_target.role_code = 'super_admin' or v_target.user_id = p_actor_id then
    raise exception using errcode = '42501', message = 'cannot modify own or super admin assignment';
  end if;
  if v_target.status = 'revoked' then
    raise exception using errcode = '22023', message = 'revoked assignment cannot be modified';
  end if;
  if not identity.dept_admin_in_scope(p_actor_id, v_target.sector_id, v_target.unit_id) then
    raise exception using errcode = '42501', message = 'target staff assignment is outside your sector or unit scope';
  end if;
  if exists (
    select 1 from identity.user_roles ur
    where ur.user_id = v_target.user_id and ur.role_code = 'super_admin'
  ) then
    raise exception using errcode = '42501', message = 'cannot modify super admin accounts';
  end if;

  v_next_status := case when p_action = 'suspend' then 'suspended' else 'active' end;

  update identity.admin_assignments
  set status = v_next_status,
      updated_at = pg_catalog.statement_timestamp()
  where id = p_assignment_id;

  if p_action = 'suspend' then
    update identity.sessions
    set revoked_at = pg_catalog.statement_timestamp()
    where user_id = v_target.user_id and revoked_at is null;
  end if;

  perform identity.write_admin_audit(
    p_actor_id,
    case when p_action = 'suspend' then 'dept_admin.staff_suspended' else 'dept_admin.staff_restored' end,
    'assignment:' || p_assignment_id::text,
    jsonb_build_object('status', v_target.status),
    jsonb_build_object('status', v_next_status, 'userId', v_target.user_id::text, 'roleCode', v_target.role_code, 'note', v_clean_note)
  );
end
$$;

create or replace function identity.dept_admin_list_access_requests(
  p_actor_id uuid,
  p_status text,
  p_search text,
  p_limit integer,
  p_offset integer
)
returns table (
  request_id uuid,
  requester_user_id uuid,
  requester_name text,
  requester_email text,
  requester_mobile text,
  requested_sector_id uuid,
  requested_sector_name text,
  requested_unit_id uuid,
  requested_unit_name text,
  requested_role_code text,
  justification text,
  request_status text,
  reviewed_by_name text,
  reviewed_at timestamptz,
  assigned_unit_id uuid,
  assigned_unit_name text,
  assigned_permissions text[],
  rejection_reason text,
  created_at timestamptz,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
declare
  v_search text;
  v_limit integer;
  v_offset integer;
begin
  perform identity.assert_department_admin(p_actor_id, 'records.read');
  v_search := pg_catalog.btrim(coalesce(p_search, ''));
  if v_search <> '' then
    v_search := pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(v_search, '\', '\\'), '%', '\%'), '_', '\_');
  end if;
  v_limit := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset := greatest(coalesce(p_offset, 0), 0);

  return query
  select
    r.id,
    r.user_id,
    r.requester_name,
    r.requester_email,
    coalesce(p.contact_no, ''),
    r.requested_sector_id,
    s.name,
    r.requested_unit_id,
    coalesce(ru.name, ''),
    r.requested_role_code,
    r.justification,
    r.status,
    coalesce(rev.display_name, ''),
    r.reviewed_at,
    r.assigned_unit_id,
    coalesce(au.name, ''),
    r.assigned_permissions,
    coalesce(r.rejection_reason, ''),
    r.created_at,
    count(*) over ()
  from identity.admin_access_requests r
  join identity.profiles p on p.id = r.user_id
  join identity.admin_sectors s on s.id = r.requested_sector_id
  left join identity.admin_units ru on ru.id = r.requested_unit_id
  left join identity.admin_units au on au.id = r.assigned_unit_id
  left join identity.profiles rev on rev.id = r.reviewed_by
  where r.requested_role_code <> 'super_admin'
    and identity.dept_admin_in_scope(p_actor_id, r.requested_sector_id, coalesce(r.assigned_unit_id, r.requested_unit_id))
    and (p_status is null or pg_catalog.btrim(p_status) = '' or r.status = p_status)
    and (
      v_search = ''
      or r.requester_name ilike '%' || v_search || '%' escape '\'
      or r.requester_email ilike '%' || v_search || '%' escape '\'
      or r.requested_role_code ilike '%' || v_search || '%' escape '\'
    )
  order by case when r.status = 'pending' then 0 else 1 end, r.created_at desc, r.id desc
  limit v_limit offset v_offset;
end
$$;

create or replace function identity.dept_admin_review_access_request(
  p_actor_id uuid,
  p_request_id uuid,
  p_decision text,
  p_assigned_unit_id uuid,
  p_permissions text[],
  p_rejection_reason text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  v_req record;
  v_effective_unit uuid;
  v_effective_scope text;
  v_cleaned_perms text[];
begin
  perform identity.assert_department_admin(p_actor_id, 'requests.review');
  if p_decision not in ('approve', 'reject') then
    raise exception using errcode = '22023', message = 'decision must be approve or reject';
  end if;

  select *
    into v_req
  from identity.admin_access_requests r
  where r.id = p_request_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'access request not found';
  end if;
  if v_req.status <> 'pending' then
    raise exception using errcode = '22023', message = 'access request has already been reviewed';
  end if;
  if v_req.user_id = p_actor_id or v_req.requested_role_code = 'super_admin' then
    raise exception using errcode = '42501', message = 'cannot review own or super admin access request';
  end if;
  if not identity.dept_admin_in_scope(p_actor_id, v_req.requested_sector_id, v_req.requested_unit_id) then
    raise exception using errcode = '42501', message = 'access request is outside your sector or unit scope';
  end if;

  if p_decision = 'reject' then
    update identity.admin_access_requests
    set status = 'rejected',
        reviewed_by = p_actor_id,
        reviewed_at = pg_catalog.statement_timestamp(),
        rejection_reason = pg_catalog.left(pg_catalog.btrim(coalesce(p_rejection_reason, '')), 500)
    where id = p_request_id;

    perform identity.write_admin_audit(
      p_actor_id, 'dept_admin.request_rejected', 'access_request:' || p_request_id::text,
      jsonb_build_object('status', 'pending'),
      jsonb_build_object('status', 'rejected', 'reason', pg_catalog.left(pg_catalog.btrim(coalesce(p_rejection_reason, '')), 500))
    );
    return;
  end if;

  v_effective_unit := coalesce(p_assigned_unit_id, v_req.requested_unit_id);
  if not identity.dept_admin_in_scope(p_actor_id, v_req.requested_sector_id, v_effective_unit) then
    raise exception using errcode = '42501', message = 'assigned unit is outside your sector or unit scope';
  end if;
  if v_effective_unit is not null and not exists (
    select 1 from identity.admin_units u
    where u.id = v_effective_unit and u.sector_id = v_req.requested_sector_id and u.status = 'active'
  ) then
    raise exception using errcode = '22023', message = 'assigned unit does not belong to requested sector';
  end if;
  if not exists (
    select 1 from identity.admin_sector_roles sr
    join identity.admin_sectors s on s.id = sr.sector_id
    where sr.sector_id = v_req.requested_sector_id
      and sr.role_code = v_req.requested_role_code
      and s.status = 'active'
  ) then
    raise exception using errcode = '22023', message = 'requested sector or role is no longer active';
  end if;

  v_effective_scope := case when v_effective_unit is not null then 'unit' else 'sector' end;
  v_cleaned_perms := identity.validate_admin_permissions(p_permissions);

  if exists (
    select 1 from identity.profiles other
    where lower(other.email) = v_req.requester_email and other.id <> v_req.user_id
  ) then
    raise exception using errcode = '23505', message = 'requester email is already claimed by another account';
  end if;

  update identity.profiles
  set email = coalesce(nullif(email, ''), v_req.requester_email)
  where id = v_req.user_id;

  insert into identity.user_roles (user_id, role_code, assigned_by)
  values (v_req.user_id, v_req.requested_role_code, p_actor_id)
  on conflict on constraint user_roles_pkey do nothing;

  if v_req.requested_role_code in ('agriculture_officer', 'land_registry_officer', 'environmental_officer', 'consumer_affairs_officer') then
    insert into identity.gov_profiles (user_id) values (v_req.user_id) on conflict do nothing;
  end if;

  insert into identity.admin_assignments (
    user_id, role_code, sector_id, unit_id, scope_level, permissions, status, assigned_by
  ) values (
    v_req.user_id, v_req.requested_role_code, v_req.requested_sector_id, v_effective_unit,
    v_effective_scope, v_cleaned_perms, 'active', p_actor_id
  )
  on conflict (
    user_id, role_code,
    (coalesce(sector_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    (coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid))
  ) where status <> 'revoked'
  do update set
    permissions = excluded.permissions,
    status = 'active',
    updated_at = pg_catalog.statement_timestamp();

  update identity.admin_access_requests
  set status = 'approved',
      reviewed_by = p_actor_id,
      reviewed_at = pg_catalog.statement_timestamp(),
      assigned_unit_id = v_effective_unit,
      assigned_permissions = v_cleaned_perms
  where id = p_request_id;

  insert into identity.notifications (user_id, notif_type, subject_ref, message, sent_datetime, channel, read_status)
  values (
    v_req.user_id, 'admin_access_request_approved', 'access_request:' || p_request_id::text,
    'Your institutional access request for role ' || v_req.requested_role_code || ' has been approved.',
    pg_catalog.statement_timestamp(), 'in_app', false
  );

  perform identity.write_admin_audit(
    p_actor_id, 'dept_admin.request_approved', 'access_request:' || p_request_id::text,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object('status', 'approved', 'userId', v_req.user_id::text, 'roleCode', v_req.requested_role_code, 'unitId', coalesce(v_effective_unit::text, ''), 'permissions', v_cleaned_perms)
  );
end
$$;

revoke all on function identity.assert_department_admin(uuid, text) from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
revoke all on function identity.dept_admin_in_scope(uuid, uuid, uuid) from public, anon, authenticated, service_role, agritech_runtime, agritech_api;

revoke all on function identity.resolve_actor_summaries(uuid, uuid[]) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.dept_admin_overview_stats(uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.dept_admin_list_units(uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.dept_admin_list_staff(uuid, text, uuid, text, text, integer, integer) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.dept_admin_set_staff_status(uuid, uuid, text, text) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.dept_admin_list_access_requests(uuid, text, text, integer, integer) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.dept_admin_review_access_request(uuid, uuid, text, uuid, text[], text) from public, anon, authenticated, service_role, agritech_api;

grant execute on function identity.resolve_actor_summaries(uuid, uuid[]) to agritech_runtime;
grant execute on function identity.dept_admin_overview_stats(uuid) to agritech_runtime;
grant execute on function identity.dept_admin_list_units(uuid) to agritech_runtime;
grant execute on function identity.dept_admin_list_staff(uuid, text, uuid, text, text, integer, integer) to agritech_runtime;
grant execute on function identity.dept_admin_set_staff_status(uuid, uuid, text, text) to agritech_runtime;
grant execute on function identity.dept_admin_list_access_requests(uuid, text, text, integer, integer) to agritech_runtime;
grant execute on function identity.dept_admin_review_access_request(uuid, uuid, text, uuid, text[], text) to agritech_runtime;

-- ============================================================================
-- 2. MARKET SCHEMA: Consumer Affairs Market Price Monitoring & Overrides
-- ============================================================================

create or replace function market.is_active_consumer_affairs_officer()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, market, identity, pg_temp
as $$
  select exists (
    select 1
    from identity.profiles p
    join identity.user_roles ur on ur.user_id = p.id
    where p.id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
      and p.status = 'active'
      and ur.role_code = 'consumer_affairs_officer'
  );
$$;

revoke all on function market.is_active_consumer_affairs_officer() from public, anon, authenticated, service_role, agritech_api;
grant execute on function market.is_active_consumer_affairs_officer() to agritech_runtime;

grant select (id, crop_type, region, fair_price, effective_from, is_overridden, override_price, override_reason, overridden_by)
  on market.price_records to agritech_runtime;
grant insert (crop_type, region, fair_price, effective_from, is_overridden, override_price, override_reason, overridden_by)
  on market.price_records to agritech_runtime;
grant update (fair_price, effective_from, is_overridden, override_price, override_reason, overridden_by)
  on market.price_records to agritech_runtime;

drop policy if exists consumer_affairs_select_price_records on market.price_records;
create policy consumer_affairs_select_price_records on market.price_records
  for select to agritech_runtime
  using (market.is_active_consumer_affairs_officer());

drop policy if exists consumer_affairs_insert_price_records on market.price_records;
create policy consumer_affairs_insert_price_records on market.price_records
  for insert to agritech_runtime
  with check (
    market.is_active_consumer_affairs_officer()
    and (fair_price is null or fair_price >= 0)
    and (override_price is null or override_price >= 0)
    and (
      not coalesce(is_overridden, false)
      or overridden_by = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    )
  );

drop policy if exists consumer_affairs_update_price_records on market.price_records;
create policy consumer_affairs_update_price_records on market.price_records
  for update to agritech_runtime
  using (market.is_active_consumer_affairs_officer())
  with check (
    market.is_active_consumer_affairs_officer()
    and (fair_price is null or fair_price >= 0)
    and (override_price is null or override_price >= 0)
    and (
      not coalesce(is_overridden, false)
      or overridden_by = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    )
  );

-- ============================================================================
-- 3. GOVERNANCE SCHEMA: Consumer Affairs (Thresholds & Disputes) +
--    Auditor (Strictly Read-Only Audit Logs, Reports & Anomalies)
-- ============================================================================

create or replace function governance.current_actor_has_active_role(p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, governance, identity, pg_temp
as $$
  select exists (
    select 1
    from identity.profiles p
    join identity.user_roles ur on ur.user_id = p.id
    where p.id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
      and p.status = 'active'
      and ur.role_code = any(p_roles)
  );
$$;

revoke all on function governance.current_actor_has_active_role(text[]) from public, anon, authenticated, service_role, agritech_api;
grant execute on function governance.current_actor_has_active_role(text[]) to agritech_runtime;

-- Append-only audit writer for authorized operational sub-admin roles (NEVER auditor).
create or replace function governance.record_sub_admin_audit(
  p_actor_id uuid,
  p_action_type text,
  p_entity_reference text,
  p_old_value jsonb,
  p_new_value jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, governance, identity, pg_temp
as $$
declare
  v_subject uuid;
  v_action text;
begin
  v_subject := nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid;
  if p_actor_id is null or v_subject is null or v_subject <> p_actor_id then
    raise exception using errcode = '42501', message = 'valid sub-admin actor is required';
  end if;
  if not governance.current_actor_has_active_role(array[
    'department_admin', 'agriculture_officer', 'land_registry_officer',
    'environmental_officer', 'consumer_affairs_officer', 'bank_officer'
  ]) then
    raise exception using errcode = '42501', message = 'read-only or unauthorized role cannot record operational mutations';
  end if;
  v_action := pg_catalog.btrim(coalesce(p_action_type, ''));
  if v_action = '' or pg_catalog.char_length(v_action) > 120 then
    raise exception using errcode = '22023', message = 'invalid audit action type';
  end if;

  insert into governance.audit_logs (actor_id, action_type, entity_reference, action_time, old_value, new_value)
  values (
    p_actor_id,
    v_action,
    pg_catalog.left(pg_catalog.btrim(coalesce(p_entity_reference, '')), 200),
    pg_catalog.statement_timestamp(),
    p_old_value,
    p_new_value
  );
end
$$;

revoke all on function governance.record_sub_admin_audit(uuid, text, text, jsonb, jsonb) from public, anon, authenticated, service_role, agritech_api;
grant execute on function governance.record_sub_admin_audit(uuid, text, text, jsonb, jsonb) to agritech_runtime;

-- Demand Thresholds (Consumer Affairs manage + Auditor read-only)
grant select (id, crop_type, region, threshold_qty, effective_from, set_by)
  on governance.demand_thresholds to agritech_runtime;
grant insert (crop_type, region, threshold_qty, effective_from, set_by)
  on governance.demand_thresholds to agritech_runtime;

drop policy if exists sub_admin_read_demand_thresholds on governance.demand_thresholds;
create policy sub_admin_read_demand_thresholds on governance.demand_thresholds
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['consumer_affairs_officer', 'auditor']));

drop policy if exists consumer_affairs_insert_demand_thresholds on governance.demand_thresholds;
create policy consumer_affairs_insert_demand_thresholds on governance.demand_thresholds
  for insert to agritech_runtime
  with check (
    governance.current_actor_has_active_role(array['consumer_affairs_officer'])
    and threshold_qty >= 0
    and set_by = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

-- Disputes & Evidence (Consumer Affairs resolution queue + Auditor read-only)
grant select (id, raised_by, assigned_to, subject_ref, raised_date, resolution_status, dispute_type, description)
  on governance.disputes to agritech_runtime;
grant update (assigned_to, resolution_status)
  on governance.disputes to agritech_runtime;
grant select (id, dispute_id, uploaded_by, storage_path)
  on governance.dispute_evidence to agritech_runtime;

drop policy if exists sub_admin_read_disputes on governance.disputes;
create policy sub_admin_read_disputes on governance.disputes
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['consumer_affairs_officer', 'auditor']));

drop policy if exists sub_admin_read_dispute_evidence on governance.dispute_evidence;
create policy sub_admin_read_dispute_evidence on governance.dispute_evidence
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['consumer_affairs_officer', 'auditor']));

drop policy if exists consumer_affairs_update_disputes on governance.disputes;
create policy consumer_affairs_update_disputes on governance.disputes
  for update to agritech_runtime
  using (governance.current_actor_has_active_role(array['consumer_affairs_officer']))
  with check (
    governance.current_actor_has_active_role(array['consumer_affairs_officer'])
    and lower(coalesce(resolution_status, '')) in ('open', 'under_review', 'resolved', 'dismissed', 'escalated')
    and (
      assigned_to is null
      or assigned_to = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    )
  );

-- Auditor Read-Only Governance Tables (audit_logs, reports, anomalies)
revoke insert, update, delete, truncate on table
  governance.audit_logs,
  governance.reports,
  governance.anomalies
  from agritech_runtime;

grant select (id, actor_id, action_type, entity_reference, action_time, old_value, new_value)
  on governance.audit_logs to agritech_runtime;
grant select (id, requested_by, report_type, subject_ref, period, generated_date, findings, report_status)
  on governance.reports to agritech_runtime;
grant select (id, reviewer_id, anomaly_type, subject_ref, severity, detected_date, resolution_status)
  on governance.anomalies to agritech_runtime;

drop policy if exists auditor_read_audit_logs on governance.audit_logs;
create policy auditor_read_audit_logs on governance.audit_logs
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['auditor']));

drop policy if exists auditor_read_reports on governance.reports;
create policy auditor_read_reports on governance.reports
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['auditor']));

drop policy if exists auditor_read_anomalies on governance.anomalies;
create policy auditor_read_anomalies on governance.anomalies
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['auditor']));

-- ============================================================================
-- 4. PAYMENT SCHEMA: Auditor Strictly Read-Only Transaction Assurance Ledger
-- ============================================================================

create or replace function payment.is_active_auditor()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, payment, identity, pg_temp
as $$
  select exists (
    select 1
    from identity.profiles p
    join identity.user_roles ur on ur.user_id = p.id
    where p.id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
      and p.status = 'active'
      and ur.role_code = 'auditor'
  );
$$;

revoke all on function payment.is_active_auditor() from public, anon, authenticated, service_role, agritech_api;
grant execute on function payment.is_active_auditor() to agritech_runtime;

grant select (id, transaction_id, payout_account_id, amount, status, settled_at)
  on payment.settlements to agritech_runtime;

drop policy if exists auditor_read_transactions on payment.transactions;
create policy auditor_read_transactions on payment.transactions
  for select to agritech_runtime
  using (payment.is_active_auditor());

drop policy if exists auditor_read_escrows on payment.escrows;
create policy auditor_read_escrows on payment.escrows
  for select to agritech_runtime
  using (payment.is_active_auditor());

drop policy if exists auditor_read_settlements on payment.settlements;
create policy auditor_read_settlements on payment.settlements
  for select to agritech_runtime
  using (payment.is_active_auditor());

drop policy if exists auditor_read_refunds on payment.refunds;
create policy auditor_read_refunds on payment.refunds
  for select to agritech_runtime
  using (payment.is_active_auditor());

drop policy if exists auditor_read_receipts on payment.receipts;
create policy auditor_read_receipts on payment.receipts
  for select to agritech_runtime
  using (payment.is_active_auditor());

commit;
