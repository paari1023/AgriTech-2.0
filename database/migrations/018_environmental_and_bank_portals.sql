-- REVIEW ONLY: adds least-privilege governance tables, additive columns, indexes,
-- column grants, and RLS policies for Task 3 (AGR-20) Compliance & Financing Portals:
--   1. environmental_officer (permits, inspections, water/soil/chemical monitoring, violations & complaints)
--   2. bank_officer (financial products catalog, consent-gated loan processing, disbursement/repayment,
--      and AI Credit Assessment decision-support records)
--   3. Read-only assurance access for auditor
-- Do not apply to the shared Supabase database without explicit DBA/owner approval.
begin;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 018 must be reviewed/applied by an approved database administrator';
  end if;
  if to_regrole('agritech_runtime') is null then
    raise exception 'agritech_runtime must exist before migration 018 is applied';
  end if;
  if to_regclass('identity.profiles') is null
    or to_regclass('crop_land.land_plots') is null
    or to_regclass('governance.financial_plans') is null
    or to_regclass('governance.credit_assessments') is null
    or to_regclass('governance.finance_applications') is null
    or to_regclass('governance.data_access_consents') is null
    or to_regclass('governance.audit_logs') is null then
    raise exception 'baseline schema and governance objects must exist before migration 018';
  end if;
end
$$;

-- ============================================================================
-- 1. ENVIRONMENTAL OFFICER TABLES (governance schema)
-- ============================================================================

create table if not exists governance.environmental_permits (
  id uuid primary key default gen_random_uuid(),
  plot_id uuid references crop_land.land_plots(id),
  applicant_user_id uuid references identity.profiles(id),
  applicant_name text not null,
  plot_label text not null default '',
  district text not null default '',
  permit_type text not null default 'cultivation_clearance'
    check (permit_type in ('cultivation_clearance', 'water_extraction', 'agrochemical_use', 'land_clearing')),
  permit_reference text not null default '',
  permit_status text not null default 'pending'
    check (permit_status in ('pending', 'approved', 'rejected', 'info_requested')),
  conditions_summary text not null default '',
  officer_notes text not null default '',
  reviewed_by uuid references identity.profiles(id),
  reviewed_at timestamptz,
  valid_until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gov_env_permits_status_created
  on governance.environmental_permits (permit_status, created_at desc);
create index if not exists idx_gov_env_permits_district
  on governance.environmental_permits (district);

alter table governance.environmental_permits enable row level security;
alter table governance.environmental_permits force row level security;

revoke all on table governance.environmental_permits from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
grant select (
  id, plot_id, applicant_user_id, applicant_name, plot_label, district, permit_type,
  permit_reference, permit_status, conditions_summary, officer_notes, reviewed_by,
  reviewed_at, valid_until, created_at, updated_at
) on governance.environmental_permits to agritech_runtime;
grant insert (
  plot_id, applicant_user_id, applicant_name, plot_label, district, permit_type,
  permit_reference, permit_status, conditions_summary, officer_notes, reviewed_by,
  reviewed_at, valid_until
) on governance.environmental_permits to agritech_runtime;
grant update (
  permit_status, conditions_summary, officer_notes, reviewed_by, reviewed_at, valid_until, updated_at
) on governance.environmental_permits to agritech_runtime;

drop policy if exists env_officer_read_permits on governance.environmental_permits;
create policy env_officer_read_permits on governance.environmental_permits
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['environmental_officer', 'auditor']));

drop policy if exists env_officer_insert_permits on governance.environmental_permits;
create policy env_officer_insert_permits on governance.environmental_permits
  for insert to agritech_runtime
  with check (governance.current_actor_has_active_role(array['environmental_officer']));

