-- Run on disposable PostgreSQL/Supabase-local by default. A shared DEVELOPMENT
-- project may be used only with explicit owner approval, after confirming the
-- fixture IDs are absent and auth.users has no non-internal triggers. Never run
-- against production. Fixtures and the temporary SET ROLE grant are rolled back.
\set ON_ERROR_STOP on

BEGIN;

GRANT agritech_api TO CURRENT_USER WITH SET TRUE;

DO $$
BEGIN
  IF to_regclass('auth.users') IS NULL OR to_regclass('identity.profiles') IS NULL THEN
    RAISE EXCEPTION 'identity runtime integration prerequisites are missing';
  END IF;
  IF EXISTS (
    SELECT 1 FROM auth.users
    WHERE id IN (
      '10000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000002',
      '10000000-0000-4000-8000-000000000003',
      '10000000-0000-4000-8000-000000000004',
      '10000000-0000-4000-8000-000000000005'
    )
  ) THEN
    RAISE EXCEPTION 'test UUIDs already exist; use a fresh disposable database';
  END IF;
END
$$;

INSERT INTO auth.users (id) VALUES
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000003'),
  ('10000000-0000-4000-8000-000000000004'),
  ('10000000-0000-4000-8000-000000000005');

INSERT INTO identity.profiles (id, display_name, account_type, status) VALUES
  ('10000000-0000-4000-8000-000000000001', 'Runtime test farmer', 'person', 'active'),
  ('10000000-0000-4000-8000-000000000002', 'Runtime test no role', 'person', 'active'),
  ('10000000-0000-4000-8000-000000000003', 'Runtime test suspended', 'person', 'suspended'),
  ('10000000-0000-4000-8000-000000000004', 'Runtime test deactivated', 'person', 'deactivated');

INSERT INTO identity.user_roles (user_id, role_code) VALUES
  ('10000000-0000-4000-8000-000000000001', 'farmer'),
  ('10000000-0000-4000-8000-000000000003', 'farmer'),
  ('10000000-0000-4000-8000-000000000004', 'driver');

SET LOCAL ROLE agritech_api;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);

DO $$
DECLARE
  visible_count integer;
  attempt integer;
  account_type_value text;
  status_value text;
  module_schema text;
