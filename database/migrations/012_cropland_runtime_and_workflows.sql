-- REVIEW ONLY: aligns crop_land tables, constraints, indexes, reference seed data,
-- column-scoped agritech_runtime privileges, SECURITY DEFINER RLS helpers, and
-- actor/role row-level security policies for the cropland module.
begin;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 012 must be reviewed/applied by an approved database administrator';
  end if;

  if to_regclass('crop_land.region_profiles') is null
    or to_regclass('crop_land.crop_profiles') is null
    or to_regclass('crop_land.land_plots') is null
    or to_regclass('crop_land.land_agreements') is null
    or to_regclass('crop_land.cultivation_plans') is null
    or to_regclass('crop_land.crops') is null
    or to_regclass('crop_land.crop_observations') is null
    or to_regclass('crop_land.harvests') is null
    or to_regclass('identity.profiles') is null
    or to_regclass('identity.user_roles') is null
    or to_regclass('identity.farmer_profiles') is null then
    raise exception 'baseline crop_land and identity tables must exist before migration 012';
  end if;

  if to_regprocedure('crop_land.current_actor_uuid()') is not null then
    raise exception 'one or more migration 012 objects already exist; inspect database state manually';
  end if;

  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'crop_land'
      and c.relkind in ('r', 'p')
      and not c.relrowsecurity
  ) then
    raise exception 'all crop_land tables must have RLS enabled before migration 012';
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

-- 1. Reference tables alignment (region_profiles & crop_profiles)
alter table crop_land.region_profiles
  add column agro_ecological_zone text not null default 'Low Country Intermediate',
  add column climate_summary text not null default '';

create unique index crop_land_region_profiles_name_season_uidx
  on crop_land.region_profiles (lower(region_name), coalesce(lower(season), ''));

alter table crop_land.crop_profiles
  add column recommended_varieties text[] not null default '{}',
  add column standard_days_to_harvest integer not null default 90
    check (standard_days_to_harvest between 14 and 730),
  add column expected_yield_per_acre_kg numeric not null default 1200
    check (expected_yield_per_acre_kg > 0),
  add column optimal_soil_types text[] not null default '{}',
  add column water_requirement text not null default 'moderate'
    check (water_requirement in ('low', 'moderate', 'high'));

create unique index crop_land_crop_profiles_region_crop_uidx
  on crop_land.crop_profiles (region_id, lower(crop_name));

-- 2. Land registration & dual-authority verification alignment
alter table crop_land.land_plots
  add column title text not null default '',
  add column parcel_reference text not null default '',
  add column deed_reference text not null default '',
  add column location_address text not null default '',
  add column irrigation_source text not null default 'rainfed'
    check (irrigation_source in ('rainfed', 'canal', 'well', 'drip', 'reservoir')),
  add column latitude double precision
    check (latitude is null or (latitude between -90 and 90)),
  add column longitude double precision
    check (longitude is null or (longitude between -180 and 180)),
  add column ownership_status text not null default 'pending'
    check (ownership_status in ('pending', 'verified', 'rejected')),
  add column ownership_reviewed_by uuid references identity.profiles(id),
  add column ownership_reviewed_at timestamptz,
  add column ownership_notes text not null default '',
  add column suitability_status text not null default 'pending'
    check (suitability_status in ('pending', 'approved', 'restricted', 'rejected')),
  add column suitability_reviewed_by uuid references identity.profiles(id),
  add column suitability_reviewed_at timestamptz,
  add column suitability_notes text not null default '',
  add column lease_rate_lkr numeric not null default 0
    check (lease_rate_lkr >= 0),
  add column min_lease_months integer not null default 3
    check (min_lease_months between 1 and 120),
  add column max_lease_months integer not null default 24
    check (max_lease_months between 1 and 120),
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now(),
  add constraint land_plots_coordinates_pair_chk
    check ((latitude is null) = (longitude is null)),
  add constraint land_plots_extent_unit_chk
    check (extent_unit is null or extent_unit in ('acres', 'hectares', 'perches')),
  add constraint land_plots_verification_status_chk
    check (verification_status in ('pending', 'partially_verified', 'verified', 'rejected')),
  add constraint land_plots_availability_verified_chk
    check (not coalesce(availability, false) or verification_status = 'verified'),
  add constraint land_plots_lease_months_range_chk
    check (max_lease_months >= min_lease_months);

create unique index land_plots_owner_parcel_ref_uidx
  on crop_land.land_plots (owner_id, lower(parcel_reference))
  where parcel_reference <> '';