drop policy if exists env_officer_update_permits on governance.environmental_permits;
create policy env_officer_update_permits on governance.environmental_permits
  for update to agritech_runtime
  using (governance.current_actor_has_active_role(array['environmental_officer']))
  with check (
    governance.current_actor_has_active_role(array['environmental_officer'])
    and reviewed_by = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

create table if not exists governance.environmental_inspections (
  id uuid primary key default gen_random_uuid(),
  plot_id uuid references crop_land.land_plots(id),
  plot_label text not null,
  district text not null,
  inspection_scope text not null default 'chemical_compliance'
    check (inspection_scope in ('chemical_compliance', 'water_quality', 'soil_health', 'protected_buffer', 'waste_audit')),
  scheduled_date date not null,
  completed_at timestamptz,
  inspection_status text not null default 'scheduled'
    check (inspection_status in ('scheduled', 'completed', 'cancelled')),
  compliance_outcome text not null default 'pending'
    check (compliance_outcome in ('pending', 'compliant', 'action_required', 'non_compliant')),
  findings text not null default '',
  inspector_id uuid not null references identity.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gov_env_inspections_status_date
  on governance.environmental_inspections (inspection_status, scheduled_date asc);

alter table governance.environmental_inspections enable row level security;
alter table governance.environmental_inspections force row level security;

revoke all on table governance.environmental_inspections from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
grant select (
  id, plot_id, plot_label, district, inspection_scope, scheduled_date, completed_at,
  inspection_status, compliance_outcome, findings, inspector_id, created_at, updated_at
) on governance.environmental_inspections to agritech_runtime;
grant insert (
  plot_id, plot_label, district, inspection_scope, scheduled_date, completed_at,
  inspection_status, compliance_outcome, findings, inspector_id
) on governance.environmental_inspections to agritech_runtime;
grant update (
  scheduled_date, completed_at, inspection_status, compliance_outcome, findings, updated_at
) on governance.environmental_inspections to agritech_runtime;

drop policy if exists env_officer_read_inspections on governance.environmental_inspections;
create policy env_officer_read_inspections on governance.environmental_inspections
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['environmental_officer', 'auditor']));

drop policy if exists env_officer_insert_inspections on governance.environmental_inspections;
create policy env_officer_insert_inspections on governance.environmental_inspections
  for insert to agritech_runtime
  with check (
    governance.current_actor_has_active_role(array['environmental_officer'])
    and inspector_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

drop policy if exists env_officer_update_inspections on governance.environmental_inspections;
create policy env_officer_update_inspections on governance.environmental_inspections
  for update to agritech_runtime
  using (governance.current_actor_has_active_role(array['environmental_officer']))
  with check (governance.current_actor_has_active_role(array['environmental_officer']));

create table if not exists governance.environmental_monitoring_logs (
  id uuid primary key default gen_random_uuid(),
  plot_id uuid references crop_land.land_plots(id),
  plot_label text not null,
  district text not null,
  metric_category text not null
    check (metric_category in ('water', 'soil', 'chemical')),
  parameter_name text not null,
  measured_value numeric(12,3) not null,
  unit text not null default '',
  threshold_limit numeric(12,3) not null default 0,
  compliance_status text not null default 'compliant'
    check (compliance_status in ('compliant', 'warning', 'exceeded')),
  notes text not null default '',
  recorded_by uuid not null references identity.profiles(id),
  recorded_at timestamptz not null default now()
);

create index if not exists idx_gov_env_monitoring_cat_time
  on governance.environmental_monitoring_logs (metric_category, recorded_at desc);

alter table governance.environmental_monitoring_logs enable row level security;
alter table governance.environmental_monitoring_logs force row level security;

revoke all on table governance.environmental_monitoring_logs from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
grant select (
  id, plot_id, plot_label, district, metric_category, parameter_name, measured_value,
  unit, threshold_limit, compliance_status, notes, recorded_by, recorded_at
) on governance.environmental_monitoring_logs to agritech_runtime;
grant insert (
  plot_id, plot_label, district, metric_category, parameter_name, measured_value,
  unit, threshold_limit, compliance_status, notes, recorded_by
) on governance.environmental_monitoring_logs to agritech_runtime;

drop policy if exists env_officer_read_monitoring on governance.environmental_monitoring_logs;
create policy env_officer_read_monitoring on governance.environmental_monitoring_logs
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['environmental_officer', 'auditor']));

