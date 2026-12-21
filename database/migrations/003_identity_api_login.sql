-- REVIEW ONLY: run manually after 002_identity_runtime.sql is approved and applied.
-- This creates a passwordless login role. Set its password separately through
-- an interactive psql prompt; never add a password to this file.
begin;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'agritech_api') then
    raise exception 'agritech_api already exists; review its attributes and memberships manually';
  end if;
  if not exists (
    select 1
    from pg_roles
    where rolname = 'agritech_runtime'
      and not rolcanlogin
      and not rolsuper
      and not rolcreatedb
      and not rolcreaterole
      and not rolreplication
      and not rolbypassrls
      and not rolinherit
  ) then
    raise exception 'agritech_runtime is missing or does not have the required restricted attributes';
  end if;
  if exists (
    select 1
    from pg_auth_members
    where member = (select oid from pg_roles where rolname = 'agritech_runtime')
  ) then
    raise exception 'agritech_runtime has unexpected role memberships';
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
  create role agritech_api login inherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
end
$$;

grant agritech_runtime to agritech_api;

commit;

-- Review the role attributes and confirm agritech_runtime is the only membership.
select rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication,
       rolbypassrls, rolinherit
from pg_roles
where rolname in ('agritech_api', 'agritech_runtime')
order by rolname;

select member_role.rolname as member, granted_role.rolname as granted_role, membership.admin_option
from pg_auth_members membership
join pg_roles member_role on member_role.oid = membership.member
join pg_roles granted_role on granted_role.oid = membership.roleid
where member_role.rolname = 'agritech_api';
