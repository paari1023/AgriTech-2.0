-- REVIEW ONLY: adds Super Admin portal schema, sector/unit hierarchy,
-- administrator invitations, access requests, scoped permissions, session
-- invalidation, and immutable governance audit logging functions.
-- Do not apply to the shared Supabase database without explicit DBA approval.
begin;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 007 must be reviewed/applied by an approved database administrator';
  end if;
  if to_regclass('identity.users') is null
    or to_regclass('identity.firebase_identities') is null
    or to_regclass('identity.password_credentials') is null
    or to_regclass('identity.sessions') is null
    or to_regclass('identity.profiles') is null
    or to_regclass('identity.roles') is null
    or to_regclass('identity.permissions') is null
    or to_regclass('identity.user_roles') is null
    or to_regclass('identity.role_permissions') is null
    or to_regclass('governance.audit_logs') is null then
    raise exception 'migrations 001 through 005 objects must exist before migration 007';
  end if;
  if to_regclass('identity.admin_sectors') is not null
    or to_regclass('identity.admin_units') is not null
    or to_regclass('identity.admin_assignments') is not null
    or to_regclass('identity.admin_invitations') is not null
    or to_regclass('identity.admin_access_requests') is not null then
    raise exception 'one or more migration 007 objects already exist; inspect database state manually';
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
end
$$;

-- 1. Canonical roles and granular least-privilege permissions.
insert into identity.roles (code, description) values
  ('department_admin', 'Department Admin')
on conflict (code) do nothing;

insert into identity.permissions (code, description) values
  ('admin.sectors.read', 'View administrative sectors'),
  ('admin.sectors.manage', 'Create, edit, and toggle administrative sectors'),
  ('admin.units.read', 'View administrative units'),
  ('admin.units.manage', 'Create, edit, and toggle administrative units'),
  ('admin.roles.read', 'View administrative roles and permission definitions'),
  ('admin.roles.manage', 'Configure sector role availability and role permissions'),
  ('admin.invitations.read', 'View administrator invitations'),
  ('admin.invitations.manage', 'Send, resend, and revoke administrator invitations'),
  ('admin.users.read', 'View administrator directory and assignments'),
  ('admin.users.manage', 'Edit, suspend, restore, and revoke administrator access'),
  ('admin.access_requests.read', 'View staff access requests'),
  ('admin.access_requests.review', 'Approve or reject staff access requests'),
  ('admin.audit.read', 'Read immutable administrative audit logs'),
  ('records.read', 'View records within assigned sector or unit scope'),
  ('records.create', 'Create records within assigned sector or unit scope'),
  ('records.update', 'Update records within assigned sector or unit scope'),
  ('users.unit.manage', 'Manage operational staff within assigned unit'),
  ('requests.review', 'Approve or reject operational requests within assigned scope'),
  ('sector.settings.manage', 'Manage sector-specific operational settings'),
  ('reports.read', 'View sector and operational reports'),
  ('audit.logs.read', 'Inspect compliance and operational audit records')
on conflict (code) do update set description = excluded.description;

insert into identity.role_permissions (role_code, permission_code) values
  ('super_admin', 'admin.sectors.read'),
  ('super_admin', 'admin.sectors.manage'),
  ('super_admin', 'admin.units.read'),
  ('super_admin', 'admin.units.manage'),
  ('super_admin', 'admin.roles.read'),
  ('super_admin', 'admin.roles.manage'),
  ('super_admin', 'admin.invitations.read'),
  ('super_admin', 'admin.invitations.manage'),
  ('super_admin', 'admin.users.read'),
  ('super_admin', 'admin.users.manage'),
  ('super_admin', 'admin.access_requests.read'),
  ('super_admin', 'admin.access_requests.review'),
  ('super_admin', 'admin.audit.read'),
  ('super_admin', 'reports.read'),
  ('department_admin', 'records.read'),
  ('department_admin', 'records.create'),
  ('department_admin', 'records.update'),
  ('department_admin', 'users.unit.manage'),
  ('department_admin', 'requests.review'),
  ('department_admin', 'sector.settings.manage'),
  ('department_admin', 'reports.read'),
  ('agriculture_officer', 'records.read'),
  ('agriculture_officer', 'records.create'),
  ('agriculture_officer', 'records.update'),
  ('agriculture_officer', 'requests.review'),
  ('agriculture_officer', 'reports.read'),
  ('land_registry_officer', 'records.read'),
  ('land_registry_officer', 'records.create'),
  ('land_registry_officer', 'records.update'),
  ('land_registry_officer', 'requests.review'),
  ('land_registry_officer', 'reports.read'),
  ('environmental_officer', 'records.read'),
  ('environmental_officer', 'records.create'),
  ('environmental_officer', 'records.update'),
  ('environmental_officer', 'requests.review'),
  ('environmental_officer', 'reports.read'),
  ('consumer_affairs_officer', 'records.read'),
  ('consumer_affairs_officer', 'records.update'),
  ('consumer_affairs_officer', 'requests.review'),
  ('consumer_affairs_officer', 'reports.read'),
  ('bank_officer', 'records.read'),
  ('bank_officer', 'records.create'),
  ('bank_officer', 'records.update'),
  ('bank_officer', 'requests.review'),
  ('bank_officer', 'reports.read'),
  ('auditor', 'records.read'),
  ('auditor', 'reports.read'),
  ('auditor', 'audit.logs.read')
on conflict (role_code, permission_code) do nothing;

-- Ensure case-insensitive email uniqueness when an email is present on a profile.
create unique index if not exists profiles_email_lower_uniq
  on identity.profiles (lower(email))
  where email is not null and btrim(email) <> '';

create index if not exists audit_logs_action_time_idx
  on governance.audit_logs (action_time desc);

-- 2. Administrative hierarchy, assignments, invitations, and access requests.
create table identity.admin_sectors (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_]{1,48}$'),
  name text not null check (pg_catalog.char_length(pg_catalog.btrim(name)) between 2 and 100),
  description text not null default '' check (pg_catalog.char_length(description) <= 500),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid references identity.profiles(id),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create table identity.admin_sector_roles (
  sector_id uuid not null references identity.admin_sectors(id) on delete cascade,
  role_code text not null references identity.roles(code) check (role_code <> 'super_admin'),
  primary key (sector_id, role_code)
);

create table identity.admin_units (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  sector_id uuid not null references identity.admin_sectors(id),
  unit_type text not null check (pg_catalog.char_length(pg_catalog.btrim(unit_type)) between 2 and 80),
  code text not null check (code ~ '^[a-z0-9][a-z0-9_-]{1,48}$'),
  name text not null check (pg_catalog.char_length(pg_catalog.btrim(name)) between 2 and 120),
  description text not null default '' check (pg_catalog.char_length(description) <= 500),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid references identity.profiles(id),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  unique (sector_id, code)
);

create index admin_units_sector_idx on identity.admin_units (sector_id);

create table identity.admin_assignments (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  user_id uuid not null references identity.profiles(id),
  role_code text not null references identity.roles(code),
  sector_id uuid references identity.admin_sectors(id),
  unit_id uuid references identity.admin_units(id),
  scope_level text not null check (scope_level in ('platform', 'sector', 'unit')),
  permissions text[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'suspended', 'revoked')),
  assigned_by uuid references identity.profiles(id),
  assigned_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  revoked_by uuid references identity.profiles(id),
  revoked_at timestamptz,
  check (
    (scope_level = 'platform' and role_code = 'super_admin' and sector_id is null and unit_id is null)
    or (scope_level = 'sector' and role_code <> 'super_admin' and sector_id is not null and unit_id is null)
    or (scope_level = 'unit' and role_code <> 'super_admin' and sector_id is not null and unit_id is not null)
  )
);

create index admin_assignments_user_idx on identity.admin_assignments (user_id);
create index admin_assignments_sector_idx on identity.admin_assignments (sector_id);
create index admin_assignments_unit_idx on identity.admin_assignments (unit_id);

create unique index admin_assignments_active_uniq
  on identity.admin_assignments (
    user_id,
    role_code,
    (coalesce(sector_id, '00000000-0000-0000-0000-000000000000'::uuid)),
    (coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid))
  )
  where status <> 'revoked';

create table identity.admin_invitations (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  email text not null check (email = lower(pg_catalog.btrim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  token_hash bytea not null unique check (pg_catalog.octet_length(token_hash) = 32),
  role_code text not null references identity.roles(code) check (role_code <> 'super_admin'),
  sector_id uuid not null references identity.admin_sectors(id),
  unit_id uuid references identity.admin_units(id),
  scope_level text not null check (scope_level in ('sector', 'unit')),
  permissions text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'expired', 'revoked')),
  invited_by uuid not null references identity.profiles(id),
  created_at timestamptz not null default pg_catalog.statement_timestamp(),
  last_sent_at timestamptz not null default pg_catalog.statement_timestamp(),
  expires_at timestamptz not null,
  accepted_by uuid references identity.profiles(id),
  accepted_at timestamptz,
  revoked_by uuid references identity.profiles(id),
  revoked_at timestamptz,
  check (
    (scope_level = 'sector' and unit_id is null)
    or (scope_level = 'unit' and unit_id is not null)
  ),
  check (expires_at > created_at),
  check (expires_at <= last_sent_at + interval '72 hours')
);

