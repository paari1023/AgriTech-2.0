-- READ ONLY. Run before either identity runtime migration.
-- Do not run migration 001 again; it is already applied to the shared project.

SELECT version() AS server_version,
       current_setting('server_version_num') AS server_version_num,
       current_database() AS database_name,
       current_user AS executing_role;

SELECT r.rolname,
       r.rolsuper,
       r.rolcreaterole,
       (r.rolsuper OR r.rolcreaterole) AS can_create_roles,
       r.rolcreatedb,
       r.rolreplication
FROM pg_roles r
WHERE r.rolname = current_user;

SELECT privilege_type,
       has_database_privilege('public', current_database(), privilege_type) AS public_effective,
       has_database_privilege(current_user, current_database(), privilege_type) AS current_role_effective
FROM (VALUES ('CONNECT'), ('CREATE'), ('TEMPORARY')) AS p(privilege_type)
ORDER BY privilege_type;

SELECT s.name AS expected_schema,
       n.oid IS NOT NULL AS exists,
       pg_get_userbyid(n.nspowner) AS owner,
       CASE WHEN n.oid IS NULL THEN NULL
            ELSE has_schema_privilege(current_user, n.oid, 'usage') END AS current_role_has_usage,
       CASE WHEN n.oid IS NULL THEN NULL
            ELSE has_schema_privilege(current_user, n.oid, 'create') END AS current_role_has_create
FROM (VALUES ('identity'), ('crop_land'), ('market'), ('logistics'),
             ('inventory'), ('governance'), ('payment')) AS s(name)
LEFT JOIN pg_namespace n ON n.nspname = s.name
ORDER BY s.name;

SELECT to_regclass('auth.users') IS NOT NULL AS auth_users_exists;

WITH expected(schema_name, table_name) AS (
  VALUES
    ('identity', 'profiles'),
    ('identity', 'persons'),
    ('identity', 'organizations'),
    ('identity', 'roles'),
    ('identity', 'permissions'),
    ('identity', 'user_roles'),
    ('identity', 'role_permissions'),
    ('identity', 'verification_documents'),
    ('identity', 'farmer_profiles'),
    ('identity', 'driver_profiles'),
    ('identity', 'buyer_profiles'),
    ('identity', 'gov_profiles'),
    ('identity', 'exporter_profiles'),
    ('identity', 'input_manufacturers'),
    ('identity', 'notification_preferences'),
    ('identity', 'notifications')
)
SELECT e.schema_name,
       e.table_name,
       c.oid IS NOT NULL AS exists,
       CASE WHEN c.oid IS NULL THEN NULL ELSE c.relrowsecurity END AS rls_enabled,
       CASE WHEN c.oid IS NULL THEN NULL ELSE c.relforcerowsecurity END AS force_rls,
       CASE WHEN c.oid IS NULL THEN NULL ELSE pg_get_userbyid(c.relowner) END AS owner
FROM expected e
LEFT JOIN pg_namespace n ON n.nspname = e.schema_name
LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = e.table_name
ORDER BY e.table_name;

SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname IN ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
ORDER BY schemaname, tablename, policyname;

SELECT requested.rolname AS requested_role,
       r.oid IS NOT NULL AS exists,
       r.rolcanlogin,
       r.rolsuper,
       r.rolcreatedb,
       r.rolcreaterole,
       r.rolreplication,
       r.rolbypassrls,
       r.rolinherit
FROM (VALUES ('agritech_runtime'), ('agritech_api')) AS requested(rolname)
LEFT JOIN pg_roles r ON r.rolname = requested.rolname
ORDER BY requested.rolname;

SELECT member.rolname AS member_role,
       granted.rolname AS granted_role,
       m.admin_option
FROM pg_auth_members m
JOIN pg_roles member ON member.oid = m.member
JOIN pg_roles granted ON granted.oid = m.roleid
WHERE member.rolname IN ('agritech_runtime', 'agritech_api')
   OR granted.rolname IN ('agritech_runtime', 'agritech_api')
ORDER BY member_role, granted_role;