BEGIN
  SELECT count(*) INTO visible_count
  FROM identity.profiles
  WHERE id = '10000000-0000-4000-8000-000000000001';
  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'own-profile access failed';
  END IF;

  SELECT count(*) INTO visible_count
  FROM identity.profiles
  WHERE id = '10000000-0000-4000-8000-000000000002';
  IF visible_count <> 0 THEN
    RAISE EXCEPTION 'cross-user profile access was not filtered';
  END IF;

  INSERT INTO identity.farmer_profiles (user_id)
  VALUES ('10000000-0000-4000-8000-000000000001')
  ON CONFLICT (user_id) DO NOTHING;

  BEGIN
    INSERT INTO identity.profiles (id, display_name, account_type, status)
    VALUES ('10000000-0000-4000-8000-000000000002', 'Cross-user insert', 'person', 'active');
    RAISE EXCEPTION 'cross-user profile insert unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO identity.user_roles (user_id, role_code)
    VALUES ('10000000-0000-4000-8000-000000000002', 'farmer');
    RAISE EXCEPTION 'cross-user role assignment unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO identity.user_roles (user_id, role_code)
    VALUES ('10000000-0000-4000-8000-000000000001', 'super_admin');
    RAISE EXCEPTION 'privileged role assignment unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    INSERT INTO identity.user_roles (user_id, role_code)
    VALUES ('10000000-0000-4000-8000-000000000001', 'exporter');
    RAISE EXCEPTION 'unsupported self-assigned role unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    UPDATE identity.profiles
    SET status = 'suspended'
    WHERE id = '10000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'own profile status manipulation unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
  BEGIN
    INSERT INTO identity.farmer_profiles (user_id) VALUES ('10000000-0000-4000-8000-000000000002');
    RAISE EXCEPTION 'farmer subtype insert without farmer role unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    INSERT INTO identity.buyer_profiles (user_id) VALUES ('10000000-0000-4000-8000-000000000002');
    RAISE EXCEPTION 'buyer subtype insert without buyer role unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    INSERT INTO identity.driver_profiles (user_id) VALUES ('10000000-0000-4000-8000-000000000002');
    RAISE EXCEPTION 'driver subtype insert without driver role unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
  BEGIN
    INSERT INTO identity.user_roles (user_id, role_code)
    VALUES ('10000000-0000-4000-8000-000000000003', 'buyer');
    RAISE EXCEPTION 'suspended account role assignment unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    INSERT INTO identity.farmer_profiles (user_id) VALUES ('10000000-0000-4000-8000-000000000003');
    RAISE EXCEPTION 'suspended account subtype insert unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000004', true);
  BEGIN
    INSERT INTO identity.user_roles (user_id, role_code)
    VALUES ('10000000-0000-4000-8000-000000000004', 'driver');
    RAISE EXCEPTION 'deactivated account role assignment unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    INSERT INTO identity.driver_profiles (user_id) VALUES ('10000000-0000-4000-8000-000000000004');
    RAISE EXCEPTION 'deactivated account subtype insert unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  FOREACH module_schema IN ARRAY ARRAY['crop_land', 'market', 'logistics', 'inventory', 'governance', 'payment'] LOOP
    IF has_schema_privilege(current_user, module_schema, 'usage') THEN
      RAISE EXCEPTION 'runtime role unexpectedly has USAGE on module schema %', module_schema;
    END IF;
  END LOOP;

  BEGIN
    PERFORM count(*) FROM crop_land.region_profiles;
    RAISE EXCEPTION 'access to crop_land unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000005', true);
  FOR attempt IN 1..2 LOOP
    INSERT INTO identity.profiles (id, display_name, contact_no, account_type, status)
    VALUES ('10000000-0000-4000-8000-000000000005', 'Retry test', '+10000000005', 'person', 'active')
    ON CONFLICT (id) DO NOTHING;

    SELECT account_type, status INTO account_type_value, status_value
    FROM identity.profiles
    WHERE id = '10000000-0000-4000-8000-000000000005';
    IF account_type_value <> 'person' OR status_value <> 'active' THEN
      RAISE EXCEPTION 'registration retry profile is not an active person';
    END IF;

    INSERT INTO identity.persons (user_id)
    VALUES ('10000000-0000-4000-8000-000000000005')
    ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO identity.user_roles (user_id, role_code)
    SELECT '10000000-0000-4000-8000-000000000005', code
    FROM identity.roles
    WHERE code = 'farmer'
    ON CONFLICT (user_id, role_code) DO NOTHING;

    INSERT INTO identity.farmer_profiles (user_id)
    VALUES ('10000000-0000-4000-8000-000000000005')
    ON CONFLICT (user_id) DO NOTHING;
  END LOOP;

  SELECT count(*) INTO visible_count
  FROM identity.profiles
  WHERE id = '10000000-0000-4000-8000-000000000005';
  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'registration retry did not retain exactly one profile';
  END IF;

  SELECT count(*) INTO visible_count
  FROM identity.user_roles
  WHERE user_id = '10000000-0000-4000-8000-000000000005' AND role_code = 'farmer';
  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'registration retry did not retain exactly one farmer role';
  END IF;

  SELECT count(*) INTO visible_count
  FROM identity.farmer_profiles
  WHERE user_id = '10000000-0000-4000-8000-000000000005';
  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'registration retry did not retain exactly one farmer subtype';
  END IF;
END
$$;

ROLLBACK;

SELECT current_setting('request.jwt.claim.sub', true) IS NULL
       OR current_setting('request.jwt.claim.sub', true) = '' AS transaction_local_subject_cleared;