create index admin_invitations_email_idx on identity.admin_invitations (email);
create index admin_invitations_status_idx on identity.admin_invitations (status, expires_at);

create unique index admin_invitations_pending_uniq
  on identity.admin_invitations (
    email,
    role_code,
    sector_id,
    (coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid))
  )
  where status = 'pending';

create table identity.admin_access_requests (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  user_id uuid not null references identity.profiles(id),
  requester_email text not null check (requester_email = lower(pg_catalog.btrim(requester_email)) and requester_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  requester_name text not null check (pg_catalog.char_length(pg_catalog.btrim(requester_name)) between 2 and 100),
  requested_sector_id uuid not null references identity.admin_sectors(id),
  requested_unit_id uuid references identity.admin_units(id),
  requested_role_code text not null references identity.roles(code) check (requested_role_code <> 'super_admin'),
  justification text not null default '' check (pg_catalog.char_length(justification) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references identity.profiles(id),
  reviewed_at timestamptz,
  assigned_unit_id uuid references identity.admin_units(id),
  assigned_permissions text[] not null default '{}',
  rejection_reason text check (rejection_reason is null or pg_catalog.char_length(rejection_reason) <= 500),
  created_at timestamptz not null default pg_catalog.now()
);

create index admin_access_requests_status_idx on identity.admin_access_requests (status, created_at desc);

create unique index admin_access_requests_pending_uniq
  on identity.admin_access_requests (user_id, requested_sector_id, requested_role_code)
  where status = 'pending';

alter table identity.admin_sectors enable row level security;
alter table identity.admin_sector_roles enable row level security;
alter table identity.admin_units enable row level security;
alter table identity.admin_assignments enable row level security;
alter table identity.admin_invitations enable row level security;
alter table identity.admin_access_requests enable row level security;

revoke all on table
  identity.admin_sectors,
  identity.admin_sector_roles,
  identity.admin_units,
  identity.admin_assignments,
  identity.admin_invitations,
  identity.admin_access_requests
  from public, anon, authenticated, service_role, agritech_runtime, agritech_api;

-- Seed canonical AgriTech administrative sectors aligned with existing schemas and roles.
-- Institutional units are intentionally NOT hardcoded; Super Admins create real units.
insert into identity.admin_sectors (code, name, description, status) values
  ('agriculture', 'Agriculture & Crop Management', 'Crop cultivation, extension advisory, farmer verification, and regional agronomy operations.', 'active'),
  ('land_registry', 'Land Registry & Tenure', 'Land plot verification, ownership validation, and tenancy/lease governance.', 'active'),
  ('environment', 'Environmental Oversight', 'Environmental compliance, soil stewardship, and sustainability standards.', 'active'),
  ('consumer_affairs', 'Consumer Affairs & Market Regulation', 'Fair pricing oversight, market conduct, and consumer protection across produce listings.', 'active'),
  ('banking', 'Banking & Financial Services', 'Partner banks, credit assessments, agricultural financing, escrow, and payment governance.', 'active'),
  ('storage', 'Storage & Inventory Operations', 'Warehouse registration, capacity compliance, and cold-chain/storage supervision.', 'active'),
  ('logistics', 'Transportation & Logistics', 'Fleet verification, transport corridors, and delivery assurance.', 'active'),
  ('audit', 'Audit & Assurance', 'Independent platform compliance monitoring, reporting, and read-only governance review.', 'active')
on conflict (code) do nothing;

insert into identity.admin_sector_roles (sector_id, role_code)
select s.id, mapping.role_code
from identity.admin_sectors s
join (values
  ('agriculture', 'department_admin'),
  ('agriculture', 'agriculture_officer'),
  ('land_registry', 'department_admin'),
  ('land_registry', 'land_registry_officer'),
  ('environment', 'department_admin'),
  ('environment', 'environmental_officer'),
  ('consumer_affairs', 'department_admin'),
  ('consumer_affairs', 'consumer_affairs_officer'),
  ('banking', 'department_admin'),
  ('banking', 'bank_officer'),
  ('storage', 'department_admin'),
  ('logistics', 'department_admin'),
  ('audit', 'auditor')
) as mapping(sector_code, role_code) on mapping.sector_code = s.code
on conflict do nothing;

-- 3. Internal security helpers (not directly executable by runtime).
create function identity.assert_super_admin(p_actor_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
begin
  if p_actor_id is null then
    raise exception using errcode = '42501', message = 'super admin authority is required';
  end if;
  if not exists (
    select 1
    from identity.profiles p
    join identity.user_roles ur on ur.user_id = p.id
    where p.id = p_actor_id
      and p.status = 'active'
      and ur.role_code = 'super_admin'
  ) then
    raise exception using errcode = '42501', message = 'super admin authority is required';
  end if;
end
$$;

create function identity.write_admin_audit(
  p_actor_id uuid,
  p_action_type text,
  p_entity_reference text,
  p_old_value jsonb,
  p_new_value jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
begin
  insert into governance.audit_logs (actor_id, action_type, entity_reference, action_time, old_value, new_value)
  values (p_actor_id, p_action_type, p_entity_reference, pg_catalog.statement_timestamp(), p_old_value, p_new_value);
end
$$;

create function identity.validate_admin_permissions(p_permissions text[])
returns text[]
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
declare
  cleaned text[];
begin
  if p_permissions is null or pg_catalog.cardinality(p_permissions) = 0 then
    return '{}'::text[];
  end if;
  select array_agg(distinct perm order by perm)
  into cleaned
  from pg_catalog.unnest(p_permissions) as perm
  where perm is not null and pg_catalog.btrim(perm) <> '';

  if cleaned is null then
    return '{}'::text[];
  end if;
  if exists (
    select 1
    from pg_catalog.unnest(cleaned) as requested(code)
    where not exists (select 1 from identity.permissions p where p.code = requested.code)
       or requested.code like 'admin.%'
  ) then
    raise exception using errcode = '22023', message = 'one or more requested permissions are invalid or restricted';
  end if;
  return cleaned;
end
$$;

-- 4. Runtime-callable SECURITY DEFINER functions.
create function identity.lookup_super_admin_credential(p_identifier text)
returns table (user_id uuid, password_hash text, auth_version bigint)
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
declare
  clean_identifier text;
  normalized_phone text;
begin
  clean_identifier := pg_catalog.btrim(coalesce(p_identifier, ''));
  if clean_identifier = '' then
    return;
  end if;
  normalized_phone := identity.normalize_mobile(clean_identifier);

  return query
  select u.id, pc.password_hash, u.auth_version
  from identity.users u
  join identity.password_credentials pc on pc.user_id = u.id
  join identity.profiles p on p.id = u.id
  left join identity.firebase_identities fi on fi.user_id = u.id
  where p.status = 'active'
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id = u.id and ur.role_code = 'super_admin'
    )
    and (
      (p.email is not null and lower(p.email) = lower(clean_identifier))
      or (normalized_phone is not null and (fi.phone_number = normalized_phone or identity.normalize_mobile(p.contact_no) = normalized_phone))
    )
  limit 1;
end
$$;

create function identity.record_admin_security_event(
  p_actor_id uuid,
  p_action_type text,
  p_entity_reference text,
  p_details jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
begin
  if p_actor_id is null or not exists (select 1 from identity.profiles p where p.id = p_actor_id) then
    raise exception using errcode = '42501', message = 'valid actor identity is required';
  end if;
  if p_action_type not in ('super_admin.login', 'super_admin.logout', 'staff.login') then
    raise exception using errcode = '22023', message = 'unsupported security event type';
  end if;
  if p_action_type in ('super_admin.login', 'super_admin.logout') then
    perform identity.assert_super_admin(p_actor_id);
  end if;
  perform identity.write_admin_audit(p_actor_id, p_action_type, p_entity_reference, null, p_details);
end
$$;

create function identity.get_user_admin_context(p_user_id uuid)
returns table (
  email text,
  extra_permissions text[],
  assignments jsonb
)
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
begin
  return query
  select
    coalesce(p.email, ''),
    coalesce((
      select array_agg(distinct perm order by perm)
      from identity.admin_assignments aa
      cross join lateral pg_catalog.unnest(aa.permissions) as perm
      where aa.user_id = p.id and aa.status = 'active'
    ), '{}'::text[]),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', aa.id::text,
          'roleCode', aa.role_code,
          'sectorId', coalesce(aa.sector_id::text, ''),
          'sectorCode', coalesce(s.code, ''),
          'sectorName', coalesce(s.name, ''),
          'unitId', coalesce(aa.unit_id::text, ''),
          'unitName', coalesce(u.name, ''),
          'unitType', coalesce(u.unit_type, ''),
          'scopeLevel', aa.scope_level,
          'permissions', aa.permissions,
          'status', aa.status
        ) order by aa.assigned_at desc
      )
      from identity.admin_assignments aa
      left join identity.admin_sectors s on s.id = aa.sector_id
      left join identity.admin_units u on u.id = aa.unit_id
      where aa.user_id = p.id and aa.status = 'active'
    ), '[]'::jsonb)
  from identity.profiles p
  where p.id = p_user_id;
end
$$;

