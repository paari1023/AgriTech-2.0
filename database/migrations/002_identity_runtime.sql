-- REVIEW ONLY: do not apply until the database owner approves the runtime role.
-- The API connection's login role must be a non-superuser member of agritech_runtime.
-- The backend sets request.jwt.claim.sub inside each identity transaction; the
-- application still performs authorization and ownership checks independently.
begin;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'agritech_runtime') then
    raise exception 'agritech_runtime already exists; review its attributes, memberships, ownership, and grants manually';
  end if;
  create role agritech_runtime nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls noinherit;
end
$$;

do $$
begin
  if exists (
    select 1
    from pg_auth_members
    where member = (select oid from pg_roles where rolname = 'agritech_runtime')
  ) then
    raise exception 'agritech_runtime unexpectedly inherits role memberships';
  end if;
  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
      and c.relkind in ('r', 'p')
      and c.relowner = (select oid from pg_roles where rolname = 'agritech_runtime')
  ) or exists (
    select 1
    from pg_namespace n
    where n.nspname in ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
      and n.nspowner = (select oid from pg_roles where rolname = 'agritech_runtime')
  ) then
    raise exception 'agritech_runtime must not own application schemas or tables';
  end if;
end
$$;

grant usage on schema identity to agritech_runtime;
revoke all on all tables in schema identity from agritech_runtime;
revoke all on all tables in schema crop_land, market, logistics, inventory, governance, payment from agritech_runtime;

grant select (id, display_name, contact_no, account_type, status) on identity.profiles to agritech_runtime;
grant insert (id, display_name, contact_no, account_type, status) on identity.profiles to agritech_runtime;
grant select (code) on identity.roles to agritech_runtime;
grant select (user_id, role_code) on identity.user_roles to agritech_runtime;
grant insert (user_id, role_code) on identity.user_roles to agritech_runtime;
grant select (role_code, permission_code) on identity.role_permissions to agritech_runtime;
grant select (user_id) on identity.persons, identity.farmer_profiles,
  identity.buyer_profiles, identity.driver_profiles to agritech_runtime;
grant insert (user_id) on identity.persons, identity.farmer_profiles,
  identity.buyer_profiles, identity.driver_profiles to agritech_runtime;

do $$
begin
  if exists (
    select 1
    from (values ('identity'), ('crop_land'), ('market'), ('logistics'), ('inventory'), ('governance'), ('payment')) as app_schema(name)
    where has_schema_privilege('public', app_schema.name, 'usage')
       or has_schema_privilege('public', app_schema.name, 'create')
  ) then
    raise exception 'PUBLIC has privileges on an application schema; review schema ACLs before continuing';
  end if;
  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
      and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and (
        has_table_privilege('public', c.oid, 'select')
        or has_table_privilege('public', c.oid, 'insert')
        or has_table_privilege('public', c.oid, 'update')
        or has_table_privilege('public', c.oid, 'delete')
        or has_table_privilege('public', c.oid, 'truncate')
        or has_table_privilege('public', c.oid, 'references')
        or has_table_privilege('public', c.oid, 'trigger')
        or has_any_column_privilege('public', c.oid, 'select')
        or has_any_column_privilege('public', c.oid, 'insert')
        or has_any_column_privilege('public', c.oid, 'update')
        or has_any_column_privilege('public', c.oid, 'references')
      )
  ) then
    raise exception 'PUBLIC has privileges on an application table; review table ACLs before continuing';
  end if;
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
      and has_function_privilege('public', p.oid, 'execute')
  ) then
    raise exception 'PUBLIC can execute an application-schema function; review function ACLs before continuing';
  end if;
  if exists (
    select 1
    from pg_default_acl d
    cross join lateral aclexplode(d.defaclacl) acl
    where acl.grantee = 0
      and (
        d.defaclnamespace = 0
        or d.defaclnamespace in (
          select oid from pg_namespace
          where nspname in ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
        )
      )
  ) then
    raise exception 'PUBLIC has default privileges for application objects; review default ACLs before continuing';
  end if;
