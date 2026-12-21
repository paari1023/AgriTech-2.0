-- REVIEW ONLY: extends crop_land with seasonal agronomic task schedules, plot soil readings,
-- crop input applications with Pre-Harvest Interval (PHI) enforcement, and read-only
-- harvest batch passport handoff under restricted agritech_runtime RLS.
begin;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 013 must be reviewed/applied by an approved database administrator';
  end if;

  if to_regprocedure('crop_land.current_actor_uuid()') is null
    or to_regclass('crop_land.land_plots') is null
    or to_regclass('crop_land.crops') is null
    or to_regclass('crop_land.harvests') is null then
    raise exception 'migration 012 crop_land objects must exist before migration 013';
  end if;

  if to_regclass('crop_land.agronomic_tasks') is not null
    or to_regclass('crop_land.soil_readings') is not null
    or to_regclass('crop_land.input_applications') is not null then
    raise exception 'one or more migration 013 tables already exist; inspect database state manually';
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

-- 1. Seasonal Cultivation Task Schedule
create table crop_land.agronomic_tasks (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references crop_land.crops(id),
  created_by uuid not null references identity.profiles(id),
  task_type text not null
    check (task_type in ('land_prep', 'planting', 'fertilizer', 'irrigation', 'scouting', 'harvest_window', 'custom')),
  title text not null
    check (char_length(btrim(title)) between 3 and 140),
  description text not null default ''
    check (char_length(description) <= 1000),
  due_date date not null,
  status text not null default 'pending'
    check (status in ('pending', 'completed', 'overdue')),
  auto_generated boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agronomic_tasks_completed_ts_chk
    check ((status = 'completed') = (completed_at is not null))
);

alter table crop_land.agronomic_tasks enable row level security;

create index agronomic_tasks_crop_due_idx
  on crop_land.agronomic_tasks (crop_id, due_date asc);

create index agronomic_tasks_status_due_idx
  on crop_land.agronomic_tasks (status, due_date asc);