create function identity.admin_overview_stats(p_actor_id uuid)
returns table (
  total_administrators bigint,
  active_administrators bigint,
  suspended_administrators bigint,
  pending_invitations bigint,
  pending_access_requests bigint,
  active_sectors bigint,
  total_units bigint
)
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
begin
  perform identity.assert_super_admin(p_actor_id);
  return query
  select
    (select count(distinct ur.user_id) from identity.user_roles ur
      where ur.role_code in (
        'super_admin', 'department_admin', 'agriculture_officer', 'land_registry_officer',
        'environmental_officer', 'consumer_affairs_officer', 'bank_officer', 'auditor'
      )),
    (select count(distinct ur.user_id) from identity.user_roles ur
      join identity.profiles p on p.id = ur.user_id
      where p.status = 'active' and ur.role_code in (
        'super_admin', 'department_admin', 'agriculture_officer', 'land_registry_officer',
        'environmental_officer', 'consumer_affairs_officer', 'bank_officer', 'auditor'
      )),
    (select count(distinct ur.user_id) from identity.user_roles ur
      join identity.profiles p on p.id = ur.user_id
      where p.status = 'suspended' and ur.role_code in (
        'super_admin', 'department_admin', 'agriculture_officer', 'land_registry_officer',
        'environmental_officer', 'consumer_affairs_officer', 'bank_officer', 'auditor'
      )),
    (select count(*) from identity.admin_invitations i where i.status = 'pending' and i.expires_at > pg_catalog.now()),
    (select count(*) from identity.admin_access_requests r where r.status = 'pending'),
    (select count(*) from identity.admin_sectors s where s.status = 'active'),
    (select count(*) from identity.admin_units u where u.status = 'active');
end
$$;

