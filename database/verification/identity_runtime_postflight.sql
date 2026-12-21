-- READ ONLY. Run after 002_identity_runtime.sql and 003_identity_api_login.sql
-- have both completed and the agritech_api role password is configured.

SELECT r.rolname,
       r.rolcanlogin,
       r.rolsuper,
       r.rolcreatedb,
       r.rolcreaterole,
       r.rolreplication,
       r.rolbypassrls,
       r.rolinherit
FROM pg_roles r
WHERE r.rolname IN ('agritech_runtime', 'agritech_api')
ORDER BY r.rolname;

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
       pg_get_userbyid(c.relowner) AS owner
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
  AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
  AND c.relowner IN (
    SELECT oid FROM pg_roles WHERE rolname IN ('agritech_runtime', 'agritech_api')
  )
ORDER BY schema_name, relation_name;

SELECT s.name AS schema_name,
       has_schema_privilege('agritech_api', s.name, 'usage') AS api_has_usage,
       has_schema_privilege('agritech_api', s.name, 'create') AS api_has_create,
       has_schema_privilege('public', s.name, 'usage') AS public_has_usage,
       has_schema_privilege('public', s.name, 'create') AS public_has_create
FROM (VALUES ('identity'), ('crop_land'), ('market'), ('logistics'),
             ('inventory'), ('governance'), ('payment')) AS s(name)
ORDER BY s.name;

SELECT privilege_type,
       has_database_privilege('public', current_database(), privilege_type) AS public_effective,
       has_database_privilege('agritech_api', current_database(), privilege_type) AS api_effective
FROM (VALUES ('CONNECT'), ('CREATE'), ('TEMPORARY')) AS p(privilege_type)
ORDER BY privilege_type;

SELECT n.nspname AS schema_name,
       c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS force_rls
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'identity'
  AND c.relkind IN ('r', 'p')
ORDER BY c.relname;

SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'identity'
ORDER BY tablename, policyname;

SELECT n.nspname AS schema_name,
       p.proname AS function_name,
       pg_get_function_identity_arguments(p.oid) AS arguments,
       p.prosecdef AS security_definer,
       has_function_privilege('public', p.oid, 'execute') AS public_can_execute,
       has_function_privilege('agritech_api', p.oid, 'execute') AS api_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('identity', 'crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment')
ORDER BY schema_name, function_name, arguments;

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

WITH expected(schema_name, table_name, column_name, privilege_type) AS (
  VALUES
    ('identity', 'profiles', 'id', 'SELECT'),
    ('identity', 'profiles', 'display_name', 'SELECT'),
    ('identity', 'profiles', 'contact_no', 'SELECT'),
    ('identity', 'profiles', 'account_type', 'SELECT'),
    ('identity', 'profiles', 'status', 'SELECT'),
    ('identity', 'profiles', 'id', 'INSERT'),
    ('identity', 'profiles', 'display_name', 'INSERT'),
    ('identity', 'profiles', 'contact_no', 'INSERT'),
    ('identity', 'profiles', 'account_type', 'INSERT'),
    ('identity', 'profiles', 'status', 'INSERT'),
    ('identity', 'roles', 'code', 'SELECT'),
    ('identity', 'user_roles', 'user_id', 'SELECT'),
    ('identity', 'user_roles', 'role_code', 'SELECT'),
    ('identity', 'user_roles', 'user_id', 'INSERT'),
    ('identity', 'user_roles', 'role_code', 'INSERT'),
    ('identity', 'role_permissions', 'role_code', 'SELECT'),
    ('identity', 'role_permissions', 'permission_code', 'SELECT'),
    ('identity', 'persons', 'user_id', 'SELECT'),
    ('identity', 'persons', 'user_id', 'INSERT'),
    ('identity', 'farmer_profiles', 'user_id', 'SELECT'),
    ('identity', 'farmer_profiles', 'user_id', 'INSERT'),
    ('identity', 'buyer_profiles', 'user_id', 'SELECT'),
    ('identity', 'buyer_profiles', 'user_id', 'INSERT'),
    ('identity', 'driver_profiles', 'user_id', 'SELECT'),
    ('identity', 'driver_profiles', 'user_id', 'INSERT')
)
SELECT e.schema_name,
       e.table_name,
       e.column_name,
       e.privilege_type,
       has_column_privilege('agritech_api', e.schema_name || '.' || e.table_name,
                            e.column_name, e.privilege_type) AS effective
FROM expected e
ORDER BY e.table_name, e.column_name, e.privilege_type;

WITH app_objects AS (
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
SELECT app_objects.nspname,
       app_objects.relname,
       privileges.privilege_type
FROM app_objects
CROSS JOIN privileges
WHERE has_table_privilege('agritech_api', app_objects.oid, privileges.privilege_type)
ORDER BY app_objects.nspname, app_objects.relname, privileges.privilege_type;

WITH expected(schema_name, table_name, column_name, privilege_type) AS (
  VALUES
    ('identity', 'profiles', 'id', 'SELECT'),
    ('identity', 'profiles', 'display_name', 'SELECT'),
    ('identity', 'profiles', 'contact_no', 'SELECT'),
    ('identity', 'profiles', 'account_type', 'SELECT'),
    ('identity', 'profiles', 'status', 'SELECT'),
    ('identity', 'profiles', 'id', 'INSERT'),
    ('identity', 'profiles', 'display_name', 'INSERT'),
    ('identity', 'profiles', 'contact_no', 'INSERT'),
    ('identity', 'profiles', 'account_type', 'INSERT'),
    ('identity', 'profiles', 'status', 'INSERT'),
    ('identity', 'roles', 'code', 'SELECT'),
    ('identity', 'user_roles', 'user_id', 'SELECT'),
    ('identity', 'user_roles', 'role_code', 'SELECT'),
    ('identity', 'user_roles', 'user_id', 'INSERT'),
    ('identity', 'user_roles', 'role_code', 'INSERT'),
    ('identity', 'role_permissions', 'role_code', 'SELECT'),
    ('identity', 'role_permissions', 'permission_code', 'SELECT'),
    ('identity', 'persons', 'user_id', 'SELECT'),
    ('identity', 'persons', 'user_id', 'INSERT'),
    ('identity', 'farmer_profiles', 'user_id', 'SELECT'),
    ('identity', 'farmer_profiles', 'user_id', 'INSERT'),
    ('identity', 'buyer_profiles', 'user_id', 'SELECT'),
    ('identity', 'buyer_profiles', 'user_id', 'INSERT'),
    ('identity', 'driver_profiles', 'user_id', 'SELECT'),
    ('identity', 'driver_profiles', 'user_id', 'INSERT')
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
SELECT objects.nspname,
       objects.relname,
       objects.attname,
       privileges.privilege_type
FROM objects
CROSS JOIN privileges
WHERE has_column_privilege('agritech_api', objects.oid, objects.attnum, privileges.privilege_type)
  AND NOT EXISTS (
    SELECT 1
    FROM expected e
    WHERE e.schema_name = objects.nspname
      AND e.table_name = objects.relname
      AND e.column_name = objects.attname
      AND e.privilege_type = privileges.privilege_type
  )
ORDER BY objects.nspname, objects.relname, objects.attname, privileges.privilege_type;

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