end
$$;

create policy agritech_runtime_read_roles on identity.roles
  for select to agritech_runtime using (true);
create policy agritech_runtime_read_role_permissions on identity.role_permissions
  for select to agritech_runtime using (true);

create policy agritech_runtime_own_profile on identity.profiles
  for select to agritech_runtime
  using (id::text = current_setting('request.jwt.claim.sub', true));
create policy agritech_runtime_insert_own_profile on identity.profiles
  for insert to agritech_runtime
  with check (
    id::text = current_setting('request.jwt.claim.sub', true)
    and account_type = 'person'
    and status = 'active'
  );

create policy agritech_runtime_read_own_person on identity.persons
  for select to agritech_runtime
  using (user_id::text = current_setting('request.jwt.claim.sub', true));
create policy agritech_runtime_insert_own_person on identity.persons
  for insert to agritech_runtime
  with check (
    user_id::text = current_setting('request.jwt.claim.sub', true)
    and exists (
      select 1 from identity.profiles p
      where p.id = identity.persons.user_id
        and p.account_type = 'person'
        and p.status = 'active'
    )
  );

create policy agritech_runtime_own_user_roles on identity.user_roles
  for select to agritech_runtime
  using (user_id::text = current_setting('request.jwt.claim.sub', true));
create policy agritech_runtime_insert_own_user_roles on identity.user_roles
  for insert to agritech_runtime
  with check (
    user_id::text = current_setting('request.jwt.claim.sub', true)
    and role_code in ('farmer', 'landowner', 'buyer', 'vehicle_owner', 'driver', 'warehouse_operator')
    and assigned_by is null
    and exists (
      select 1 from identity.profiles p
      where p.id = identity.user_roles.user_id
        and p.account_type = 'person'
        and p.status = 'active'
    )
  );

create policy agritech_runtime_read_own_farmer_profile on identity.farmer_profiles
  for select to agritech_runtime
  using (user_id::text = current_setting('request.jwt.claim.sub', true));
create policy agritech_runtime_insert_farmer_profile on identity.farmer_profiles
  for insert to agritech_runtime
  with check (
    user_id::text = current_setting('request.jwt.claim.sub', true)
    and exists (
      select 1 from identity.profiles p
      where p.id = identity.farmer_profiles.user_id
        and p.account_type = 'person'
        and p.status = 'active'
    )
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id = identity.farmer_profiles.user_id
        and ur.role_code = 'farmer'
    )
  );

create policy agritech_runtime_read_own_buyer_profile on identity.buyer_profiles
  for select to agritech_runtime
  using (user_id::text = current_setting('request.jwt.claim.sub', true));
create policy agritech_runtime_insert_buyer_profile on identity.buyer_profiles
  for insert to agritech_runtime
  with check (
    user_id::text = current_setting('request.jwt.claim.sub', true)
    and exists (
      select 1 from identity.profiles p
      where p.id = identity.buyer_profiles.user_id
        and p.account_type = 'person'
        and p.status = 'active'
    )
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id = identity.buyer_profiles.user_id
        and ur.role_code = 'buyer'
    )
  );

create policy agritech_runtime_read_own_driver_profile on identity.driver_profiles
  for select to agritech_runtime
  using (user_id::text = current_setting('request.jwt.claim.sub', true));
create policy agritech_runtime_insert_driver_profile on identity.driver_profiles
  for insert to agritech_runtime
  with check (
    user_id::text = current_setting('request.jwt.claim.sub', true)
    and exists (
      select 1 from identity.profiles p
      where p.id = identity.driver_profiles.user_id
        and p.account_type = 'person'
        and p.status = 'active'
    )
    and exists (
      select 1 from identity.user_roles ur
      where ur.user_id = identity.driver_profiles.user_id
        and ur.role_code = 'driver'
    )
  );

commit;
