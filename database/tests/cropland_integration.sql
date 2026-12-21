-- DISPOSABLE / APPROVED TEST DATABASE ONLY.
-- Exercises crop_land RLS, actor isolation, officer conflict-of-interest barriers,
-- workflow constraints, and cross-module denial in one rolled-back transaction.
\set ON_ERROR_STOP on

begin;

do $$
declare
  v_owner uuid := 'c6000000-0000-4000-8000-000000000001';
  v_farmer uuid := 'c6000000-0000-4000-8000-000000000002';
  v_other_farmer uuid := 'c6000000-0000-4000-8000-000000000003';
  v_lr_officer uuid := 'c6000000-0000-4000-8000-000000000004';
  v_env_officer uuid := 'c6000000-0000-4000-8000-000000000005';
  v_agri_officer uuid := 'c6000000-0000-4000-8000-000000000006';
begin
  if exists (
    select 1 from identity.users
    where id in (v_owner, v_farmer, v_other_farmer, v_lr_officer, v_env_officer, v_agri_officer)
  ) then
    raise exception 'cropland integration fixture UUID collision detected';
  end if;

  insert into identity.users (id) values
    (v_owner), (v_farmer), (v_other_farmer), (v_lr_officer), (v_env_officer), (v_agri_officer);

  insert into identity.profiles (id, display_name, contact_no, account_type, status) values
    (v_owner, 'Fixture Landowner', '+94779000001', 'person', 'active'),
    (v_farmer, 'Fixture Farmer', '+94779000002', 'person', 'active'),
    (v_other_farmer, 'Other Farmer', '+94779000003', 'person', 'active'),
    (v_lr_officer, 'Fixture Land Registry Officer', '+94779000004', 'person', 'active'),
    (v_env_officer, 'Fixture Env Officer', '+94779000005', 'person', 'active'),
    (v_agri_officer, 'Fixture Agri Officer', '+94779000006', 'person', 'active');

  insert into identity.user_roles (user_id, role_code) values
    (v_owner, 'landowner'),
    (v_owner, 'land_registry_officer'),
    (v_farmer, 'farmer'),
    (v_other_farmer, 'farmer'),
    (v_lr_officer, 'land_registry_officer'),
    (v_env_officer, 'environmental_officer'),
    (v_agri_officer, 'agriculture_officer');

  insert into identity.farmer_profiles (user_id) values (v_farmer), (v_other_farmer);

  execute format('grant agritech_api to %I with set true, inherit false', current_user);
end
$$;

set local role agritech_api;

do $$
declare
  v_owner uuid := 'c6000000-0000-4000-8000-000000000001';
  v_farmer uuid := 'c6000000-0000-4000-8000-000000000002';
  v_other_farmer uuid := 'c6000000-0000-4000-8000-000000000003';
  v_lr_officer uuid := 'c6000000-0000-4000-8000-000000000004';
  v_env_officer uuid := 'c6000000-0000-4000-8000-000000000005';
  v_agri_officer uuid := 'c6000000-0000-4000-8000-000000000006';
  v_plot uuid := 'c6000000-0000-4000-8000-000000000101';
  v_agreement uuid := 'c6000000-0000-4000-8000-000000000201';
  v_plan uuid := 'c6000000-0000-4000-8000-000000000301';
  v_crop uuid := 'c6000000-0000-4000-8000-000000000401';
  v_visible integer;