drop policy if exists env_officer_insert_monitoring on governance.environmental_monitoring_logs;
create policy env_officer_insert_monitoring on governance.environmental_monitoring_logs
  for insert to agritech_runtime
  with check (
    governance.current_actor_has_active_role(array['environmental_officer'])
    and recorded_by = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

create table if not exists governance.environmental_violations (
  id uuid primary key default gen_random_uuid(),
  plot_id uuid references crop_land.land_plots(id),
  plot_label text not null default '',
  district text not null,
  violation_category text not null
    check (violation_category in ('land_clearing', 'waste_disposal', 'protected_area', 'chemical_runoff', 'public_complaint')),
  is_complaint boolean not null default false,
  severity text not null default 'medium'
    check (severity in ('low', 'medium', 'high', 'critical')),
  investigation_status text not null default 'open'
    check (investigation_status in ('open', 'investigating', 'remediation_ordered', 'resolved', 'dismissed')),
  summary text not null,
  resolution_notes text not null default '',
  assigned_officer_id uuid references identity.profiles(id),
  reported_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gov_env_violations_status_reported
  on governance.environmental_violations (investigation_status, reported_at desc);

alter table governance.environmental_violations enable row level security;
alter table governance.environmental_violations force row level security;

revoke all on table governance.environmental_violations from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
grant select (
  id, plot_id, plot_label, district, violation_category, is_complaint, severity,
  investigation_status, summary, resolution_notes, assigned_officer_id, reported_at, updated_at
) on governance.environmental_violations to agritech_runtime;
grant insert (
  plot_id, plot_label, district, violation_category, is_complaint, severity,
  investigation_status, summary, resolution_notes, assigned_officer_id
) on governance.environmental_violations to agritech_runtime;
grant update (
  severity, investigation_status, resolution_notes, assigned_officer_id, updated_at
) on governance.environmental_violations to agritech_runtime;

drop policy if exists env_officer_read_violations on governance.environmental_violations;
create policy env_officer_read_violations on governance.environmental_violations
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['environmental_officer', 'auditor']));

drop policy if exists env_officer_insert_violations on governance.environmental_violations;
create policy env_officer_insert_violations on governance.environmental_violations
  for insert to agritech_runtime
  with check (governance.current_actor_has_active_role(array['environmental_officer']));

drop policy if exists env_officer_update_violations on governance.environmental_violations;
create policy env_officer_update_violations on governance.environmental_violations
  for update to agritech_runtime
  using (governance.current_actor_has_active_role(array['environmental_officer']))
  with check (governance.current_actor_has_active_role(array['environmental_officer']));

-- ============================================================================
-- 2. BANK OFFICER EXTENSIONS ON EXISTING GOVERNANCE FINANCING TABLES
-- ============================================================================

alter table governance.financial_plans
  add column if not exists plan_name text not null default '',
  add column if not exists description text not null default '',
  add column if not exists eligibility_criteria text not null default '',
  add column if not exists is_active boolean not null default true,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table governance.finance_applications
  add column if not exists applicant_name text not null default '',
  add column if not exists district text not null default '',
  add column if not exists purpose text not null default '',
  add column if not exists documents_verified boolean not null default false,
  add column if not exists disbursed_amount numeric(14,2) not null default 0 check (disbursed_amount >= 0),
  add column if not exists disbursed_at timestamptz,
  add column if not exists repayment_status text not null default 'not_started'
    check (repayment_status in ('not_started', 'current', 'overdue', 'repaid', 'defaulted')),
  add column if not exists repaid_amount numeric(14,2) not null default 0 check (repaid_amount >= 0),
  add column if not exists officer_notes text not null default '',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table governance.financial_plans force row level security;