-- 2. Plot Soil Readings Ledger
create table crop_land.soil_readings (
  id uuid primary key default gen_random_uuid(),
  land_id uuid not null references crop_land.land_plots(id),
  recorded_by uuid not null references identity.profiles(id),
  ph_level numeric not null
    check (ph_level between 0 and 14),
  moisture_pct numeric not null
    check (moisture_pct between 0 and 100),
  npk_notes text not null default ''
    check (char_length(npk_notes) <= 1000),
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table crop_land.soil_readings enable row level security;

create index soil_readings_land_recorded_idx
  on crop_land.soil_readings (land_id, recorded_at desc);

-- 3. Crop Input Applications & Pre-Harvest Interval (PHI) Ledger
create table crop_land.input_applications (
  id uuid primary key default gen_random_uuid(),
  crop_id uuid not null references crop_land.crops(id),
  recorded_by uuid not null references identity.profiles(id),
  input_type text not null
    check (input_type in ('seed', 'fertilizer', 'pesticide', 'bio_control')),
  product_name text not null
    check (char_length(btrim(product_name)) between 2 and 120),
  quantity numeric not null
    check (quantity > 0 and quantity <= 1000000),
  unit text not null
    check (unit in ('kg', 'g', 'l', 'ml', 'packets')),
  applied_date date not null,
  pre_harvest_interval_days integer not null default 0
    check (pre_harvest_interval_days between 0 and 180),
  safe_harvest_date date not null,
  notes text not null default ''
    check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  constraint input_applications_safe_date_chk
    check (safe_harvest_date = (applied_date + pre_harvest_interval_days))
);

alter table crop_land.input_applications enable row level security;

create index input_applications_crop_applied_idx
  on crop_land.input_applications (crop_id, applied_date desc);

create index input_applications_crop_safe_harvest_idx
  on crop_land.input_applications (crop_id, safe_harvest_date desc);

-- 4. Pinned-search-path SECURITY DEFINER helpers for non-recursive RLS, PHI safety, & batch passport
create function crop_land.can_read_plot_soil(p_land_id uuid, p_actor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, crop_land, pg_temp
as $$
  select p_land_id is not null
    and p_actor_id is not null
    and (
      crop_land.is_plot_owner(p_land_id, p_actor_id)
      or crop_land.has_farmer_plot_link(p_land_id, p_actor_id)
      or crop_land.current_actor_has_role(array['agriculture_officer', 'environmental_officer'])
    );
$$;

create function crop_land.can_record_plot_soil(p_land_id uuid, p_actor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, crop_land, pg_temp
as $$
  select p_land_id is not null
    and p_actor_id is not null
    and (
      (crop_land.is_plot_owner(p_land_id, p_actor_id) and crop_land.current_actor_has_role(array['landowner', 'farmer']))
      or (crop_land.has_farmer_plot_link(p_land_id, p_actor_id) and crop_land.current_actor_has_role(array['farmer']))
      or crop_land.current_actor_has_role(array['agriculture_officer', 'environmental_officer'])
    );
$$;

create function crop_land.max_safe_harvest_date(p_crop_id uuid)
returns date
language sql
stable
security definer
set search_path = pg_catalog, crop_land, pg_temp
as $$
  select max(ia.safe_harvest_date)
  from crop_land.input_applications ia
  where ia.crop_id = p_crop_id
    and ia.pre_harvest_interval_days > 0;
$$;

create function crop_land.can_read_harvest_passport(p_crop_id uuid, p_actor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, crop_land, pg_temp
as $$
  select p_crop_id is not null
    and p_actor_id is not null
    and (
      crop_land.can_read_crop(p_crop_id, p_actor_id)
      or crop_land.current_actor_has_role(
        array['buyer', 'exporter', 'warehouse_operator', 'consumer_affairs_officer', 'auditor']
      )
    );
$$;

create function crop_land.get_harvest_passport_bundle(p_harvest_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, crop_land, pg_temp
as $$
declare
  v_actor uuid;
  v_crop_id uuid;
  v_plan_id uuid;
  v_land_id uuid;
  v_result jsonb;
begin
  v_actor := crop_land.current_actor_uuid();
  if v_actor is null then
    raise exception using errcode = '42501', message = 'authentication required';
  end if;

  select h.crop_id into v_crop_id
  from crop_land.harvests h
  where h.id = p_harvest_id;

  if v_crop_id is null then
    return null;
  end if;

  if not crop_land.can_read_harvest_passport(v_crop_id, v_actor) then
    raise exception using errcode = '42501', message = 'not authorized to inspect harvest batch passport';
  end if;

  select c.plan_id, cp.land_id
    into v_plan_id, v_land_id
  from crop_land.crops c
  join crop_land.cultivation_plans cp on cp.id = c.plan_id
  where c.id = v_crop_id;

  select jsonb_build_object(
    'harvest', (
      select jsonb_build_object(
        'id', h.id::text,
        'cropId', h.crop_id::text,
        'recordedBy', coalesce(h.recorded_by::text, ''),
        'batchReference', h.batch_reference,
        'predictedQtyKg', coalesce(h.predicted_qty::float8, 0),
        'actualQtyKg', coalesce(h.actual_qty::float8, 0),
        'lossQtyKg', h.loss_qty::float8,
        'harvestDate', coalesce(to_char(h.harvest_date, 'YYYY-MM-DD'), ''),
        'qualityGrade', coalesce(h.quality_grade, 'A'),
        'surplusQtyKg', coalesce(h.surplus_qty::float8, 0),
        'harvestStatus', coalesce(h.harvest_status, 'completed'),
        'unit', coalesce(h.unit, 'kg'),
        'notes', h.notes,
        'createdAt', h.created_at
      )
      from crop_land.harvests h
      where h.id = p_harvest_id
    ),
    'crop', (
      select jsonb_build_object(
        'id', c.id::text,
        'planId', c.plan_id::text,
        'cropName', c.crop_name,
        'variety', coalesce(c.variety, ''),
        'plantedExtent', c.planted_extent::float8,
        'plantedDate', coalesce(to_char(c.planted_date, 'YYYY-MM-DD'), ''),
        'daysToHarvest', coalesce(c.days_to_harvest, 90),
        'expectedHarvestDate', coalesce(to_char(c.expected_harvest_date, 'YYYY-MM-DD'), ''),
        'predictedYieldKg', c.predicted_yield_kg::float8,
        'growthStage', coalesce(c.growth_stage, 'harvested'),
        'healthStatus', c.health_status,
        'alertLevel', c.alert_level,
        'alertMessage', c.alert_message,
        'createdAt', c.created_at,
        'updatedAt', c.updated_at
      )
      from crop_land.crops c
      where c.id = v_crop_id
    ),
    'plan', (
      select jsonb_build_object(
        'id', cp.id::text,
        'landId', cp.land_id::text,
        'farmerId', cp.farmer_id::text,
        'title', cp.title,
        'season', cp.season,
        'selectedCropName', cp.selected_crop_name,
        'selectedVariety', cp.selected_variety,
        'aiSuggestedCrop', coalesce(cp.ai_suggested_crop, ''),
        'aiRecommendationScore', coalesce(cp.ai_recommendation_score::float8, 0),
        'plantingStartDate', to_char(cp.planting_start_date, 'YYYY-MM-DD'),
        'plantingEndDate', to_char(cp.planting_end_date, 'YYYY-MM-DD'),
        'cultivableExtent', coalesce(cp.cultivable_extent::float8, 0),
        'expectedYieldKg', coalesce(cp.expected_yield::float8, 0),
        'approvalStatus', coalesce(cp.approval_status, 'approved'),
        'approvedDate', coalesce(to_char(cp.approved_date, 'YYYY-MM-DD'), ''),
        'revisionNumber', cp.revision_number,
        'createdAt', cp.created_at,
        'updatedAt', cp.updated_at
      )
      from crop_land.cultivation_plans cp
      where cp.id = v_plan_id
    ),
    'plot', (
      select jsonb_build_object(
        'id', lp.id::text,
        'ownerId', lp.owner_id::text,
        'regionId', coalesce(lp.region_id::text, ''),
        'regionName', coalesce(rp.region_name, ''),
        'title', lp.title,
        'parcelReference', lp.parcel_reference,
        'deedReference', lp.deed_reference,
        'locationAddress', lp.location_address,
        'extent', coalesce(lp.extent::float8, 0),
        'extentUnit', coalesce(lp.extent_unit, 'acres'),
        'soilType', coalesce(lp.soil_type, ''),
        'irrigationSource', lp.irrigation_source,
        'ownershipStatus', lp.ownership_status,
        'suitabilityStatus', lp.suitability_status,
        'verificationStatus', coalesce(lp.verification_status, 'pending'),
        'verifiedDate', lp.verified_date,
        'availability', coalesce(lp.availability, false),
        'createdAt', lp.created_at,
        'updatedAt', lp.updated_at
      )
      from crop_land.land_plots lp
      left join crop_land.region_profiles rp on rp.id = lp.region_id
      where lp.id = v_land_id
    ),
    'soilReadings', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', sr.id::text,
          'landId', sr.land_id::text,
          'recordedBy', sr.recorded_by::text,
          'phLevel', sr.ph_level::float8,
          'moisturePct', sr.moisture_pct::float8,
          'npkNotes', sr.npk_notes,
          'recordedAt', sr.recorded_at,
          'createdAt', sr.created_at
        )
        order by sr.recorded_at desc
      )
      from crop_land.soil_readings sr
      where sr.land_id = v_land_id
    ), '[]'::jsonb),
    'inputs', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', ia.id::text,
          'cropId', ia.crop_id::text,
          'recordedBy', ia.recorded_by::text,
          'inputType', ia.input_type,
          'productName', ia.product_name,
          'quantity', ia.quantity::float8,
          'unit', ia.unit,
          'appliedDate', to_char(ia.applied_date, 'YYYY-MM-DD'),
          'preHarvestIntervalDays', ia.pre_harvest_interval_days,
          'safeHarvestDate', to_char(ia.safe_harvest_date, 'YYYY-MM-DD'),
          'notes', ia.notes,
          'createdAt', ia.created_at
        )
        order by ia.applied_date desc
      )
      from crop_land.input_applications ia
      where ia.crop_id = v_crop_id
    ), '[]'::jsonb),
    'observations', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', co.id::text,
          'cropId', co.crop_id::text,
          'recordedBy', coalesce(co.recorded_by::text, ''),
          'observedDate', coalesce(co.observed_date, now()),
          'stageObserved', coalesce(co.stage_observed, ''),
          'imagePath', coalesce(co.image_path, ''),
          'leafDiscoloration', co.leaf_discoloration,
          'lesionCoveragePct', co.lesion_coverage_pct::float8,
          'canopyVigorPct', co.canopy_vigor_pct::float8,
          'issueType', coalesce(co.issue_type, 'none'),
          'severity', coalesce(co.severity, 'none'),
          'aiDetectionScore', coalesce(co.ai_detection_score::float8, 0),
          'recommendedAction', coalesce(co.recommended_action, ''),
          'notes', co.notes
        )
        order by co.observed_date desc
      )
      from crop_land.crop_observations co
      where co.crop_id = v_crop_id
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end
$$;

