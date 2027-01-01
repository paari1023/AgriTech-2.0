-- Shared self-service profile fields and least-privilege RLS updates.
-- Allows any active user to read/update their own common profile address fields
-- and active person accounts to read/update their own NIC number.
-- Never grants update access to identity.user_roles, status, account_type, or verification_status.
begin;

grant select (street, reg_date) on identity.profiles to agritech_runtime;
grant update (street, city, district) on identity.profiles to agritech_runtime;

grant select (nic_no, dob) on identity.persons to agritech_runtime;
grant insert (nic_no, dob) on identity.persons to agritech_runtime;
grant update (nic_no, dob) on identity.persons to agritech_runtime;

drop policy if exists agritech_runtime_update_own_profile on identity.profiles;
create policy agritech_runtime_update_own_profile on identity.profiles
  for update to agritech_runtime
  using (
    id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and status = 'active'
  )
  with check (
    id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and status = 'active'
  );

drop policy if exists agritech_runtime_update_own_person on identity.persons;
create policy agritech_runtime_update_own_person on identity.persons
  for update to agritech_runtime
  using (
    user_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and exists (
      select 1 from identity.profiles p
      where p.id = identity.persons.user_id
        and p.account_type = 'person'
        and p.status = 'active'
    )
  )
  with check (
    user_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and exists (
      select 1 from identity.profiles p
      where p.id = identity.persons.user_id
        and p.account_type = 'person'
        and p.status = 'active'
    )
  );

commit;