create index land_plots_verification_availability_idx
  on crop_land.land_plots (verification_status, availability);

-- 3. Land leasing requests & agreements alignment
alter table crop_land.land_agreements
  add column requested_extent numeric not null default 1
    check (requested_extent > 0),
  add column lease_months integer not null default 6
    check (lease_months between 1 and 120),
  add column start_date date not null default current_date,
  add column end_date date not null default (current_date + 180),
  add column proposed_crop text not null default '',
  add column owner_notes text not null default '',
  add column decided_at timestamptz,
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now(),
  add constraint land_agreements_dates_chk
    check (end_date >= start_date),
  add constraint land_agreements_type_chk
    check (agreement_type in ('fixed_lease', 'profit_share', 'hybrid')),
  add constraint land_agreements_status_chk
    check (status in ('pending', 'active', 'rejected', 'withdrawn', 'completed')),
  add constraint land_agreements_terms_chk
    check (
      (agreement_type = 'fixed_lease' and coalesce(fixed_amount, 0) > 0 and coalesce(profit_share_percentage, 0) = 0)
      or (agreement_type = 'profit_share' and coalesce(profit_share_percentage, 0) > 0 and coalesce(fixed_amount, 0) = 0)
      or (agreement_type = 'hybrid' and coalesce(fixed_amount, 0) > 0 and coalesce(profit_share_percentage, 0) > 0)
    );

create index land_agreements_land_status_dates_idx
  on crop_land.land_agreements (land_id, status, start_date, end_date);

-- 4. Cultivation planning & Agriculture Officer review alignment
alter table crop_land.cultivation_plans
  add column title text not null default '',
  add column season text not null default 'Maha'
    check (season in ('Maha', 'Yala', 'Inter-Season', 'All-Year')),
  add column crop_profile_id uuid references crop_land.crop_profiles(id),
  add column selected_crop_name text not null default '',
  add column selected_variety text not null default '',
  add column planting_start_date date not null default current_date,
  add column planting_end_date date not null default (current_date + 14),
  add column irrigation_plan text not null default '',
  add column fertilizer_plan text not null default '',
  add column farmer_notes text not null default '',
  add column reviewed_by uuid references identity.profiles(id),
  add column reviewed_at timestamptz,
  add column officer_notes text not null default '',
  add column revision_number integer not null default 1
    check (revision_number >= 1),
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now(),
  add constraint cultivation_plans_dates_chk
    check (planting_end_date >= planting_start_date),
  add constraint cultivation_plans_extent_chk
    check (cultivable_extent is null or cultivable_extent > 0),
  add constraint cultivation_plans_yield_chk
    check (expected_yield is null or expected_yield >= 0),
  add constraint cultivation_plans_score_chk
    check (ai_recommendation_score is null or (ai_recommendation_score between 0 and 100)),
  add constraint cultivation_plans_status_chk
    check (approval_status in ('draft', 'pending', 'submitted', 'revision_requested', 'approved', 'rejected'));

create index cultivation_plans_approval_status_idx
  on crop_land.cultivation_plans (approval_status);

-- 5. Crops, observations (photo diagnostics), and harvests alignment
alter table crop_land.crops
  add column planted_extent numeric not null default 1
    check (planted_extent > 0),
  add column expected_harvest_date date,
  add column predicted_yield_kg numeric not null default 0
    check (predicted_yield_kg >= 0),
  add column health_status text not null default 'healthy'
    check (health_status in ('healthy', 'watch', 'diseased', 'critical')),
  add column alert_level text not null default 'none'
    check (alert_level in ('none', 'upcoming_harvest', 'harvest_due', 'overdue_harvest', 'disease_alert')),
  add column alert_message text not null default '',
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now(),
  add constraint crops_days_to_harvest_chk
    check (days_to_harvest is null or (days_to_harvest between 14 and 730)),
  add constraint crops_growth_stage_chk
    check (growth_stage in ('germination', 'vegetative', 'flowering', 'fruiting', 'maturation', 'harvest_ready', 'harvested'));

create index crops_stage_expected_harvest_idx
  on crop_land.crops (growth_stage, expected_harvest_date);

