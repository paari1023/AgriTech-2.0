-- READ ONLY. Run before reviewing/applying 004_firebase_go_auth.sql.
begin;
set transaction read only;

select version() as server_version,
       current_database() as database_name,
       current_user as executing_role;

select to_regclass('auth.users') is not null as auth_users_exists,
       to_regclass('identity.profiles') is not null as identity_profiles_exists,
       to_regclass('identity.users') is null as internal_users_name_available,
       to_regclass('identity.firebase_identities') is null as firebase_mapping_name_available,
       to_regclass('identity.password_credentials') is null as password_credentials_name_available,
       to_regclass('identity.sessions') is null as sessions_name_available,
       to_regclass('identity.firebase_verification_challenges') is null as challenges_name_available;

select requested.signature,
       to_regprocedure(requested.signature) is null as function_signature_available
from (values
  ('identity.create_firebase_challenge(text,text,text,bytea)'),
  ('identity.register_firebase_identity(bytea,text,text,text[],bytea)'),
  ('identity.lookup_password_credential(text)'),
  ('identity.recover_password_with_firebase(bytea,text)'),
  ('identity.create_session(uuid,bigint,bytea)'),
  ('identity.lookup_session(bytea)'),
  ('identity.rotate_session(bytea,bytea)'),
  ('identity.revoke_session(bytea)'),
  ('identity.normalize_mobile(text)')
) as requested(signature)
order by requested.signature;

select requested.rolname,
       r.oid is not null as role_exists,
       r.rolcanlogin,
       r.rolsuper,
       r.rolcreatedb,
       r.rolcreaterole,
       r.rolreplication,
       r.rolbypassrls,
       r.rolinherit
from (values ('agritech_runtime'), ('agritech_api'), ('anon'), ('authenticated'), ('service_role')) as requested(rolname)
left join pg_roles r on r.rolname = requested.rolname
order by requested.rolname;

select member.rolname as member_role,
       granted.rolname as granted_role,
       m.admin_option
from pg_auth_members m
join pg_roles member on member.oid = m.member
join pg_roles granted on granted.oid = m.roleid
where member.rolname in ('agritech_runtime', 'agritech_api')
   or granted.rolname in ('agritech_runtime', 'agritech_api')
order by member_role, granted_role;

select c.conname,
       pg_get_constraintdef(c.oid) as definition,
       c.convalidated
from pg_constraint c
where c.conrelid = 'identity.profiles'::regclass
  and c.contype = 'f'
  and c.confrelid = 'auth.users'::regclass
order by c.conname;

select count(*) as existing_profile_count,
       count(*) filter (where auth_user.id is null) as profiles_without_auth_user,
       count(*) filter (where p.contact_no is null or btrim(p.contact_no) = '') as profiles_without_contact_number
from identity.profiles p
left join auth.users auth_user on auth_user.id = p.id;

select count(*) as auth_users_without_profile_count
from auth.users auth_user
left join identity.profiles p on p.id = auth_user.id
where p.id is null;

with legacy_phone_rows as (
  select auth_user.id as user_id, auth_user.phone as raw_phone
  from auth.users auth_user
  where auth_user.phone is not null
  union all
  select p.id as user_id, p.contact_no as raw_phone
  from identity.profiles p
  where p.contact_no is not null
),
normalized as (
  select user_id,
         case
           when compact.value ~ '^07[0-9]{8}$' then '+94' || substr(compact.value, 2)
           when compact.value ~ '^947[0-9]{8}$' then '+' || compact.value
           when compact.value ~ '^\+947[0-9]{8}$' then compact.value
           else null
         end as phone_number
  from (
    select user_id, regexp_replace(btrim(raw_phone), '[[:space:]()-]', '', 'g') as value
    from legacy_phone_rows
  ) compact
)
select count(*) filter (where phone_number is null) as invalid_legacy_phone_rows,
       count(*) filter (where phone_number is not null) as normalizable_legacy_phone_rows,
       (select count(*) from (
          select phone_number
          from normalized
          where phone_number is not null
          group by phone_number
          having count(distinct user_id) > 1
        ) collisions) as phones_claimed_by_multiple_legacy_users
from normalized;

select count(*) as profiles_referencing_auth_users
from identity.profiles p
join auth.users auth_user on auth_user.id = p.id;

commit;
