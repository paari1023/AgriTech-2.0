-- LOCAL / STAGING TEST SEED ONLY for Task 3 (AGR-20):
-- Inserts sample rows for Environmental Officer & Bank Officer portals.
-- Prerequisites: Migration 018_environmental_and_bank_portals.sql must be applied.
-- Do NOT run against production or shared databases without DBA approval.

begin;

do $$
declare
  v_officer_id uuid;
  v_farmer_id uuid;
  v_plot_1 uuid;
  v_plan_id uuid;
  v_app_1 uuid;
  v_app_2 uuid;
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'seed 018 must be run by an approved database administrator on a local/test database';
  end if;

  select id into v_officer_id from identity.profiles order by created_at asc limit 1;
  select id into v_farmer_id from identity.profiles order by created_at desc limit 1;
  select id into v_plot_1 from crop_land.land_plots order by created_at asc limit 1;

  if v_officer_id is null or v_farmer_id is null then
    raise notice 'Skipping seed 018: no identity.profiles rows found.';
    return;
  end if;

  -- 1. Environmental Permits
  if not exists (select 1 from governance.environmental_permits where permit_reference = 'ENV-PRM-2026-001') then
    insert into governance.environmental_permits (
      plot_id, applicant_user_id, applicant_name, plot_label, district, permit_type,
      permit_reference, permit_status, conditions_summary, officer_notes
    ) values
      (v_plot_1, v_farmer_id, 'Kamal Bandara', 'North Paddy Block A-12', 'Anuradhapura', 'water_extraction', 'ENV-PRM-2026-001', 'pending', 'Seasonal canal draw limited to 12,000 L/day.', ''),
      (v_plot_1, v_farmer_id, 'Nadeesha Kumari', 'Minneriya Highland Plot 07', 'Polonnaruwa', 'agrochemical_use', 'ENV-PRM-2026-002', 'approved', 'Approved for registered Class III inputs with 14-day PHI.', 'Buffer zone distance verified.');
  end if;

  -- 2. Environmental Inspections
  if not exists (select 1 from governance.environmental_inspections where plot_label = 'North Paddy Block A-12') then
    insert into governance.environmental_inspections (
      plot_id, plot_label, district, inspection_scope, scheduled_date,
      inspection_status, compliance_outcome, findings, inspector_id
    ) values
      (v_plot_1, 'North Paddy Block A-12', 'Anuradhapura', 'water_quality', current_date + 3, 'scheduled', 'pending', 'Scheduled irrigation runoff nitrate sampling.', v_officer_id),
      (v_plot_1, 'Minneriya Highland Plot 07', 'Polonnaruwa', 'chemical_compliance', current_date - 4, 'completed', 'compliant', 'Storage shed locked; zero banned pesticide residue detected.', v_officer_id);
  end if;

  -- 3. Water / Soil / Chemical Monitoring Logs
  if not exists (select 1 from governance.environmental_monitoring_logs where parameter_name = 'Nitrate Concentration') then
    insert into governance.environmental_monitoring_logs (
      plot_id, plot_label, district, metric_category, parameter_name,
      measured_value, unit, threshold_limit, compliance_status, notes, recorded_by
    ) values
      (v_plot_1, 'North Paddy Block A-12', 'Anuradhapura', 'water', 'Nitrate Concentration', 38.5, 'mg/L', 50.0, 'compliant', 'Within safe irrigation runoff limit.', v_officer_id),
      (v_plot_1, 'Minneriya Highland Plot 07', 'Polonnaruwa', 'soil', 'Soil pH', 5.2, 'pH', 5.5, 'warning', 'Slightly acidic; lime amendment advised.', v_officer_id),
      (v_plot_1, 'Nikaweratiya Maize Lot 03', 'Kurunegala', 'chemical', 'Organophosphate Residue', 0.18, 'mg/kg', 0.10, 'exceeded', 'Exceeded MRL threshold; remediation inspection triggered.', v_officer_id);
  end if;

  -- 4. Environmental Violations & Complaints
  if not exists (select 1 from governance.environmental_violations where summary like 'Unpermitted boundary brush clearing%') then
    insert into governance.environmental_violations (
      plot_id, plot_label, district, violation_category, is_complaint, severity,
      investigation_status, summary, resolution_notes, assigned_officer_id
    ) values
      (v_plot_1, 'Nikaweratiya Maize Lot 03', 'Kurunegala', 'land_clearing', false, 'high', 'investigating', 'Unpermitted boundary brush clearing adjacent to seasonal stream reserve.', 'Site survey ordered.', v_officer_id),
      (v_plot_1, 'North Paddy Block A-12', 'Anuradhapura', 'public_complaint', true, 'medium', 'open', 'Downstream farmer reported agrochemical container disposal near canal.', '', v_officer_id);
  end if;

  -- 5. Bank Financial Products Catalog
  select id into v_plan_id from governance.financial_plans where plan_name = 'Maha Season Paddy Credit' limit 1;
  if v_plan_id is null then
    insert into governance.financial_plans (
      provider_id, plan_name, plan_type, interest_rate, max_amount, tenure_months,
      description, eligibility_criteria, is_active
    ) values (
      v_officer_id, 'Maha Season Paddy Credit', 'seasonal_crop_loan', 8.5, 1500000, 12,
      'Working capital credit for certified paddy seed, fertilizer, and harvesting.',
      'Verified farmer identity and Land Registry verified plot or active lease.',
      true
    ) returning id into v_plan_id;

    insert into governance.financial_plans (
      provider_id, plan_name, plan_type, interest_rate, max_amount, tenure_months,
      description, eligibility_criteria, is_active
    ) values (
      v_officer_id, 'Drip Irrigation Equipment Finance', 'equipment_lease', 7.25, 3000000, 36,
      'Long-term financing for solar pumps and micro-irrigation systems.',
      'Minimum 2 acres verified land and active cultivation plan.',
      true
    );
  end if;

  -- 6. Loan Applications + Consent-Gated Data Access
  if not exists (select 1 from governance.finance_applications where purpose = 'Maha season paddy seed and urea financing') then
    insert into governance.finance_applications (
      user_id, plan_id, applicant_name, district, purpose, amount, status,
      documents_verified, disbursed_amount, repayment_status, repaid_amount, officer_notes
    ) values (
      v_farmer_id, v_plan_id, 'Kamal Bandara', 'Anuradhapura',
      'Maha season paddy seed and urea financing', 450000, 'pending',
      false, 0, 'not_started', 0, ''
    ) returning id into v_app_1;

    insert into governance.finance_applications (
      user_id, plan_id, applicant_name, district, purpose, amount, status,
      documents_verified, disbursed_amount, disbursed_at, repayment_status, repaid_amount, officer_notes, reviewed_by
    ) values (
      v_farmer_id, v_plan_id, 'Nadeesha Kumari', 'Polonnaruwa',
      'Harvest mechanization and storage credit', 780000, 'disbursed',
      true, 780000, now() - interval '15 days', 'current', 195000, 'Verified deed and active consent on file.', v_officer_id
    ) returning id into v_app_2;

    -- Active consent for v_app_1 and v_app_2 (so Bank Officer can view consent-gated dossier)
    insert into governance.data_access_consents (user_id, recipient_id, application_id, scope)
    values
      (v_farmer_id, v_officer_id, v_app_1, 'farmer_profile,land_verification,harvest_history'),
      (v_farmer_id, v_officer_id, v_app_2, 'farmer_profile,land_verification,harvest_history');
  end if;
end
$$;

commit;