alter table governance.credit_assessments force row level security;
alter table governance.finance_applications force row level security;
alter table governance.data_access_consents force row level security;

revoke all on table governance.financial_plans from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
grant select (
  id, provider_id, plan_name, plan_type, interest_rate, max_amount, tenure_months,
  description, eligibility_criteria, is_active, created_at, updated_at
) on governance.financial_plans to agritech_runtime;
grant insert (
  provider_id, plan_name, plan_type, interest_rate, max_amount, tenure_months,
  description, eligibility_criteria, is_active
) on governance.financial_plans to agritech_runtime;
grant update (
  plan_name, plan_type, interest_rate, max_amount, tenure_months,
  description, eligibility_criteria, is_active, updated_at
) on governance.financial_plans to agritech_runtime;

drop policy if exists bank_officer_read_financial_plans on governance.financial_plans;
create policy bank_officer_read_financial_plans on governance.financial_plans
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['bank_officer', 'auditor']));

drop policy if exists bank_officer_insert_financial_plans on governance.financial_plans;
create policy bank_officer_insert_financial_plans on governance.financial_plans
  for insert to agritech_runtime
  with check (
    governance.current_actor_has_active_role(array['bank_officer'])
    and provider_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

drop policy if exists bank_officer_update_financial_plans on governance.financial_plans;
create policy bank_officer_update_financial_plans on governance.financial_plans
  for update to agritech_runtime
  using (governance.current_actor_has_active_role(array['bank_officer']))
  with check (governance.current_actor_has_active_role(array['bank_officer']));

revoke all on table governance.credit_assessments from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
grant select (id, user_id, score_value, score_band, computed_date, basis_summary)
  on governance.credit_assessments to agritech_runtime;
grant insert (user_id, score_value, score_band, computed_date, basis_summary)
  on governance.credit_assessments to agritech_runtime;

drop policy if exists bank_officer_read_credit_assessments on governance.credit_assessments;
create policy bank_officer_read_credit_assessments on governance.credit_assessments
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['bank_officer', 'auditor']));

drop policy if exists bank_officer_insert_credit_assessments on governance.credit_assessments;
create policy bank_officer_insert_credit_assessments on governance.credit_assessments
  for insert to agritech_runtime
  with check (governance.current_actor_has_active_role(array['bank_officer']));

revoke all on table governance.finance_applications from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
grant select (
  id, user_id, plan_id, assessment_id, applicant_name, district, purpose, amount, status,
  documents_verified, disbursed_amount, disbursed_at, repayment_status, repaid_amount,
  officer_notes, reviewed_by, created_at, updated_at
) on governance.finance_applications to agritech_runtime;
grant update (
  assessment_id, status, documents_verified, disbursed_amount, disbursed_at,
  repayment_status, repaid_amount, officer_notes, reviewed_by, updated_at
) on governance.finance_applications to agritech_runtime;

drop policy if exists bank_officer_read_finance_applications on governance.finance_applications;
create policy bank_officer_read_finance_applications on governance.finance_applications
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['bank_officer', 'auditor']));

drop policy if exists bank_officer_update_finance_applications on governance.finance_applications;
create policy bank_officer_update_finance_applications on governance.finance_applications
  for update to agritech_runtime
  using (governance.current_actor_has_active_role(array['bank_officer']))
  with check (
    governance.current_actor_has_active_role(array['bank_officer'])
    and reviewed_by = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

revoke all on table governance.data_access_consents from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
grant select (id, user_id, recipient_id, application_id, scope, granted_at, revoked_at)
  on governance.data_access_consents to agritech_runtime;

drop policy if exists bank_officer_read_consents on governance.data_access_consents;
create policy bank_officer_read_consents on governance.data_access_consents
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['bank_officer', 'auditor']));

commit;