alter table crop_land.crop_observations
  add column recorded_by uuid references identity.profiles(id),
  add column photo_data_url text not null default '',
  add column photo_mime_type text not null default '',
  add column photo_sha256 text not null default '',
  add column leaf_discoloration text not null default 'none'
    check (leaf_discoloration in ('none', 'yellowing', 'brown_spots', 'black_lesions', 'white_powder', 'mosaic')),
  add column lesion_coverage_pct numeric not null default 0
    check (lesion_coverage_pct between 0 and 100),
  add column canopy_vigor_pct numeric not null default 100
    check (canopy_vigor_pct between 0 and 100),
  add column notes text not null default '',
  add constraint crop_observations_stage_chk
    check (stage_observed in ('germination', 'vegetative', 'flowering', 'fruiting', 'maturation', 'harvest_ready')),
  add constraint crop_observations_issue_chk
    check (issue_type in ('none', 'fungal_blight', 'bacterial_wilt', 'pest_infestation', 'nutrient_deficiency', 'water_stress', 'fruit_defect')),
  add constraint crop_observations_severity_chk
    check (severity in ('none', 'low', 'moderate', 'high', 'critical')),
  add constraint crop_observations_score_chk
    check (ai_detection_score is null or (ai_detection_score between 0 and 1));

create index crop_observations_crop_observed_idx
  on crop_land.crop_observations (crop_id, observed_date desc);

alter table crop_land.harvests
  add column batch_reference text not null default '',
  add column recorded_by uuid references identity.profiles(id),
  add column loss_qty numeric not null default 0
    check (loss_qty >= 0),
  add column notes text not null default '',
  add column created_at timestamptz not null default now(),
  add constraint harvests_quantities_chk
    check (
      (predicted_qty is null or predicted_qty >= 0)
      and (actual_qty is null or actual_qty >= 0)
      and (surplus_qty is null or surplus_qty >= 0)
    ),
  add constraint harvests_grade_chk
    check (quality_grade is null or quality_grade in ('A', 'B', 'C', 'rejected')),
  add constraint harvests_status_chk
    check (harvest_status in ('predicted', 'partial', 'completed')),
  add constraint harvests_unit_chk
    check (unit in ('kg', 'mt'));

create unique index harvests_crop_batch_ref_uidx
  on crop_land.harvests (crop_id, lower(batch_reference))
  where batch_reference <> '';

-- 6. Seed reference agro-ecological regions and regional crop profiles
insert into crop_land.region_profiles (
  id, region_name, season, ph_level, nutrient_profile, avg_yield, local_demand_qty,
  agro_ecological_zone, climate_summary
) values
  (
    '11111111-1111-4111-8111-111111111101',
    'Anuradhapura',
    'Maha',
    6.4,
    '{"nitrogen":"moderate","phosphorus":"moderate","potassium":"high","organic_matter":"moderate"}'::jsonb,
    2100,
    48000,
    'Low Country Dry Zone (DL1b)',
    'Tank-irrigated dry zone suited for paddy, maize, and pulses during Maha monsoon rains.'
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'Kurunegala',
    'Yala',
    6.2,
    '{"nitrogen":"moderate","phosphorus":"high","potassium":"moderate","organic_matter":"moderate"}'::jsonb,
    3600,
    35000,
    'Low Country Intermediate Zone (IL1a)',
    'Warm intermediate zone supporting vegetables, chilli, and short-duration grains.'
  ),
  (
    '11111111-1111-4111-8111-111111111103',
    'Nuwara Eliya',
    'All-Year',
    5.7,
    '{"nitrogen":"high","phosphorus":"moderate","potassium":"high","organic_matter":"high"}'::jsonb,
    6800,
    52000,
    'Up-Country Wet Zone (WU2a)',
    'Cool montane climate ideal for temperate root and brassica vegetables year-round.'
  ),
  (
    '11111111-1111-4111-8111-111111111104',
    'Hambantota',
    'Yala',
    6.8,
    '{"nitrogen":"low","phosphorus":"moderate","potassium":"high","organic_matter":"low"}'::jsonb,
    2900,
    26000,
    'Low Country Arid/Dry Zone (DL5)',
    'High-sunshine southern zone suited for drip-irrigated red onion, groundnut, and chilli.'
  )
on conflict (lower(region_name), coalesce(lower(season), '')) do nothing;