-- Sectors
create function identity.admin_list_sectors(p_actor_id uuid)
returns table (
  id uuid,
  code text,
  name text,
  description text,
  status text,
  role_codes text[],
  unit_count bigint,
  admin_count bigint,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
begin
  perform identity.assert_super_admin(p_actor_id);
  return query
  select
    s.id,
    s.code,
    s.name,
    s.description,
    s.status,
    coalesce((select array_agg(sr.role_code order by sr.role_code) from identity.admin_sector_roles sr where sr.sector_id = s.id), '{}'::text[]),
    (select count(*) from identity.admin_units u where u.sector_id = s.id),
    (select count(distinct a.user_id) from identity.admin_assignments a where a.sector_id = s.id and a.status = 'active'),
    s.created_at,
    s.updated_at
  from identity.admin_sectors s
  order by s.name asc;
end
$$;

create function identity.admin_create_sector(
  p_actor_id uuid,
  p_code text,
  p_name text,
  p_description text,
  p_role_codes text[]
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  new_id uuid;
  clean_code text;
  clean_name text;
begin
  perform identity.assert_super_admin(p_actor_id);
  clean_code := lower(pg_catalog.btrim(coalesce(p_code, '')));
  clean_name := pg_catalog.btrim(coalesce(p_name, ''));
  if clean_code !~ '^[a-z][a-z0-9_]{1,48}$' or pg_catalog.char_length(clean_name) not between 2 and 100 then
    raise exception using errcode = '22023', message = 'invalid sector code or name';
  end if;

  insert into identity.admin_sectors (code, name, description, status, created_by)
  values (clean_code, clean_name, pg_catalog.btrim(coalesce(p_description, '')), 'active', p_actor_id)
  returning identity.admin_sectors.id into new_id;

  if p_role_codes is not null and pg_catalog.cardinality(p_role_codes) > 0 then
    if exists (
      select 1 from pg_catalog.unnest(p_role_codes) as rc(code)
      where rc.code = 'super_admin' or not exists (select 1 from identity.roles r where r.code = rc.code)
    ) then
      raise exception using errcode = '22023', message = 'invalid sector role configuration';
    end if;
    insert into identity.admin_sector_roles (sector_id, role_code)
    select distinct new_id, rc.code from pg_catalog.unnest(p_role_codes) as rc(code);
  end if;

  perform identity.write_admin_audit(
    p_actor_id, 'sector.created', 'sector:' || new_id::text, null,
    jsonb_build_object('code', clean_code, 'name', clean_name, 'roles', coalesce(p_role_codes, '{}'::text[]))
  );
  return new_id;
end
$$;

create function identity.admin_update_sector(
  p_actor_id uuid,
  p_sector_id uuid,
  p_name text,
  p_description text,
  p_status text,
  p_role_codes text[]
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  old_row record;
  clean_name text;
begin
  perform identity.assert_super_admin(p_actor_id);
  select s.name, s.description, s.status into old_row
  from identity.admin_sectors s where s.id = p_sector_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'sector not found';
  end if;
  clean_name := pg_catalog.btrim(coalesce(p_name, ''));
  if pg_catalog.char_length(clean_name) not between 2 and 100 or p_status not in ('active', 'inactive') then
    raise exception using errcode = '22023', message = 'invalid sector update parameters';
  end if;

  update identity.admin_sectors
  set name = clean_name,
      description = pg_catalog.btrim(coalesce(p_description, '')),
      status = p_status,
      updated_at = pg_catalog.statement_timestamp()
  where id = p_sector_id;

  if p_role_codes is not null then
    if exists (
      select 1 from pg_catalog.unnest(p_role_codes) as rc(code)
      where rc.code = 'super_admin' or not exists (select 1 from identity.roles r where r.code = rc.code)
    ) then
      raise exception using errcode = '22023', message = 'invalid sector role configuration';
    end if;
    delete from identity.admin_sector_roles where sector_id = p_sector_id;
    insert into identity.admin_sector_roles (sector_id, role_code)
    select distinct p_sector_id, rc.code from pg_catalog.unnest(p_role_codes) as rc(code);
  end if;

  perform identity.write_admin_audit(
    p_actor_id, 'sector.updated', 'sector:' || p_sector_id::text,
    jsonb_build_object('name', old_row.name, 'status', old_row.status),
    jsonb_build_object('name', clean_name, 'status', p_status, 'roles', coalesce(p_role_codes, '{}'::text[]))
  );
end
$$;

-- Units
create function identity.admin_list_units(p_actor_id uuid, p_sector_id uuid)
returns table (
  id uuid,
  sector_id uuid,
  sector_code text,
  sector_name text,
  unit_type text,
  code text,
  name text,
  description text,
  status text,
  admin_count bigint,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
begin
  perform identity.assert_super_admin(p_actor_id);
  return query
  select
    u.id,
    u.sector_id,
    s.code,
    s.name,
    u.unit_type,
    u.code,
    u.name,
    u.description,
    u.status,
    (select count(distinct a.user_id) from identity.admin_assignments a where a.unit_id = u.id and a.status = 'active'),
    u.created_at,
    u.updated_at
  from identity.admin_units u
  join identity.admin_sectors s on s.id = u.sector_id
  where p_sector_id is null or u.sector_id = p_sector_id
  order by s.name asc, u.unit_type asc, u.name asc;
end
$$;

create function identity.admin_create_unit(
  p_actor_id uuid,
  p_sector_id uuid,
  p_unit_type text,
  p_code text,
  p_name text,
  p_description text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  new_id uuid;
  clean_code text;
  clean_name text;
  clean_type text;
begin
  perform identity.assert_super_admin(p_actor_id);
  if not exists (select 1 from identity.admin_sectors s where s.id = p_sector_id) then
    raise exception using errcode = 'P0002', message = 'sector not found';
  end if;
  clean_code := lower(pg_catalog.btrim(coalesce(p_code, '')));
  clean_name := pg_catalog.btrim(coalesce(p_name, ''));
  clean_type := pg_catalog.btrim(coalesce(p_unit_type, ''));
  if clean_code !~ '^[a-z0-9][a-z0-9_-]{1,48}$'
    or pg_catalog.char_length(clean_name) not between 2 and 120
    or pg_catalog.char_length(clean_type) not between 2 and 80 then
    raise exception using errcode = '22023', message = 'invalid unit parameters';
  end if;

  insert into identity.admin_units (sector_id, unit_type, code, name, description, status, created_by)
  values (p_sector_id, clean_type, clean_code, clean_name, pg_catalog.btrim(coalesce(p_description, '')), 'active', p_actor_id)
  returning identity.admin_units.id into new_id;

  perform identity.write_admin_audit(
    p_actor_id, 'unit.created', 'unit:' || new_id::text, null,
    jsonb_build_object('sectorId', p_sector_id::text, 'unitType', clean_type, 'code', clean_code, 'name', clean_name)
  );
  return new_id;
end
$$;

create function identity.admin_update_unit(
  p_actor_id uuid,
  p_unit_id uuid,
  p_unit_type text,
  p_name text,
  p_description text,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  old_row record;
  clean_name text;
  clean_type text;
begin
  perform identity.assert_super_admin(p_actor_id);
  select u.unit_type, u.name, u.status into old_row
  from identity.admin_units u where u.id = p_unit_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'unit not found';
  end if;
  clean_name := pg_catalog.btrim(coalesce(p_name, ''));
  clean_type := pg_catalog.btrim(coalesce(p_unit_type, ''));
  if pg_catalog.char_length(clean_name) not between 2 and 120
    or pg_catalog.char_length(clean_type) not between 2 and 80
    or p_status not in ('active', 'inactive') then
    raise exception using errcode = '22023', message = 'invalid unit update parameters';
  end if;

  update identity.admin_units
  set unit_type = clean_type,
      name = clean_name,
      description = pg_catalog.btrim(coalesce(p_description, '')),
      status = p_status,
      updated_at = pg_catalog.statement_timestamp()
  where id = p_unit_id;

  perform identity.write_admin_audit(
    p_actor_id, 'unit.updated', 'unit:' || p_unit_id::text,
    jsonb_build_object('unitType', old_row.unit_type, 'name', old_row.name, 'status', old_row.status),
    jsonb_build_object('unitType', clean_type, 'name', clean_name, 'status', p_status)
  );
end
$$;

-- Roles and permissions catalog
create function identity.admin_list_roles_and_permissions(p_actor_id uuid)
returns table (
  roles jsonb,
  permissions jsonb
)
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
begin
  perform identity.assert_super_admin(p_actor_id);
  return query
  select
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'code', r.code,
          'description', coalesce(r.description, r.code),
          'permissions', coalesce((
            select jsonb_agg(rp.permission_code order by rp.permission_code)
            from identity.role_permissions rp where rp.role_code = r.code
          ), '[]'::jsonb),
          'sectorCodes', coalesce((
            select jsonb_agg(s.code order by s.code)
            from identity.admin_sector_roles sr
            join identity.admin_sectors s on s.id = sr.sector_id
            where sr.role_code = r.code
          ), '[]'::jsonb)
        ) order by r.code
      )
      from identity.roles r
      where r.code in (
        'super_admin', 'department_admin', 'agriculture_officer', 'land_registry_officer',
        'environmental_officer', 'consumer_affairs_officer', 'bank_officer', 'auditor'
      )
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(
        jsonb_build_object('code', p.code, 'description', coalesce(p.description, p.code))
        order by p.code
      )
      from identity.permissions p
    ), '[]'::jsonb);
end
$$;

create function identity.admin_set_role_permissions(
  p_actor_id uuid,
  p_role_code text,
  p_permissions text[]
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  cleaned text[];
  old_perms text[];
begin
  perform identity.assert_super_admin(p_actor_id);
  if p_role_code not in (
    'department_admin', 'agriculture_officer', 'land_registry_officer',
    'environmental_officer', 'consumer_affairs_officer', 'bank_officer', 'auditor'
  ) then
    raise exception using errcode = '22023', message = 'role permissions cannot be modified for this role';
  end if;
  cleaned := identity.validate_admin_permissions(p_permissions);

  select coalesce(array_agg(rp.permission_code order by rp.permission_code), '{}'::text[])
  into old_perms
  from identity.role_permissions rp where rp.role_code = p_role_code;

  delete from identity.role_permissions where role_code = p_role_code;
  insert into identity.role_permissions (role_code, permission_code)
  select p_role_code, perm from pg_catalog.unnest(cleaned) as perm;

  perform identity.write_admin_audit(
    p_actor_id, 'role.permissions_updated', 'role:' || p_role_code,
    jsonb_build_object('permissions', old_perms),
    jsonb_build_object('permissions', cleaned)
  );
end
$$;

-- Invitations
create function identity.admin_create_invitation(
  p_actor_id uuid,
  p_email text,
  p_token_hash bytea,
  p_role_code text,
  p_sector_id uuid,
  p_unit_id uuid,
  p_scope_level text,
  p_permissions text[],
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  new_id uuid;
  clean_email text;
  cleaned_perms text[];
begin
  perform identity.assert_super_admin(p_actor_id);
  clean_email := lower(pg_catalog.btrim(coalesce(p_email, '')));
  if clean_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or p_token_hash is null or pg_catalog.octet_length(p_token_hash) <> 32
    or p_role_code not in (
      'department_admin', 'agriculture_officer', 'land_registry_officer',
      'environmental_officer', 'consumer_affairs_officer', 'bank_officer', 'auditor'
    )
    or p_scope_level not in ('sector', 'unit')
    or (p_scope_level = 'unit' and p_unit_id is null)
    or (p_scope_level = 'sector' and p_unit_id is not null) then
    raise exception using errcode = '22023', message = 'invalid administrator invitation parameters';
  end if;

  if not exists (select 1 from identity.admin_sectors s where s.id = p_sector_id and s.status = 'active') then
    raise exception using errcode = '22023', message = 'selected sector is unavailable';
  end if;
  if not exists (
    select 1 from identity.admin_sector_roles sr
    where sr.sector_id = p_sector_id and sr.role_code = p_role_code
  ) then
    raise exception using errcode = '22023', message = 'selected role is not enabled for this sector';
  end if;
  if p_unit_id is not null and not exists (
    select 1 from identity.admin_units u
    where u.id = p_unit_id and u.sector_id = p_sector_id and u.status = 'active'
  ) then
    raise exception using errcode = '22023', message = 'selected unit does not belong to the sector or is inactive';
  end if;

  cleaned_perms := identity.validate_admin_permissions(p_permissions);

  -- Mark stale pending invitations expired before uniqueness check.
  update identity.admin_invitations
  set status = 'expired'
  where status = 'pending' and expires_at <= pg_catalog.statement_timestamp();

  insert into identity.admin_invitations (
    email, token_hash, role_code, sector_id, unit_id, scope_level,
    permissions, status, invited_by, expires_at
  ) values (
    clean_email, p_token_hash, p_role_code, p_sector_id, p_unit_id, p_scope_level,
    cleaned_perms, 'pending', p_actor_id, p_expires_at
  )
  returning identity.admin_invitations.id into new_id;

  perform identity.write_admin_audit(
    p_actor_id, 'invitation.sent', 'invitation:' || new_id::text, null,
    jsonb_build_object(
      'email', clean_email,
      'roleCode', p_role_code,
      'sectorId', p_sector_id::text,
      'unitId', coalesce(p_unit_id::text, ''),
      'scopeLevel', p_scope_level,
      'permissions', cleaned_perms
    )
  );
  return new_id;
end
$$;

create function identity.admin_list_invitations(p_actor_id uuid, p_status text)
returns table (
  id uuid,
  email text,
  role_code text,
  sector_id uuid,
  sector_name text,
  unit_id uuid,
  unit_name text,
  unit_type text,
  scope_level text,
  permissions text[],
  status text,
  invited_by_name text,
  created_at timestamptz,
  last_sent_at timestamptz,
  expires_at timestamptz,
  accepted_at timestamptz,
  revoked_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
begin
  perform identity.assert_super_admin(p_actor_id);
  update identity.admin_invitations
  set status = 'expired'
  where identity.admin_invitations.status = 'pending'
    and identity.admin_invitations.expires_at <= pg_catalog.statement_timestamp();

  return query
  select
    i.id,
    i.email,
    i.role_code,
    i.sector_id,
    s.name,
    i.unit_id,
    coalesce(u.name, ''),
    coalesce(u.unit_type, ''),
    i.scope_level,
    i.permissions,
    i.status,
    inviter.display_name,
    i.created_at,
    i.last_sent_at,
    i.expires_at,
    i.accepted_at,
    i.revoked_at
  from identity.admin_invitations i
  join identity.admin_sectors s on s.id = i.sector_id
  left join identity.admin_units u on u.id = i.unit_id
  join identity.profiles inviter on inviter.id = i.invited_by
  where p_status is null or pg_catalog.btrim(p_status) = '' or i.status = p_status
  order by i.created_at desc;
end
$$;

create function identity.admin_resend_invitation(
  p_actor_id uuid,
  p_invitation_id uuid,
  p_new_token_hash bytea,
  p_new_expires_at timestamptz
)
returns table (email text, role_code text, sector_name text, unit_name text)
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  inv record;
begin
  perform identity.assert_super_admin(p_actor_id);
  if p_new_token_hash is null or pg_catalog.octet_length(p_new_token_hash) <> 32 then
    raise exception using errcode = '22023', message = 'invalid invitation token';
  end if;

  select i.id, i.email, i.role_code, i.sector_id, i.unit_id, i.status,
         s.name as sector_name, s.status as sector_status,
         coalesce(u.name, '') as unit_name, coalesce(u.status, 'active') as unit_status
  into inv
  from identity.admin_invitations i
  join identity.admin_sectors s on s.id = i.sector_id
  left join identity.admin_units u on u.id = i.unit_id
  where i.id = p_invitation_id
  for update of i;

  if not found then
    raise exception using errcode = 'P0002', message = 'invitation not found';
  end if;
  if inv.status not in ('pending', 'expired') then
    raise exception using errcode = '22023', message = 'only pending or expired invitations can be resent';
  end if;
  if inv.sector_status <> 'active' or inv.unit_status <> 'active'
    or not exists (
      select 1 from identity.admin_sector_roles sr
      where sr.sector_id = inv.sector_id and sr.role_code = inv.role_code
    ) then
    raise exception using errcode = '22023', message = 'invitation sector, unit, or role is no longer active';
  end if;

  update identity.admin_invitations
  set token_hash = p_new_token_hash,
      status = 'pending',
      last_sent_at = pg_catalog.statement_timestamp(),
      expires_at = p_new_expires_at
  where id = p_invitation_id;

  perform identity.write_admin_audit(
    p_actor_id, 'invitation.resent', 'invitation:' || p_invitation_id::text,
    jsonb_build_object('status', inv.status),
    jsonb_build_object('status', 'pending', 'email', inv.email, 'expiresAt', p_new_expires_at)
  );

  email := inv.email;
  role_code := inv.role_code;
  sector_name := inv.sector_name;
  unit_name := inv.unit_name;
  return next;
end
$$;

create function identity.admin_revoke_invitation(p_actor_id uuid, p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  inv record;
begin
  perform identity.assert_super_admin(p_actor_id);
  select i.id, i.email, i.status into inv
  from identity.admin_invitations i
  where i.id = p_invitation_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'invitation not found';
  end if;
  if inv.status <> 'pending' then
    raise exception using errcode = '22023', message = 'only pending invitations can be revoked';
  end if;

  update identity.admin_invitations
  set status = 'revoked',
      revoked_by = p_actor_id,
      revoked_at = pg_catalog.statement_timestamp()
  where id = p_invitation_id;

  perform identity.write_admin_audit(
    p_actor_id, 'invitation.revoked', 'invitation:' || p_invitation_id::text,
    jsonb_build_object('status', 'pending', 'email', inv.email),
    jsonb_build_object('status', 'revoked')
  );
end
$$;

create function identity.lookup_admin_invitation(p_token_hash bytea)
returns table (
  id uuid,
  email text,
  role_code text,
  sector_name text,
  unit_name text,
  unit_type text,
  scope_level text,
  permissions text[],
  status text,
  expires_at timestamptz,
  existing_account boolean
)
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
begin
  if p_token_hash is null or pg_catalog.octet_length(p_token_hash) <> 32 then
    return;
  end if;
  return query
  select
    i.id,
    i.email,
    i.role_code,
    s.name,
    coalesce(u.name, ''),
    coalesce(u.unit_type, ''),
    i.scope_level,
    i.permissions,
    case when i.status = 'pending' and i.expires_at <= pg_catalog.now() then 'expired' else i.status end,
    i.expires_at,
    exists (select 1 from identity.profiles p where lower(p.email) = i.email)
  from identity.admin_invitations i
  join identity.admin_sectors s on s.id = i.sector_id
  left join identity.admin_units u on u.id = i.unit_id
  where i.token_hash = p_token_hash;
end
$$;

create function identity.accept_admin_invitation_new_user(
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

  insert into identity.users default values returning id into new_user_id;
  insert into identity.firebase_identities (user_id, firebase_uid, phone_number, phone_verified_at)
  values (new_user_id, verified_uid, verified_phone, pg_catalog.statement_timestamp());
  insert into identity.password_credentials (user_id, password_hash)
  values (new_user_id, p_password_hash);
  insert into identity.profiles (id, display_name, email, contact_no, account_type, status)
  values (new_user_id, clean_display_name, inv.email, verified_phone, 'person', 'active');
  insert into identity.persons (user_id) values (new_user_id);

  insert into identity.user_roles (user_id, role_code, assigned_by)
  values (new_user_id, inv.role_code, inv.invited_by)
  on conflict (user_id, role_code) do nothing;

  if inv.role_code in ('agriculture_officer', 'land_registry_officer', 'environmental_officer', 'consumer_affairs_officer') then
    insert into identity.gov_profiles (user_id) values (new_user_id) on conflict do nothing;
  end if;

  insert into identity.admin_assignments (
    user_id, role_code, sector_id, unit_id, scope_level, permissions, status, assigned_by
  ) values (
    new_user_id, inv.role_code, inv.sector_id, inv.unit_id, inv.scope_level, inv.permissions, 'active', inv.invited_by
  );

  update identity.admin_invitations
  set status = 'accepted',
      accepted_by = new_user_id,
      accepted_at = pg_catalog.statement_timestamp()
  where id = inv.id;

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

create function identity.accept_admin_invitation_existing_user(
  p_token_hash bytea,
  p_expected_email text,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  inv record;
  prof record;
begin
  if p_token_hash is null or pg_catalog.octet_length(p_token_hash) <> 32 or p_user_id is null then
    raise exception using errcode = '22023', message = 'invalid invitation acceptance parameters';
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

  select id, display_name, email, status into prof
  from identity.profiles
  where id = p_user_id
  for update;
  if not found or prof.status <> 'active' then
    raise exception using errcode = '42501', message = 'account is not active';
  end if;

  if prof.email is not null and pg_catalog.btrim(prof.email) <> '' and lower(prof.email) <> inv.email then
    raise exception using errcode = '42501', message = 'signed-in account email does not match the invitation';
  end if;
  if (prof.email is null or pg_catalog.btrim(prof.email) = '') then
    if exists (select 1 from identity.profiles other where lower(other.email) = inv.email and other.id <> p_user_id) then
      raise exception using errcode = '42501', message = 'invitation email belongs to a different account';
    end if;
    update identity.profiles set email = inv.email where id = p_user_id;
  end if;

  insert into identity.user_roles (user_id, role_code, assigned_by)
  values (p_user_id, inv.role_code, inv.invited_by)
  on conflict (user_id, role_code) do nothing;

  if inv.role_code in ('agriculture_officer', 'land_registry_officer', 'environmental_officer', 'consumer_affairs_officer') then
    insert into identity.gov_profiles (user_id) values (p_user_id) on conflict do nothing;
  end if;

  insert into identity.admin_assignments (
    user_id, role_code, sector_id, unit_id, scope_level, permissions, status, assigned_by
  ) values (
    p_user_id, inv.role_code, inv.sector_id, inv.unit_id, inv.scope_level, inv.permissions, 'active', inv.invited_by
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

  update identity.admin_invitations
  set status = 'accepted',
      accepted_by = p_user_id,
      accepted_at = pg_catalog.statement_timestamp()
  where id = inv.id;

  insert into identity.notifications (user_id, notif_type, subject_ref, message, sent_datetime, channel, read_status)
  values (
    inv.invited_by, 'admin_invitation_accepted', 'invitation:' || inv.id::text,
    prof.display_name || ' (' || inv.email || ') accepted the ' || inv.role_code || ' invitation.',
    pg_catalog.statement_timestamp(), 'in_app', false
  );

  perform identity.write_admin_audit(
    p_user_id, 'invitation.accepted', 'invitation:' || inv.id::text,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object('status', 'accepted', 'userId', p_user_id::text, 'email', inv.email, 'roleCode', inv.role_code)
  );
end
$$;

-- Administrator Directory & Access Control (with immediate session invalidation on suspend/revoke)
create function identity.admin_list_administrators(
  p_actor_id uuid,
  p_search text,
  p_sector_id uuid,
  p_unit_id uuid,
  p_role_code text,
  p_status text
)
returns table (
  user_id uuid,
  assignment_id uuid,
  display_name text,
  email text,
  mobile text,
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
  onboarding_status text,
  last_activity_at timestamptz,
  assigned_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
declare
  pattern text;
begin
  perform identity.assert_super_admin(p_actor_id);
  pattern := case when pg_catalog.btrim(coalesce(p_search, '')) = '' then null else '%' || lower(pg_catalog.btrim(p_search)) || '%' end;

  return query
  with admin_rows as (
    select
      p.id as uid,
      aa.id as aid,
      p.display_name as dname,
      coalesce(p.email, '') as uemail,
      coalesce(p.contact_no, '') as umobile,
      coalesce(aa.role_code, ur.role_code) as rcode,
      aa.sector_id as sid,
      coalesce(s.name, case when coalesce(aa.role_code, ur.role_code) = 'super_admin' then 'Platform-wide' else '' end) as sname,
      aa.unit_id as uid_unit,
      coalesce(u.name, '') as uname,
      coalesce(u.unit_type, '') as utype,
      coalesce(aa.scope_level, case when coalesce(aa.role_code, ur.role_code) = 'super_admin' then 'platform' else 'sector' end) as slevel,
      coalesce(aa.permissions, '{}'::text[]) as aperms,
      p.status as astatus,
      coalesce(aa.status, case when p.status = 'suspended' then 'suspended' when p.status = 'deactivated' then 'revoked' else 'active' end) as asg_status,
      case when p.status = 'pending' then 'pending' else 'onboarded' end as onboard_status,
      (select max(sess.created_at) from identity.sessions sess where sess.user_id = p.id) as last_act,
      coalesce(aa.assigned_at, ur.assigned_at) as assigned_time
    from identity.profiles p
    join identity.user_roles ur on ur.user_id = p.id
    left join identity.admin_assignments aa on aa.user_id = p.id and aa.role_code = ur.role_code and aa.status <> 'revoked'
    left join identity.admin_sectors s on s.id = aa.sector_id
    left join identity.admin_units u on u.id = aa.unit_id
    where ur.role_code in (
      'super_admin', 'department_admin', 'agriculture_officer', 'land_registry_officer',
      'environmental_officer', 'consumer_affairs_officer', 'bank_officer', 'auditor'
    )
    union all
    -- Include all revoked historical assignments so history is never hidden or deleted.
    select
      p.id as uid,
      aa.id as aid,
      p.display_name as dname,
      coalesce(p.email, '') as uemail,
      coalesce(p.contact_no, '') as umobile,
      aa.role_code as rcode,
      aa.sector_id as sid,
      coalesce(s.name, '') as sname,
      aa.unit_id as uid_unit,
      coalesce(u.name, '') as uname,
      coalesce(u.unit_type, '') as utype,
      aa.scope_level as slevel,
      aa.permissions as aperms,
      p.status as astatus,
      aa.status as asg_status,
      'revoked' as onboard_status,
      (select max(sess.created_at) from identity.sessions sess where sess.user_id = p.id) as last_act,
      aa.assigned_at as assigned_time
    from identity.admin_assignments aa
    join identity.profiles p on p.id = aa.user_id
    left join identity.admin_sectors s on s.id = aa.sector_id
    left join identity.admin_units u on u.id = aa.unit_id
    where aa.status = 'revoked'
  )
  select
    ar.uid, ar.aid, ar.dname, ar.uemail, ar.umobile, ar.rcode,
    ar.sid, ar.sname, ar.uid_unit, ar.uname, ar.utype, ar.slevel,
    ar.aperms, ar.astatus, ar.asg_status, ar.onboard_status, ar.last_act, ar.assigned_time
  from admin_rows ar
  where (pattern is null or lower(ar.dname) like pattern or lower(ar.uemail) like pattern or lower(ar.umobile) like pattern)
    and (p_sector_id is null or ar.sid = p_sector_id)
    and (p_unit_id is null or ar.uid_unit = p_unit_id)
    and (p_role_code is null or pg_catalog.btrim(p_role_code) = '' or ar.rcode = p_role_code)
    and (
      p_status is null or pg_catalog.btrim(p_status) = ''
      or ar.asg_status = p_status
      or (p_status = 'suspended' and ar.astatus = 'suspended' and ar.asg_status <> 'revoked')
    )
  order by ar.assigned_time desc nulls last, ar.dname asc;
end
$$;

create function identity.admin_update_assignment(
  p_actor_id uuid,
  p_assignment_id uuid,
  p_role_code text,
  p_sector_id uuid,
  p_unit_id uuid,
  p_scope_level text,
  p_permissions text[]
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  old_row record;
  cleaned_perms text[];
begin
  perform identity.assert_super_admin(p_actor_id);
  select * into old_row from identity.admin_assignments where id = p_assignment_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'administrator assignment not found';
  end if;
  if old_row.status = 'revoked' then
    raise exception using errcode = '22023', message = 'revoked assignments cannot be modified';
  end if;
  if old_row.role_code = 'super_admin' or p_role_code = 'super_admin' then
    raise exception using errcode = '42501', message = 'super admin role cannot be modified through standard assignment edits';
  end if;
  if old_row.user_id = p_actor_id then
    raise exception using errcode = '42501', message = 'administrators cannot modify their own privileges';
  end if;
  if p_role_code not in (
    'department_admin', 'agriculture_officer', 'land_registry_officer',
    'environmental_officer', 'consumer_affairs_officer', 'bank_officer', 'auditor'
  ) or p_scope_level not in ('sector', 'unit') then
    raise exception using errcode = '22023', message = 'invalid role or scope';
  end if;
  if not exists (
    select 1 from identity.admin_sector_roles sr
    join identity.admin_sectors s on s.id = sr.sector_id
    where sr.sector_id = p_sector_id and sr.role_code = p_role_code and s.status = 'active'
  ) then
    raise exception using errcode = '22023', message = 'selected role is not enabled for this active sector';
  end if;
  if p_scope_level = 'unit' and not exists (
    select 1 from identity.admin_units u where u.id = p_unit_id and u.sector_id = p_sector_id and u.status = 'active'
  ) then
    raise exception using errcode = '22023', message = 'unit does not belong to sector or is inactive';
  end if;
  if p_scope_level = 'sector' then
    p_unit_id := null;
  end if;

  cleaned_perms := identity.validate_admin_permissions(p_permissions);

  update identity.admin_assignments
  set role_code = p_role_code,
      sector_id = p_sector_id,
      unit_id = p_unit_id,
      scope_level = p_scope_level,
      permissions = cleaned_perms,
      updated_at = pg_catalog.statement_timestamp()
  where id = p_assignment_id;

  if old_row.role_code <> p_role_code then
    if not exists (
      select 1 from identity.admin_assignments other
      where other.user_id = old_row.user_id and other.role_code = old_row.role_code and other.status = 'active'
    ) then
      delete from identity.user_roles where user_id = old_row.user_id and role_code = old_row.role_code;
    end if;
    insert into identity.user_roles (user_id, role_code, assigned_by)
    values (old_row.user_id, p_role_code, p_actor_id)
    on conflict (user_id, role_code) do nothing;
    if p_role_code in ('agriculture_officer', 'land_registry_officer', 'environmental_officer', 'consumer_affairs_officer') then
      insert into identity.gov_profiles (user_id) values (old_row.user_id) on conflict do nothing;
    end if;
  end if;

  perform identity.write_admin_audit(
    p_actor_id, 'admin.assignment_updated', 'assignment:' || p_assignment_id::text,
    jsonb_build_object('roleCode', old_row.role_code, 'sectorId', old_row.sector_id, 'unitId', old_row.unit_id, 'permissions', old_row.permissions),
    jsonb_build_object('roleCode', p_role_code, 'sectorId', p_sector_id, 'unitId', p_unit_id, 'permissions', cleaned_perms)
  );
end
$$;

create function identity.admin_set_access_status(
  p_actor_id uuid,
  p_target_user_id uuid,
  p_assignment_id uuid,
  p_action text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  asg record;
  old_account_status text;
begin
  perform identity.assert_super_admin(p_actor_id);
  if p_action not in ('suspend', 'restore', 'revoke') then
    raise exception using errcode = '22023', message = 'invalid access status action';
  end if;
  if p_target_user_id = p_actor_id then
    raise exception using errcode = '42501', message = 'you cannot suspend or revoke your own super admin account';
  end if;

  select status into old_account_status from identity.profiles where id = p_target_user_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'administrator account not found';
  end if;
  if exists (
    select 1 from identity.user_roles ur
    where ur.user_id = p_target_user_id and ur.role_code = 'super_admin'
  ) then
    raise exception using errcode = '42501', message = 'cannot modify super admin accounts via standard status change';
  end if;

  if p_assignment_id is not null then
    select * into asg from identity.admin_assignments
    where id = p_assignment_id and user_id = p_target_user_id
    for update;
    if not found then
      raise exception using errcode = 'P0002', message = 'administrator assignment not found';
    end if;
    if asg.role_code = 'super_admin' then
      raise exception using errcode = '42501', message = 'cannot modify super admin role via standard status change';
    end if;
  end if;

  if p_action = 'suspend' then
    if p_assignment_id is not null then
      update identity.admin_assignments
      set status = 'suspended', updated_at = pg_catalog.statement_timestamp()
      where id = p_assignment_id;
    else
      update identity.admin_assignments
      set status = 'suspended', updated_at = pg_catalog.statement_timestamp()
      where user_id = p_target_user_id and status = 'active' and role_code <> 'super_admin';
    end if;

    update identity.profiles set status = 'suspended' where id = p_target_user_id;
    update identity.users set auth_version = auth_version + 1 where id = p_target_user_id;
    update identity.sessions set revoked_at = pg_catalog.statement_timestamp()
    where user_id = p_target_user_id and revoked_at is null;

    perform identity.write_admin_audit(
      p_actor_id, 'admin.suspended', 'user:' || p_target_user_id::text,
      jsonb_build_object('accountStatus', old_account_status),
      jsonb_build_object('accountStatus', 'suspended', 'assignmentId', coalesce(p_assignment_id::text, ''))
    );

  elsif p_action = 'restore' then
    if old_account_status = 'deactivated' then
      raise exception using errcode = '22023', message = 'deactivated accounts cannot be restored through suspension recovery';
    end if;
    if p_assignment_id is not null then
      if asg.status = 'revoked' then
        raise exception using errcode = '22023', message = 'revoked assignments cannot be restored; issue a new invitation';
      end if;
      update identity.admin_assignments
      set status = 'active', updated_at = pg_catalog.statement_timestamp()
      where id = p_assignment_id;
    else
      update identity.admin_assignments
      set status = 'active', updated_at = pg_catalog.statement_timestamp()
      where user_id = p_target_user_id and status = 'suspended';
    end if;

    update identity.profiles set status = 'active' where id = p_target_user_id;

    perform identity.write_admin_audit(
      p_actor_id, 'admin.restored', 'user:' || p_target_user_id::text,
      jsonb_build_object('accountStatus', old_account_status),
      jsonb_build_object('accountStatus', 'active', 'assignmentId', coalesce(p_assignment_id::text, ''))
    );

  elsif p_action = 'revoke' then
    -- Preserve historical assignment row; remove active role and invalidate all sessions.
    if p_assignment_id is not null then
      if asg.status = 'revoked' then
        raise exception using errcode = '22023', message = 'assignment is already revoked';
      end if;
      update identity.admin_assignments
      set status = 'revoked',
          revoked_by = p_actor_id,
          revoked_at = pg_catalog.statement_timestamp(),
          updated_at = pg_catalog.statement_timestamp()
      where id = p_assignment_id;

      if not exists (
        select 1 from identity.admin_assignments other
        where other.user_id = p_target_user_id and other.role_code = asg.role_code and other.status = 'active'
      ) then
        delete from identity.user_roles where user_id = p_target_user_id and role_code = asg.role_code;
      end if;
    else
      update identity.admin_assignments
      set status = 'revoked',
          revoked_by = p_actor_id,
          revoked_at = pg_catalog.statement_timestamp(),
          updated_at = pg_catalog.statement_timestamp()
      where user_id = p_target_user_id and status <> 'revoked' and role_code <> 'super_admin';

      delete from identity.user_roles
      where user_id = p_target_user_id
        and role_code in (
          'department_admin', 'agriculture_officer', 'land_registry_officer',
          'environmental_officer', 'consumer_affairs_officer', 'bank_officer', 'auditor'
        );
    end if;

    update identity.users set auth_version = auth_version + 1 where id = p_target_user_id;
    update identity.sessions set revoked_at = pg_catalog.statement_timestamp()
    where user_id = p_target_user_id and revoked_at is null;

    perform identity.write_admin_audit(
      p_actor_id, 'admin.revoked', 'user:' || p_target_user_id::text,
      jsonb_build_object('assignmentId', coalesce(p_assignment_id::text, '')),
      jsonb_build_object('status', 'revoked', 'sessionsRevoked', true)
    );
  end if;
end
$$;

-- Staff Access Requests (distinct from Super Admin-initiated invitations)
create function identity.submit_staff_access_request(
  p_user_id uuid,
  p_work_email text,
  p_sector_id uuid,
  p_unit_id uuid,
  p_role_code text,
  p_justification text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  new_id uuid;
  prof record;
  clean_email text;
begin
  select id, display_name, email, status into prof from identity.profiles where id = p_user_id;
  if not found or prof.status <> 'active' then
    raise exception using errcode = '42501', message = 'active account is required';
  end if;
  clean_email := lower(pg_catalog.btrim(coalesce(p_work_email, '')));
  if clean_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or p_role_code not in (
      'department_admin', 'agriculture_officer', 'land_registry_officer',
      'environmental_officer', 'consumer_affairs_officer', 'bank_officer', 'auditor'
    ) then
    raise exception using errcode = '22023', message = 'invalid access request parameters';
  end if;
  if prof.email is not null and pg_catalog.btrim(prof.email) <> '' and lower(prof.email) <> clean_email then
    raise exception using errcode = '22023', message = 'work email must match the email registered on your profile';
  end if;
  if exists (select 1 from identity.profiles other where lower(other.email) = clean_email and other.id <> p_user_id) then
    raise exception using errcode = '23505', message = 'work email is already associated with another account';
  end if;
  if not exists (
    select 1 from identity.admin_sector_roles sr
    join identity.admin_sectors s on s.id = sr.sector_id
    where sr.sector_id = p_sector_id and sr.role_code = p_role_code and s.status = 'active'
  ) then
    raise exception using errcode = '22023', message = 'requested role is unavailable for this sector';
  end if;
  if p_unit_id is not null and not exists (
    select 1 from identity.admin_units u where u.id = p_unit_id and u.sector_id = p_sector_id and u.status = 'active'
  ) then
    raise exception using errcode = '22023', message = 'requested unit is unavailable';
  end if;

  insert into identity.admin_access_requests (
    user_id, requester_email, requester_name, requested_sector_id,
    requested_unit_id, requested_role_code, justification, status
  ) values (
    p_user_id, clean_email, prof.display_name, p_sector_id,
    p_unit_id, p_role_code, pg_catalog.btrim(coalesce(p_justification, '')), 'pending'
  )
  returning identity.admin_access_requests.id into new_id;

  perform identity.write_admin_audit(
    p_user_id, 'access_request.submitted', 'access_request:' || new_id::text, null,
    jsonb_build_object('email', clean_email, 'sectorId', p_sector_id::text, 'roleCode', p_role_code)
  );
  return new_id;
end
$$;

create function identity.list_active_sectors_for_request()
returns table (
  id uuid,
  code text,
  name text,
  role_codes text[],
  units jsonb
)
language sql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
  select
    s.id,
    s.code,
    s.name,
    coalesce((select array_agg(sr.role_code order by sr.role_code) from identity.admin_sector_roles sr where sr.sector_id = s.id), '{}'::text[]),
    coalesce((
      select jsonb_agg(jsonb_build_object('id', u.id::text, 'name', u.name, 'unitType', u.unit_type) order by u.unit_type, u.name)
      from identity.admin_units u where u.sector_id = s.id and u.status = 'active'
    ), '[]'::jsonb)
  from identity.admin_sectors s
  where s.status = 'active'
  order by s.name asc;
$$;

create function identity.admin_list_access_requests(p_actor_id uuid, p_status text)
returns table (
  id uuid,
  user_id uuid,
  requester_name text,
  requester_email text,
  requester_mobile text,
  requested_sector_id uuid,
  requested_sector_name text,
  requested_unit_id uuid,
  requested_unit_name text,
  requested_role_code text,
  justification text,
  status text,
  reviewed_by_name text,
  reviewed_at timestamptz,
  assigned_unit_id uuid,
  assigned_unit_name text,
  assigned_permissions text[],
  rejection_reason text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, pg_temp
as $$
begin
  perform identity.assert_super_admin(p_actor_id);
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
    r.created_at
  from identity.admin_access_requests r
  join identity.profiles p on p.id = r.user_id
  join identity.admin_sectors s on s.id = r.requested_sector_id
  left join identity.admin_units ru on ru.id = r.requested_unit_id
  left join identity.admin_units au on au.id = r.assigned_unit_id
  left join identity.profiles rev on rev.id = r.reviewed_by
  where p_status is null or pg_catalog.btrim(p_status) = '' or r.status = p_status
  order by case when r.status = 'pending' then 0 else 1 end, r.created_at desc;
end
$$;

create function identity.admin_review_access_request(
  p_actor_id uuid,
  p_request_id uuid,
  p_decision text,
  p_assigned_unit_id uuid,
  p_scope_level text,
  p_permissions text[],
  p_rejection_reason text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  req record;
  cleaned_perms text[];
  effective_scope text;
begin
  perform identity.assert_super_admin(p_actor_id);
  if p_decision not in ('approve', 'reject') then
    raise exception using errcode = '22023', message = 'decision must be approve or reject';
  end if;

  select * into req from identity.admin_access_requests where id = p_request_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'access request not found';
  end if;
  if req.status <> 'pending' then
    raise exception using errcode = '22023', message = 'access request has already been reviewed';
  end if;
  if req.user_id = p_actor_id then
    raise exception using errcode = '42501', message = 'administrators cannot review their own access requests';
  end if;

  if p_decision = 'reject' then
    update identity.admin_access_requests
    set status = 'rejected',
        reviewed_by = p_actor_id,
        reviewed_at = pg_catalog.statement_timestamp(),
        rejection_reason = pg_catalog.btrim(coalesce(p_rejection_reason, ''))
    where id = p_request_id;

    perform identity.write_admin_audit(
      p_actor_id, 'access_request.rejected', 'access_request:' || p_request_id::text,
      jsonb_build_object('status', 'pending'),
      jsonb_build_object('status', 'rejected', 'reason', pg_catalog.btrim(coalesce(p_rejection_reason, '')))
    );
    return;
  end if;

  effective_scope := coalesce(nullif(pg_catalog.btrim(coalesce(p_scope_level, '')), ''), case when p_assigned_unit_id is not null then 'unit' else 'sector' end);
  if effective_scope not in ('sector', 'unit')
    or (effective_scope = 'unit' and p_assigned_unit_id is null)
    or (effective_scope = 'sector' and p_assigned_unit_id is not null) then
    raise exception using errcode = '22023', message = 'invalid scope or unit assignment';
  end if;
  if not exists (
    select 1 from identity.admin_sector_roles sr
    join identity.admin_sectors s on s.id = sr.sector_id
    where sr.sector_id = req.requested_sector_id and sr.role_code = req.requested_role_code and s.status = 'active'
  ) then
    raise exception using errcode = '22023', message = 'requested sector or role is no longer active';
  end if;
  if p_assigned_unit_id is not null and not exists (
    select 1 from identity.admin_units u where u.id = p_assigned_unit_id and u.sector_id = req.requested_sector_id and u.status = 'active'
  ) then
    raise exception using errcode = '22023', message = 'assigned unit does not belong to requested sector';
  end if;
  cleaned_perms := identity.validate_admin_permissions(p_permissions);

  if exists (select 1 from identity.profiles other where lower(other.email) = req.requester_email and other.id <> req.user_id) then
    raise exception using errcode = '23505', message = 'requester email is already claimed by another account';
  end if;

  update identity.profiles
  set email = coalesce(nullif(email, ''), req.requester_email)
  where id = req.user_id;

  insert into identity.user_roles (user_id, role_code, assigned_by)
  values (req.user_id, req.requested_role_code, p_actor_id)
  on conflict (user_id, role_code) do nothing;

  if req.requested_role_code in ('agriculture_officer', 'land_registry_officer', 'environmental_officer', 'consumer_affairs_officer') then
    insert into identity.gov_profiles (user_id) values (req.user_id) on conflict do nothing;
  end if;

  insert into identity.admin_assignments (
    user_id, role_code, sector_id, unit_id, scope_level, permissions, status, assigned_by
  ) values (
    req.user_id, req.requested_role_code, req.requested_sector_id, p_assigned_unit_id,
    effective_scope, cleaned_perms, 'active', p_actor_id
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
      assigned_unit_id = p_assigned_unit_id,
      assigned_permissions = cleaned_perms
  where id = p_request_id;

  insert into identity.notifications (user_id, notif_type, subject_ref, message, sent_datetime, channel, read_status)
  values (
    req.user_id, 'admin_access_request_approved', 'access_request:' || p_request_id::text,
    'Your administrative access request for role ' || req.requested_role_code || ' has been approved.',
    pg_catalog.statement_timestamp(), 'in_app', false
  );

  perform identity.write_admin_audit(
    p_actor_id, 'access_request.approved', 'access_request:' || p_request_id::text,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object('status', 'approved', 'userId', req.user_id::text, 'roleCode', req.requested_role_code, 'unitId', coalesce(p_assigned_unit_id::text, ''), 'permissions', cleaned_perms)
  );
end
$$;

-- Immutable Audit Logs Reader
create function identity.admin_list_audit_logs(
  p_actor_id uuid,
  p_action_type text,
  p_limit integer
)
returns table (
  id uuid,
  actor_id uuid,
  actor_name text,
  actor_email text,
  action_type text,
  entity_reference text,
  action_time timestamptz,
  old_value jsonb,
  new_value jsonb
)
language plpgsql
stable
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  effective_limit integer;
begin
  perform identity.assert_super_admin(p_actor_id);
  effective_limit := least(greatest(coalesce(p_limit, 100), 1), 500);
  return query
  select
    al.id,
    al.actor_id,
    coalesce(p.display_name, 'System'),
    coalesce(p.email, ''),
    al.action_type,
    coalesce(al.entity_reference, ''),
    al.action_time,
    al.old_value,
    al.new_value
  from governance.audit_logs al
  left join identity.profiles p on p.id = al.actor_id
  where p_action_type is null or pg_catalog.btrim(p_action_type) = '' or al.action_type = p_action_type
  order by al.action_time desc
  limit effective_limit;
end
$$;

-- Controlled Super Admin Provisioning Helper (DBA-only; NOT granted to agritech_runtime).
create function identity.provision_super_admin(
  p_display_name text,
  p_email text,
  p_phone text,
  p_password_hash text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, identity, governance, pg_temp
as $$
declare
  new_user_id uuid;
  clean_email text;
  clean_name text;
  normalized_phone text;
begin
  if session_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception using errcode = '42501', message = 'super admin provisioning requires database administrator authority';
  end if;
  clean_email := lower(pg_catalog.btrim(coalesce(p_email, '')));
  clean_name := pg_catalog.btrim(coalesce(p_display_name, ''));
  if clean_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or pg_catalog.char_length(clean_name) not between 2 and 100 then
    raise exception using errcode = '22023', message = 'invalid super admin name or email';
  end if;
  if exists (select 1 from identity.profiles p where lower(p.email) = clean_email) then
    raise exception using errcode = '23505', message = 'email already belongs to an existing account';
  end if;
  if p_password_hash is null or p_password_hash !~
    '^\$argon2id\$v=19\$m=(194(5[6-9]|[6-9][0-9])|19[5-9][0-9]{2}|[2-9][0-9]{4}),t=(10|[2-9]),p=[1-8]\$[A-Za-z0-9+/]{22,}={0,2}\$[A-Za-z0-9+/]{43,}={0,2}$' then
    raise exception using errcode = '22023', message = 'password must use the approved Argon2id format';
  end if;
  if p_phone is not null and pg_catalog.btrim(p_phone) <> '' then
    normalized_phone := identity.normalize_mobile(p_phone);
    if normalized_phone is null then
      raise exception using errcode = '22023', message = 'invalid Sri Lankan mobile number';
    end if;
    if not identity.registration_mobile_available(normalized_phone) then
      raise exception using errcode = '23505', message = 'phone number already belongs to an existing account';
    end if;
  end if;

  insert into identity.users default values returning id into new_user_id;
  insert into identity.password_credentials (user_id, password_hash)
  values (new_user_id, p_password_hash);
  insert into identity.profiles (id, display_name, email, contact_no, account_type, status)
  values (new_user_id, clean_name, clean_email, normalized_phone, 'person', 'active');
  insert into identity.persons (user_id) values (new_user_id);
  insert into identity.user_roles (user_id, role_code) values (new_user_id, 'super_admin');
  insert into identity.admin_assignments (user_id, role_code, scope_level, permissions, status, assigned_by)
  values (new_user_id, 'super_admin', 'platform', '{}'::text[], 'active', new_user_id);

  perform identity.write_admin_audit(
    new_user_id, 'super_admin.provisioned', 'user:' || new_user_id::text, null,
    jsonb_build_object('email', clean_email, 'displayName', clean_name)
  );
  return new_user_id;
end
$$;

-- 5. Least-privilege function grants: revoke PUBLIC and grant only required functions to agritech_runtime.
revoke all on function identity.assert_super_admin(uuid) from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
revoke all on function identity.write_admin_audit(uuid,text,text,jsonb,jsonb) from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
revoke all on function identity.validate_admin_permissions(text[]) from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
revoke all on function identity.provision_super_admin(text,text,text,text) from public, anon, authenticated, service_role, agritech_runtime, agritech_api;

revoke all on function identity.lookup_super_admin_credential(text) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.record_admin_security_event(uuid,text,text,jsonb) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.get_user_admin_context(uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_overview_stats(uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_list_sectors(uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_create_sector(uuid,text,text,text,text[]) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_update_sector(uuid,uuid,text,text,text,text[]) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_list_units(uuid,uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_create_unit(uuid,uuid,text,text,text,text) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_update_unit(uuid,uuid,text,text,text,text) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_list_roles_and_permissions(uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_set_role_permissions(uuid,text,text[]) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_create_invitation(uuid,text,bytea,text,uuid,uuid,text,text[],timestamptz) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_list_invitations(uuid,text) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_resend_invitation(uuid,uuid,bytea,timestamptz) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_revoke_invitation(uuid,uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.lookup_admin_invitation(bytea) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.accept_admin_invitation_new_user(bytea,text,bytea,text,text,bytea) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.accept_admin_invitation_existing_user(bytea,text,uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_list_administrators(uuid,text,uuid,uuid,text,text) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_update_assignment(uuid,uuid,text,uuid,uuid,text,text[]) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_set_access_status(uuid,uuid,uuid,text) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.submit_staff_access_request(uuid,text,uuid,uuid,text,text) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.list_active_sectors_for_request() from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_list_access_requests(uuid,text) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_review_access_request(uuid,uuid,text,uuid,text,text[],text) from public, anon, authenticated, service_role, agritech_api;
revoke all on function identity.admin_list_audit_logs(uuid,text,integer) from public, anon, authenticated, service_role, agritech_api;

grant execute on function identity.lookup_super_admin_credential(text) to agritech_runtime;
grant execute on function identity.record_admin_security_event(uuid,text,text,jsonb) to agritech_runtime;
grant execute on function identity.get_user_admin_context(uuid) to agritech_runtime;
grant execute on function identity.admin_overview_stats(uuid) to agritech_runtime;
grant execute on function identity.admin_list_sectors(uuid) to agritech_runtime;
grant execute on function identity.admin_create_sector(uuid,text,text,text,text[]) to agritech_runtime;
grant execute on function identity.admin_update_sector(uuid,uuid,text,text,text,text[]) to agritech_runtime;
grant execute on function identity.admin_list_units(uuid,uuid) to agritech_runtime;
grant execute on function identity.admin_create_unit(uuid,uuid,text,text,text,text) to agritech_runtime;
grant execute on function identity.admin_update_unit(uuid,uuid,text,text,text,text) to agritech_runtime;
grant execute on function identity.admin_list_roles_and_permissions(uuid) to agritech_runtime;
grant execute on function identity.admin_set_role_permissions(uuid,text,text[]) to agritech_runtime;
grant execute on function identity.admin_create_invitation(uuid,text,bytea,text,uuid,uuid,text,text[],timestamptz) to agritech_runtime;
grant execute on function identity.admin_list_invitations(uuid,text) to agritech_runtime;
grant execute on function identity.admin_resend_invitation(uuid,uuid,bytea,timestamptz) to agritech_runtime;
grant execute on function identity.admin_revoke_invitation(uuid,uuid) to agritech_runtime;
grant execute on function identity.lookup_admin_invitation(bytea) to agritech_runtime;
grant execute on function identity.accept_admin_invitation_new_user(bytea,text,bytea,text,text,bytea) to agritech_runtime;
grant execute on function identity.accept_admin_invitation_existing_user(bytea,text,uuid) to agritech_runtime;
grant execute on function identity.admin_list_administrators(uuid,text,uuid,uuid,text,text) to agritech_runtime;
grant execute on function identity.admin_update_assignment(uuid,uuid,text,uuid,uuid,text,text[]) to agritech_runtime;
grant execute on function identity.admin_set_access_status(uuid,uuid,uuid,text) to agritech_runtime;
grant execute on function identity.submit_staff_access_request(uuid,text,uuid,uuid,text,text) to agritech_runtime;
grant execute on function identity.list_active_sectors_for_request() to agritech_runtime;
grant execute on function identity.admin_list_access_requests(uuid,text) to agritech_runtime;
grant execute on function identity.admin_review_access_request(uuid,uuid,text,uuid,text,text[],text) to agritech_runtime;
grant execute on function identity.admin_list_audit_logs(uuid,text,integer) to agritech_runtime;

commit;