begin
  -- Unauthenticated principal sees zero rows
  perform set_config('request.jwt.claim.sub', '', true);
  select count(*) into v_visible from crop_land.region_profiles;
  if v_visible <> 0 then
    raise exception 'unauthenticated principal unexpectedly read region_profiles';
  end if;

  -- Landowner registers a plot
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  insert into crop_land.land_plots (
    id, owner_id, region_id, title, parcel_reference, deed_reference, location_address,
    extent, extent_unit, soil_type, irrigation_source, description,
    ownership_status, suitability_status, verification_status, availability,
    lease_rate_lkr, min_lease_months, max_lease_months
  ) values (
    v_plot, v_owner, '11111111-1111-4111-8111-111111111101',
    'North Tank Block', 'ANP-TEST-01', 'LR-TEST-01', 'Mihintale, Anuradhapura',
    4.5, 'acres', 'clay', 'canal', 'Irrigated lowland block',
    'pending', 'pending', 'pending', false, 45000, 4, 24
  );

  -- Cannot publish an unverified plot
  begin
    update crop_land.land_plots set availability = true where id = v_plot;
    raise exception 'publishing an unverified plot unexpectedly succeeded';
  exception
    when check_violation then null;
  end;

  -- Unrelated farmer cannot see unpublished pending plot
  perform set_config('request.jwt.claim.sub', v_farmer::text, true);
  select count(*) into v_visible from crop_land.land_plots where id = v_plot;
  if v_visible <> 0 then
    raise exception 'farmer unexpectedly saw another user pending plot';
  end if;

  -- Land Registry Officer & Environmental Officer verify plot
  perform set_config('request.jwt.claim.sub', v_lr_officer::text, true);
  update crop_land.land_plots
  set ownership_status = 'verified',
      ownership_reviewed_by = v_lr_officer,
      ownership_reviewed_at = now(),
      verification_status = 'partially_verified'
  where id = v_plot;

  perform set_config('request.jwt.claim.sub', v_env_officer::text, true);
  update crop_land.land_plots
  set suitability_status = 'approved',
      suitability_reviewed_by = v_env_officer,
      suitability_reviewed_at = now(),
      verification_status = 'verified',
      verified_date = now()
  where id = v_plot;

  -- Owner publishes plot for leasing
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  update crop_land.land_plots set availability = true where id = v_plot;

  -- Farmer sees published plot and submits lease request
  perform set_config('request.jwt.claim.sub', v_farmer::text, true);
  insert into crop_land.land_agreements (
    id, land_id, farmer_id, agreement_type, lease_period, requested_extent, lease_months,
    start_date, end_date, proposed_crop, description, status, profit_share_percentage, fixed_amount
  ) values (
    v_agreement, v_plot, v_farmer, 'fixed_lease', interval '6 months', 3.0, 6,
    current_date, current_date + 180, 'Paddy', 'Maha cultivation lease', 'pending', 0, 120000
  );

  -- Other farmer cannot view v_farmer's lease agreement
  perform set_config('request.jwt.claim.sub', v_other_farmer::text, true);
  select count(*) into v_visible from crop_land.land_agreements where id = v_agreement;
  if v_visible <> 0 then
    raise exception 'cross-farmer lease agreement access was not filtered';
  end if;

  -- Landowner approves agreement
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  update crop_land.land_agreements
  set status = 'active', agreed_date = current_date, decided_at = now()
  where id = v_agreement;

  -- Farmer submits cultivation plan; Agri Officer approves; Farmer registers crop, observation, harvest
  perform set_config('request.jwt.claim.sub', v_farmer::text, true);
  insert into crop_land.cultivation_plans (
    id, land_id, farmer_id, agreement_id, title, season, crop_profile_id,
    selected_crop_name, selected_variety, ai_suggested_crop, ai_recommendation_score,
    planting_window, planting_start_date, planting_end_date, cultivable_extent,
    expected_yield, approval_status, revision_number
  ) values (
    v_plan, v_plot, v_farmer, v_agreement, 'Maha Bg 352 Plan', 'Maha',
    '22222222-2222-4222-8222-222222222201', 'Paddy', 'Bg 352', 'Paddy', 92,
    daterange(current_date, current_date + 14, '[]'), current_date, current_date + 14,
    3.0, 6600, 'submitted', 1
  );

  -- Cannot register crop before plan approval
  begin
    insert into crop_land.crops (
      id, plan_id, crop_profile_id, crop_name, variety, planted_extent,
      planted_date, days_to_harvest, expected_harvest_date, predicted_yield_kg, growth_stage
    ) values (
      v_crop, v_plan, '22222222-2222-4222-8222-222222222201', 'Paddy', 'Bg 352', 3.0,
      current_date, 105, current_date + 105, 6600, 'germination'
    );
    raise exception 'crop insert against unapproved plan unexpectedly succeeded';
  exception
    when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', v_agri_officer::text, true);
  update crop_land.cultivation_plans
  set approval_status = 'approved',
      approved_date = current_date,
      reviewed_by = v_agri_officer,
      reviewed_at = now(),
      officer_notes = 'Approved for Maha irrigated paddy.'
  where id = v_plan;

  perform set_config('request.jwt.claim.sub', v_farmer::text, true);
  insert into crop_land.crops (
    id, plan_id, crop_profile_id, crop_name, variety, planted_extent,
    planted_date, days_to_harvest, expected_harvest_date, predicted_yield_kg, growth_stage
  ) values (
    v_crop, v_plan, '22222222-2222-4222-8222-222222222201', 'Paddy', 'Bg 352', 3.0,
    current_date, 105, current_date + 105, 6600, 'vegetative'
  );

  insert into crop_land.crop_observations (
    crop_id, recorded_by, observed_date, stage_observed, image_path,
    leaf_discoloration, lesion_coverage_pct, canopy_vigor_pct,
    issue_type, severity, ai_detection_score, recommended_action
  ) values (
    v_crop, v_farmer, now(), 'vegetative', 'observations/test/leaf.jpg',
    'brown_spots', 18, 82, 'fungal_blight', 'moderate', 0.84, 'Improve field drainage and apply recommended fungicide.'
  );

  -- Migration 013: soil readings, seasonal tasks, input applications, and PHI harvest guard
  insert into crop_land.soil_readings (
    land_id, recorded_by, ph_level, moisture_pct, npk_notes, recorded_at
  ) values (
    v_plot, v_farmer, 6.3, 44.5, 'Balanced basal moisture and pH.', now()
  );

  insert into crop_land.agronomic_tasks (
    crop_id, created_by, task_type, title, description, due_date, status, auto_generated
  ) values (
    v_crop, v_farmer, 'fertilizer', 'First Urea Top Dressing', 'Apply split nitrogen dose.', current_date + 14, 'pending', true
  );

  update crop_land.agronomic_tasks
  set status = 'completed', completed_at = now(), updated_at = now()
  where crop_id = v_crop;

  perform set_config('request.jwt.claim.sub', v_other_farmer::text, true);
  select count(*) into v_visible from crop_land.agronomic_tasks where crop_id = v_crop;
  if v_visible <> 0 then
    raise exception 'cross-farmer agronomic task access was not filtered';
  end if;

  perform set_config('request.jwt.claim.sub', v_farmer::text, true);
  insert into crop_land.input_applications (
    crop_id, recorded_by, input_type, product_name, quantity, unit,
    applied_date, pre_harvest_interval_days, safe_harvest_date, notes
  ) values (
    v_crop, v_farmer, 'pesticide', 'Copper Oxychloride WP', 1.5, 'kg',
    current_date, 14, current_date + 14, 'Targeted foliar blight treatment.'
  );

  -- Harvest before safe_harvest_date (current_date + 14) must be blocked by RLS PHI check
  begin
    insert into crop_land.harvests (
      crop_id, recorded_by, batch_reference, predicted_qty, actual_qty,
      loss_qty, harvest_date, quality_grade, surplus_qty, harvest_status, unit
    ) values (
      v_crop, v_farmer, 'HRV-EARLY-PHI', 5808, 5900, 50, current_date + 5, 'A', 92, 'completed', 'kg'
    );
    raise exception 'harvest violating active PHI unexpectedly succeeded';
  exception
    when insufficient_privilege then null;
  end;

  -- Harvest on or after safe_harvest_date succeeds
  insert into crop_land.harvests (
    crop_id, recorded_by, batch_reference, predicted_qty, actual_qty,
    loss_qty, harvest_date, quality_grade, surplus_qty, harvest_status, unit
  ) values (
    v_crop, v_farmer, 'HRV-ANP-001', 5808, 5950, 90, current_date + 15, 'A', 142, 'completed', 'kg'
  );

  -- Unimplemented module schemas remain denied
  begin
    perform 1 from market.market_listings limit 1;
    raise exception 'access to market schema unexpectedly succeeded';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

rollback;