insert into crop_land.crop_profiles (
  id, region_id, crop_name, recommended_varieties, standard_days_to_harvest,
  expected_yield_per_acre_kg, optimal_soil_types, water_requirement
) values
  (
    '22222222-2222-4222-8222-222222222201',
    '11111111-1111-4111-8111-111111111101',
    'Paddy',
    array['Bg 352', 'Bg 300', 'At 362'],
    105,
    2200,
    array['clay', 'alluvial', 'loamy'],
    'high'
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    '11111111-1111-4111-8111-111111111101',
    'Maize',
    array['Bhadra', 'Ruwan'],
    110,
    1850,
    array['loamy', 'reddish_brown_earth', 'sandy_loam'],
    'moderate'
  ),
  (
    '22222222-2222-4222-8222-222222222203',
    '11111111-1111-4111-8111-111111111101',
    'Green Gram',
    array['MI 6', 'Ari'],
    65,
    540,
    array['sandy_loam', 'loamy', 'reddish_brown_earth'],
    'low'
  ),
  (
    '22222222-2222-4222-8222-222222222204',
    '11111111-1111-4111-8111-111111111102',
    'Tomato',
    array['Thilina', 'KC-1', 'Maheshi'],
    75,
    5800,
    array['loamy', 'sandy_loam'],
    'moderate'
  ),
  (
    '22222222-2222-4222-8222-222222222205',
    '11111111-1111-4111-8111-111111111102',
    'Chilli',
    array['MICH HY 1', 'KA-2'],
    120,
    1650,
    array['sandy_loam', 'loamy', 'reddish_brown_earth'],
    'moderate'
  ),
  (
    '22222222-2222-4222-8222-222222222206',
    '11111111-1111-4111-8111-111111111103',
    'Carrot',
    array['New Kuroda', 'Top Weight'],
    85,
    6400,
    array['loamy', 'peaty', 'sandy_loam'],
    'moderate'
  ),
  (
    '22222222-2222-4222-8222-222222222207',
    '11111111-1111-4111-8111-111111111103',
    'Potato',
    array['Granola', 'Desiree'],
    95,
    7200,
    array['loamy', 'peaty'],
    'moderate'
  ),
  (
    '22222222-2222-4222-8222-222222222208',
    '11111111-1111-4111-8111-111111111104',
    'Red Onion',
    array['Vethalan', ' Jaffna Local'],
    70,
    4800,
    array['sandy_loam', 'loamy'],
    'moderate'
  ),
  (
    '22222222-2222-4222-8222-222222222209',
    '11111111-1111-4111-8111-111111111104',
    'Groundnut',
    array['Tissa', 'Indi', 'Tikiri'],
    95,
    1150,
    array['sandy_loam', 'reddish_brown_earth'],
    'low'
  )
on conflict (region_id, lower(crop_name)) do nothing;

-- 7. Pinned-search-path SECURITY DEFINER functions for non-recursive RLS & subtype integrity
create function crop_land.current_actor_uuid()
returns uuid
language plpgsql
stable
security definer
set search_path = pg_catalog, crop_land, identity, pg_temp
as $$
declare
  raw_sub text;
  actor_id uuid;
begin
  raw_sub := pg_catalog.nullif(pg_catalog.btrim(pg_catalog.current_setting('request.jwt.claim.sub', true)), '');
  if raw_sub is null then
    return null;
  end if;
  begin
    actor_id := raw_sub::uuid;
  exception
    when invalid_text_representation then
      return null;
  end;
  if not exists (
    select 1
    from identity.profiles p
    where p.id = actor_id
      and p.status = 'active'
  ) then
    return null;
  end if;
  return actor_id;
end
$$;

create function crop_land.current_actor_has_role(p_roles text[])
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, crop_land, identity, pg_temp
as $$
declare
  actor_id uuid;
begin
  if p_roles is null or pg_catalog.cardinality(p_roles) = 0 then
    return false;
  end if;
  actor_id := crop_land.current_actor_uuid();
  if actor_id is null then
    return false;
  end if;
  return exists (
    select 1
    from identity.user_roles ur
    where ur.user_id = actor_id
      and ur.role_code = any(p_roles)
  );
end
$$;

create function crop_land.ensure_actor_farmer_profile()
returns void
language plpgsql
security definer
set search_path = pg_catalog, crop_land, identity, pg_temp
as $$
declare
  actor_id uuid;
begin
  actor_id := crop_land.current_actor_uuid();
  if actor_id is null or not crop_land.current_actor_has_role(array['farmer']) then
    raise exception using errcode = '42501', message = 'active farmer role is required';
  end if;
  insert into identity.farmer_profiles (user_id)
  values (actor_id)
  on conflict (user_id) do nothing;
end
$$;