SELECT n.nspname AS schema_name,
       c.relname AS relation_name,
       c.relkind,
       pg_get_userbyid(c.relowner) AS owner
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
  AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
  AND pg_get_userbyid(c.relowner) IN ('agritech_runtime', 'agritech_api')
ORDER BY schema_name, relation_name;

SELECT s.name AS schema_name,
       has_schema_privilege('public', s.name, 'usage') AS public_has_usage,
       has_schema_privilege('public', s.name, 'create') AS public_has_create
FROM (VALUES ('identity'), ('crop_land'), ('market'), ('logistics'),
             ('inventory'), ('governance'), ('payment')) AS s(name)
ORDER BY s.name;

SELECT n.nspname AS schema_name,
       c.relname AS relation_name,
       p.privilege_type
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
                   ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) AS p(privilege_type)
WHERE n.nspname IN ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
  AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
  AND has_table_privilege('public', c.oid, p.privilege_type)
ORDER BY schema_name, relation_name, privilege_type;

SELECT n.nspname AS schema_name,
       p.proname AS function_name,
       pg_get_function_identity_arguments(p.oid) AS arguments,
       p.prosecdef AS security_definer,
       has_function_privilege('public', p.oid, 'execute') AS public_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
ORDER BY schema_name, function_name, arguments;

SELECT n.nspname AS schema_name,
       c.relname AS relation_name,
       a.attname AS column_name,
       p.privilege_type
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) AS p(privilege_type)
WHERE n.nspname IN ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
  AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
  AND has_column_privilege('public', c.oid, a.attnum, p.privilege_type)
ORDER BY schema_name, relation_name, column_name, privilege_type;

SELECT COALESCE(n.nspname, '<global>') AS default_acl_schema,
       owner.rolname AS object_creator,
       d.defaclobjtype AS object_type,
       CASE WHEN acl.grantee = 0 THEN 'PUBLIC' ELSE grantee.rolname END AS grantee,
       acl.privilege_type,
       acl.is_grantable
FROM pg_default_acl d
CROSS JOIN LATERAL aclexplode(d.defaclacl) acl
LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
LEFT JOIN pg_roles owner ON owner.oid = d.defaclrole
LEFT JOIN pg_roles grantee ON grantee.oid = acl.grantee
WHERE d.defaclnamespace = 0
   OR n.nspname IN ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
ORDER BY default_acl_schema, object_creator, object_type, grantee, acl.privilege_type;

WITH candidates AS (
  SELECT oid, rolname
  FROM pg_roles
  WHERE rolname IN ('anon', 'authenticated', 'service_role', 'agritech_runtime', 'agritech_api')
),
objects AS (
  SELECT n.nspname, c.relname, c.oid
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
    AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
),
privileges AS (
  SELECT privilege_type
  FROM (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
               ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) AS p(privilege_type)
)
SELECT candidates.rolname,
       objects.nspname,
       objects.relname,
       privileges.privilege_type
FROM candidates
CROSS JOIN objects
CROSS JOIN privileges
WHERE has_table_privilege(candidates.oid, objects.oid, privileges.privilege_type)
ORDER BY candidates.rolname, objects.nspname, objects.relname, privileges.privilege_type;

WITH candidates AS (
  SELECT oid, rolname
  FROM pg_roles
  WHERE rolname IN ('anon', 'authenticated', 'service_role', 'agritech_runtime', 'agritech_api')
),
objects AS (
  SELECT n.nspname, c.relname, c.oid, a.attname, a.attnum
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
  WHERE n.nspname IN ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
    AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
),
privileges AS (
  SELECT privilege_type
  FROM (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) AS p(privilege_type)
)
SELECT candidates.rolname,
       objects.nspname,
       objects.relname,
       objects.attname,
       privileges.privilege_type
FROM candidates
CROSS JOIN objects
CROSS JOIN privileges
WHERE has_column_privilege(candidates.oid, objects.oid, objects.attnum, privileges.privilege_type)
ORDER BY candidates.rolname, objects.nspname, objects.relname, objects.attname, privileges.privilege_type;