revoke all on function crop_land.can_read_plot_soil(uuid, uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function crop_land.can_record_plot_soil(uuid, uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function crop_land.max_safe_harvest_date(uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function crop_land.can_read_harvest_passport(uuid, uuid) from public, anon, authenticated, service_role, agritech_api;
revoke all on function crop_land.get_harvest_passport_bundle(uuid) from public, anon, authenticated, service_role, agritech_api;

grant execute on function crop_land.can_read_plot_soil(uuid, uuid) to agritech_runtime;
grant execute on function crop_land.can_record_plot_soil(uuid, uuid) to agritech_runtime;
grant execute on function crop_land.max_safe_harvest_date(uuid) to agritech_runtime;
grant execute on function crop_land.can_read_harvest_passport(uuid, uuid) to agritech_runtime;
grant execute on function crop_land.get_harvest_passport_bundle(uuid) to agritech_runtime;

-- 5. Column-scoped privileges (no DELETE, TRUNCATE, ALL, or immutable-FK UPDATE)
revoke all on table crop_land.agronomic_tasks, crop_land.soil_readings, crop_land.input_applications
  from public, anon, authenticated, agritech_runtime;

grant select (
  id, crop_id, created_by, task_type, title, description, due_date,
  status, auto_generated, completed_at, created_at, updated_at
) on crop_land.agronomic_tasks to agritech_runtime;

grant insert (
  id, crop_id, created_by, task_type, title, description, due_date,
  status, auto_generated, completed_at
) on crop_land.agronomic_tasks to agritech_runtime;

grant update (
  status, completed_at, updated_at
) on crop_land.agronomic_tasks to agritech_runtime;

grant select (
  id, land_id, recorded_by, ph_level, moisture_pct, npk_notes, recorded_at, created_at
) on crop_land.soil_readings to agritech_runtime;

grant insert (
  id, land_id, recorded_by, ph_level, moisture_pct, npk_notes, recorded_at
) on crop_land.soil_readings to agritech_runtime;

grant select (
  id, crop_id, recorded_by, input_type, product_name, quantity, unit,
  applied_date, pre_harvest_interval_days, safe_harvest_date, notes, created_at
) on crop_land.input_applications to agritech_runtime;

grant insert (
  id, crop_id, recorded_by, input_type, product_name, quantity, unit,
  applied_date, pre_harvest_interval_days, safe_harvest_date, notes
) on crop_land.input_applications to agritech_runtime;

-- 6. Row-Level Security Policies
create policy agritech_runtime_select_agronomic_tasks on crop_land.agronomic_tasks
  for select to agritech_runtime
  using (
    crop_land.can_read_crop(crop_id, crop_land.current_actor_uuid())
  );

create policy agritech_runtime_insert_agronomic_tasks on crop_land.agronomic_tasks
  for insert to agritech_runtime
  with check (
    created_by = crop_land.current_actor_uuid()
    and crop_land.current_actor_has_role(array['farmer'])
    and crop_land.is_crop_farmer(crop_id, crop_land.current_actor_uuid())
  );

create policy agritech_runtime_update_agronomic_tasks on crop_land.agronomic_tasks
  for update to agritech_runtime
  using (
    crop_land.current_actor_has_role(array['farmer'])
    and crop_land.is_crop_farmer(crop_id, crop_land.current_actor_uuid())
  )
  with check (
    crop_land.current_actor_has_role(array['farmer'])
    and crop_land.is_crop_farmer(crop_id, crop_land.current_actor_uuid())
  );

create policy agritech_runtime_select_soil_readings on crop_land.soil_readings
  for select to agritech_runtime
  using (
    crop_land.can_read_plot_soil(land_id, crop_land.current_actor_uuid())
  );

create policy agritech_runtime_insert_soil_readings on crop_land.soil_readings
  for insert to agritech_runtime
  with check (
    recorded_by = crop_land.current_actor_uuid()
    and crop_land.can_record_plot_soil(land_id, crop_land.current_actor_uuid())
  );

create policy agritech_runtime_select_input_applications on crop_land.input_applications
  for select to agritech_runtime
  using (
    crop_land.can_read_harvest_passport(crop_id, crop_land.current_actor_uuid())
  );

create policy agritech_runtime_insert_input_applications on crop_land.input_applications
  for insert to agritech_runtime
  with check (
    recorded_by = crop_land.current_actor_uuid()
    and crop_land.current_actor_has_role(array['farmer'])
    and crop_land.is_crop_farmer(crop_id, crop_land.current_actor_uuid())
  );

-- Strengthen harvests RLS for PHI enforcement and downstream batch passport verification
drop policy agritech_runtime_select_harvests on crop_land.harvests;
create policy agritech_runtime_select_harvests on crop_land.harvests
  for select to agritech_runtime
  using (
    crop_land.can_read_harvest_passport(crop_id, crop_land.current_actor_uuid())
  );

drop policy agritech_runtime_insert_harvests on crop_land.harvests;
create policy agritech_runtime_insert_harvests on crop_land.harvests
  for insert to agritech_runtime
  with check (
    recorded_by = crop_land.current_actor_uuid()
    and crop_land.current_actor_has_role(array['farmer'])
    and crop_land.is_crop_farmer(crop_id, crop_land.current_actor_uuid())
    and harvest_date >= coalesce(crop_land.max_safe_harvest_date(crop_id), harvest_date)
  );

commit;