create function crop_land.is_plot_owner(p_land_id uuid, p_actor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, crop_land, pg_temp
as $$
  select p_land_id is not null
    and p_actor_id is not null
    and exists (
      select 1
      from crop_land.land_plots lp
      where lp.id = p_land_id
        and lp.owner_id = p_actor_id
    );
$$;

create function crop_land.has_farmer_plot_link(p_land_id uuid, p_actor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, crop_land, pg_temp
as $$
  select p_land_id is not null
    and p_actor_id is not null
    and (
      exists (
        select 1
        from crop_land.land_agreements la
        where la.land_id = p_land_id
          and la.farmer_id = p_actor_id
      )
      or exists (
        select 1
        from crop_land.cultivation_plans cp
        where cp.land_id = p_land_id
          and cp.farmer_id = p_actor_id
      )
    );
$$;

create function crop_land.can_read_plan(p_plan_id uuid, p_actor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, crop_land, pg_temp
as $$
  select p_plan_id is not null
    and p_actor_id is not null
    and exists (
      select 1
      from crop_land.cultivation_plans cp
      join crop_land.land_plots lp on lp.id = cp.land_id
      where cp.id = p_plan_id
        and (
          cp.farmer_id = p_actor_id
          or lp.owner_id = p_actor_id
          or crop_land.current_actor_has_role(array['agriculture_officer'])
        )
    );
$$;

create function crop_land.is_approved_plan_farmer(p_plan_id uuid, p_actor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, crop_land, pg_temp
as $$
  select p_plan_id is not null
    and p_actor_id is not null
    and exists (
      select 1
      from crop_land.cultivation_plans cp
      where cp.id = p_plan_id
        and cp.farmer_id = p_actor_id
        and cp.approval_status = 'approved'
    );
$$;

create function crop_land.can_read_crop(p_crop_id uuid, p_actor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, crop_land, pg_temp
as $$
  select p_crop_id is not null
    and p_actor_id is not null
    and exists (
      select 1
      from crop_land.crops c
      join crop_land.cultivation_plans cp on cp.id = c.plan_id
      join crop_land.land_plots lp on lp.id = cp.land_id
      where c.id = p_crop_id
        and (
          cp.farmer_id = p_actor_id
          or lp.owner_id = p_actor_id
          or crop_land.current_actor_has_role(array['agriculture_officer'])
        )
    );
$$;

create function crop_land.is_crop_farmer(p_crop_id uuid, p_actor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, crop_land, pg_temp
as $$
  select p_crop_id is not null
    and p_actor_id is not null
    and exists (
      select 1
      from crop_land.crops c
      join crop_land.cultivation_plans cp on cp.id = c.plan_id
      where c.id = p_crop_id
        and cp.farmer_id = p_actor_id
    );
$$;

revoke all on function crop_land.current_actor_uuid() from public, anon, authenticated, service_role, agritech_api;
revoke all on function crop_land.current_actor_has_role(text[]) from public, anon, authenticated, service_role, agritech_api;
revoke all on function crop_land.ensure_actor_farmer_profile() from public, anon, authenticated, service_role, agritech_api;
revoke all on function crop_land.is_plot_owner(uuid, uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function crop_land.has_farmer_plot_link(uuid, uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function crop_land.can_read_plan(uuid, uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function crop_land.is_approved_plan_farmer(uuid, uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function crop_land.can_read_crop(uuid, uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function crop_land.is_crop_farmer(uuid, uuid) from public, anon, authenticated, service_role, agritech_api;

grant usage on schema crop_land to agritech_runtime;

grant execute on function crop_land.current_actor_uuid() to agritech_runtime;
grant execute on function crop_land.current_actor_has_role(text[]) to agritech_runtime;
grant execute on function crop_land.ensure_actor_farmer_profile() to agritech_runtime;
grant execute on function crop_land.is_plot_owner(uuid, uuid) to agritech_runtime;
grant execute on function crop_land.has_farmer_plot_link(uuid, uuid) to agritech_runtime;
grant execute on function crop_land.can_read_plan(uuid, uuid) to agritech_runtime;
grant execute on function crop_land.is_approved_plan_farmer(uuid, uuid) to agritech_runtime;
grant execute on function crop_land.can_read_crop(uuid, uuid) to agritech_runtime;
grant execute on function crop_land.is_crop_farmer(uuid, uuid) to agritech_runtime;

-- 8. Column-scoped privileges for agritech_runtime (no DELETE, TRUNCATE, or broad ALL grants)
revoke all on all tables in schema crop_land from agritech_runtime;

grant select (
  id, region_name, season, ph_level, nutrient_profile, avg_yield, local_demand_qty,
  agro_ecological_zone, climate_summary
) on crop_land.region_profiles to agritech_runtime;

grant select (
  id, region_id, crop_name, recommended_varieties, standard_days_to_harvest,
  expected_yield_per_acre_kg, optimal_soil_types, water_requirement
) on crop_land.crop_profiles to agritech_runtime;

grant select (
  id, owner_id, region_id, title, parcel_reference, deed_reference, location_address,
  extent, extent_unit, soil_type, irrigation_source, latitude, longitude, description,
  ownership_status, ownership_reviewed_by, ownership_reviewed_at, ownership_notes,
  suitability_status, suitability_reviewed_by, suitability_reviewed_at, suitability_notes,
  verification_status, verified_date, availability, lease_rate_lkr, min_lease_months,
  max_lease_months, created_at, updated_at
) on crop_land.land_plots to agritech_runtime;

grant insert (
  id, owner_id, region_id, title, parcel_reference, deed_reference, location_address,
  extent, extent_unit, soil_type, irrigation_source, latitude, longitude, description,
  ownership_status, suitability_status, verification_status, availability,
  lease_rate_lkr, min_lease_months, max_lease_months
) on crop_land.land_plots to agritech_runtime;

grant update (
  ownership_status, ownership_reviewed_by, ownership_reviewed_at, ownership_notes,
  suitability_status, suitability_reviewed_by, suitability_reviewed_at, suitability_notes,
  verification_status, verified_date, availability, lease_rate_lkr, min_lease_months,
  max_lease_months, updated_at
) on crop_land.land_plots to agritech_runtime;

grant select (
  id, land_id, farmer_id, agreement_type, lease_period, requested_extent, lease_months,
  start_date, end_date, proposed_crop, description, agreed_date, status,
  profit_share_percentage, fixed_amount, owner_notes, decided_at, created_at, updated_at
) on crop_land.land_agreements to agritech_runtime;

grant insert (
  id, land_id, farmer_id, agreement_type, lease_period, requested_extent, lease_months,
  start_date, end_date, proposed_crop, description, status, profit_share_percentage, fixed_amount
) on crop_land.land_agreements to agritech_runtime;

grant update (
  agreed_date, status, owner_notes, decided_at, updated_at
) on crop_land.land_agreements to agritech_runtime;

grant select (
  id, land_id, farmer_id, agreement_id, title, season, crop_profile_id,
  selected_crop_name, selected_variety, ai_suggested_crop, ai_recommendation_score,
  planting_window, planting_start_date, planting_end_date, cultivable_extent,
  expected_yield, irrigation_plan, fertilizer_plan, farmer_notes, approval_status,
  approved_date, reviewed_by, reviewed_at, officer_notes, revision_number,
  created_at, updated_at
) on crop_land.cultivation_plans to agritech_runtime;

grant insert (
  id, land_id, farmer_id, agreement_id, title, season, crop_profile_id,
  selected_crop_name, selected_variety, ai_suggested_crop, ai_recommendation_score,
  planting_window, planting_start_date, planting_end_date, cultivable_extent,
  expected_yield, irrigation_plan, fertilizer_plan, farmer_notes, approval_status,
  revision_number
) on crop_land.cultivation_plans to agritech_runtime;

grant update (
  title, season, crop_profile_id, selected_crop_name, selected_variety,
  ai_suggested_crop, ai_recommendation_score, planting_window, planting_start_date,
  planting_end_date, cultivable_extent, expected_yield, irrigation_plan,
  fertilizer_plan, farmer_notes, approval_status, approved_date, reviewed_by,
  reviewed_at, officer_notes, revision_number, updated_at
) on crop_land.cultivation_plans to agritech_runtime;

grant select (
  id, plan_id, crop_profile_id, crop_name, variety, planted_extent, planted_date,
  days_to_harvest, expected_harvest_date, predicted_yield_kg, growth_stage,
  health_status, alert_level, alert_message, created_at, updated_at
) on crop_land.crops to agritech_runtime;

grant insert (
  id, plan_id, crop_profile_id, crop_name, variety, planted_extent, planted_date,
  days_to_harvest, expected_harvest_date, predicted_yield_kg, growth_stage,
  health_status, alert_level, alert_message
) on crop_land.crops to agritech_runtime;

grant update (
  days_to_harvest, expected_harvest_date, predicted_yield_kg, growth_stage,
  health_status, alert_level, alert_message, updated_at
) on crop_land.crops to agritech_runtime;

grant select (
  id, crop_id, recorded_by, observed_date, stage_observed, image_path,
  photo_data_url, photo_mime_type, photo_sha256, leaf_discoloration,
  lesion_coverage_pct, canopy_vigor_pct, issue_type, severity,
  ai_detection_score, recommended_action, notes
) on crop_land.crop_observations to agritech_runtime;

grant insert (
  id, crop_id, recorded_by, observed_date, stage_observed, image_path,
  photo_data_url, photo_mime_type, photo_sha256, leaf_discoloration,
  lesion_coverage_pct, canopy_vigor_pct, issue_type, severity,
  ai_detection_score, recommended_action, notes
) on crop_land.crop_observations to agritech_runtime;

grant select (
  id, crop_id, recorded_by, batch_reference, predicted_qty, actual_qty,
  loss_qty, harvest_date, quality_grade, surplus_qty, harvest_status,
  unit, notes, created_at
) on crop_land.harvests to agritech_runtime;

grant insert (
  id, crop_id, recorded_by, batch_reference, predicted_qty, actual_qty,
  loss_qty, harvest_date, quality_grade, surplus_qty, harvest_status,
  unit, notes
) on crop_land.harvests to agritech_runtime;

-- 9. Row-Level Security Policies (fail-closed without verified active principal)
create policy agritech_runtime_read_region_profiles on crop_land.region_profiles
  for select to agritech_runtime
  using (
    crop_land.current_actor_has_role(
      array['farmer', 'landowner', 'agriculture_officer', 'land_registry_officer', 'environmental_officer']
    )
  );

create policy agritech_runtime_read_crop_profiles on crop_land.crop_profiles
  for select to agritech_runtime
  using (
    crop_land.current_actor_has_role(
      array['farmer', 'landowner', 'agriculture_officer', 'land_registry_officer', 'environmental_officer']
    )
  );

create policy agritech_runtime_select_land_plots on crop_land.land_plots
  for select to agritech_runtime
  using (
    crop_land.current_actor_uuid() is not null
    and (
      owner_id = crop_land.current_actor_uuid()
      or (
        verification_status = 'verified'
        and coalesce(availability, false)
        and crop_land.current_actor_has_role(array['farmer', 'landowner'])
      )
      or crop_land.has_farmer_plot_link(id, crop_land.current_actor_uuid())
      or crop_land.current_actor_has_role(
        array['land_registry_officer', 'environmental_officer', 'agriculture_officer']
      )
    )
  );

create policy agritech_runtime_insert_land_plots on crop_land.land_plots
  for insert to agritech_runtime
  with check (
    owner_id = crop_land.current_actor_uuid()
    and crop_land.current_actor_has_role(array['landowner', 'farmer'])
    and ownership_status = 'pending'
    and suitability_status = 'pending'
    and verification_status = 'pending'
    and coalesce(availability, false) = false
  );

create policy agritech_runtime_update_land_plots on crop_land.land_plots
  for update to agritech_runtime
  using (
    (owner_id = crop_land.current_actor_uuid() and crop_land.current_actor_has_role(array['landowner', 'farmer']))
    or (owner_id <> crop_land.current_actor_uuid() and crop_land.current_actor_has_role(array['land_registry_officer', 'environmental_officer']))
  )
  with check (
    (owner_id = crop_land.current_actor_uuid() and crop_land.current_actor_has_role(array['landowner', 'farmer']))
    or (owner_id <> crop_land.current_actor_uuid() and crop_land.current_actor_has_role(array['land_registry_officer', 'environmental_officer']))
  );

create policy agritech_runtime_select_land_agreements on crop_land.land_agreements
  for select to agritech_runtime
  using (
    crop_land.current_actor_uuid() is not null
    and (
      farmer_id = crop_land.current_actor_uuid()
      or crop_land.is_plot_owner(land_id, crop_land.current_actor_uuid())
      or crop_land.current_actor_has_role(array['agriculture_officer', 'land_registry_officer'])
    )
  );

create policy agritech_runtime_insert_land_agreements on crop_land.land_agreements
  for insert to agritech_runtime
  with check (
    farmer_id = crop_land.current_actor_uuid()
    and crop_land.current_actor_has_role(array['farmer'])
    and not crop_land.is_plot_owner(land_id, crop_land.current_actor_uuid())
    and status = 'pending'
  );

create policy agritech_runtime_update_land_agreements on crop_land.land_agreements
  for update to agritech_runtime
  using (
    (farmer_id = crop_land.current_actor_uuid() and crop_land.current_actor_has_role(array['farmer']))
    or (crop_land.is_plot_owner(land_id, crop_land.current_actor_uuid()) and crop_land.current_actor_has_role(array['landowner', 'farmer']))
  )
  with check (
    (farmer_id = crop_land.current_actor_uuid() and crop_land.current_actor_has_role(array['farmer']) and status = 'withdrawn')
    or (crop_land.is_plot_owner(land_id, crop_land.current_actor_uuid()) and crop_land.current_actor_has_role(array['landowner', 'farmer']) and status in ('active', 'rejected', 'completed'))
  );

create policy agritech_runtime_select_cultivation_plans on crop_land.cultivation_plans
  for select to agritech_runtime
  using (
    crop_land.current_actor_uuid() is not null
    and (
      farmer_id = crop_land.current_actor_uuid()
      or crop_land.is_plot_owner(land_id, crop_land.current_actor_uuid())
      or crop_land.current_actor_has_role(array['agriculture_officer'])
    )
  );

create policy agritech_runtime_insert_cultivation_plans on crop_land.cultivation_plans
  for insert to agritech_runtime
  with check (
    farmer_id = crop_land.current_actor_uuid()
    and crop_land.current_actor_has_role(array['farmer'])
    and approval_status in ('draft', 'submitted')
  );

create policy agritech_runtime_update_cultivation_plans on crop_land.cultivation_plans
  for update to agritech_runtime
  using (
    (farmer_id = crop_land.current_actor_uuid() and crop_land.current_actor_has_role(array['farmer']))
    or (farmer_id <> crop_land.current_actor_uuid() and crop_land.current_actor_has_role(array['agriculture_officer']))
  )
  with check (
    (farmer_id = crop_land.current_actor_uuid() and crop_land.current_actor_has_role(array['farmer']) and approval_status in ('draft', 'submitted'))
    or (farmer_id <> crop_land.current_actor_uuid() and crop_land.current_actor_has_role(array['agriculture_officer']) and approval_status in ('revision_requested', 'approved', 'rejected'))
  );

create policy agritech_runtime_select_crops on crop_land.crops
  for select to agritech_runtime
  using (
    crop_land.can_read_plan(plan_id, crop_land.current_actor_uuid())
  );

create policy agritech_runtime_insert_crops on crop_land.crops
  for insert to agritech_runtime
  with check (
    crop_land.current_actor_has_role(array['farmer'])
    and crop_land.is_approved_plan_farmer(plan_id, crop_land.current_actor_uuid())
  );

create policy agritech_runtime_update_crops on crop_land.crops
  for update to agritech_runtime
  using (
    (crop_land.current_actor_has_role(array['farmer']) and crop_land.is_approved_plan_farmer(plan_id, crop_land.current_actor_uuid()))
    or crop_land.current_actor_has_role(array['agriculture_officer'])
  )
  with check (
    (crop_land.current_actor_has_role(array['farmer']) and crop_land.is_approved_plan_farmer(plan_id, crop_land.current_actor_uuid()))
    or crop_land.current_actor_has_role(array['agriculture_officer'])
  );

create policy agritech_runtime_select_crop_observations on crop_land.crop_observations
  for select to agritech_runtime
  using (
    crop_land.can_read_crop(crop_id, crop_land.current_actor_uuid())
  );

create policy agritech_runtime_insert_crop_observations on crop_land.crop_observations
  for insert to agritech_runtime
  with check (
    recorded_by = crop_land.current_actor_uuid()
    and (
      (crop_land.current_actor_has_role(array['farmer']) and crop_land.is_crop_farmer(crop_id, crop_land.current_actor_uuid()))
      or crop_land.current_actor_has_role(array['agriculture_officer'])
    )
  );

create policy agritech_runtime_select_harvests on crop_land.harvests
  for select to agritech_runtime
  using (
    crop_land.can_read_crop(crop_id, crop_land.current_actor_uuid())
  );

create policy agritech_runtime_insert_harvests on crop_land.harvests
  for insert to agritech_runtime
  with check (
    recorded_by = crop_land.current_actor_uuid()
    and crop_land.current_actor_has_role(array['farmer'])
    and crop_land.is_crop_farmer(crop_id, crop_land.current_actor_uuid())
  );

commit;
