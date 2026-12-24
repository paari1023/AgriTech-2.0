-- REVIEW ONLY: adds least-privilege governance tables, indexes, column grants,
-- and RLS policies for Task 2 (AGR-19) Field & Land Verification Portals:
--   1. agriculture_officer (farmer verifications, field inspections, government assistance)
--   2. land_registry_officer (land/deed verification history, ownership transfers & disputes)
--   3. Read-only verification history exposure to authorized agriculture_officer, bank_officer, and auditor roles
-- Do not apply to the shared Supabase database without explicit DBA/owner approval.
begin;

do $$
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'migration 017 must be reviewed/applied by an approved database administrator';
  end if;
  if to_regrole('agritech_runtime') is null then
    raise exception 'agritech_runtime must exist before migration 017 is applied';
  end if;
  if to_regclass('identity.profiles') is null
    or to_regclass('crop_land.land_plots') is null
    or to_regclass('crop_land.cultivation_plans') is null
    or to_regclass('governance.audit_logs') is null then
    raise exception 'baseline schema and cropland/governance objects must exist before migration 017';
  end if;
end
$$;

-- ============================================================================
-- 1. GOVERNANCE SCHEMA: Farmer Verifications (Agriculture Officer)
-- ============================================================================

create table if not exists governance.farmer_verifications (
  id uuid primary key default gen_random_uuid(),
  farmer_user_id uuid not null references identity.profiles(id),
  farmer_name text not null,
  nic_or_reg_no text not null default '',
  district text not null default '',
  division text not null default '',
  assigned_area text not null default '',
  document_type text not null default 'national_id',
  document_ref text not null default '',
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'verified', 'rejected', 'info_requested')),
  officer_notes text not null default '',
  reviewed_by uuid references identity.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gov_farmer_verifications_status_created
  on governance.farmer_verifications (verification_status, created_at desc);
create index if not exists idx_gov_farmer_verifications_district
  on governance.farmer_verifications (district);

alter table governance.farmer_verifications enable row level security;
alter table governance.farmer_verifications force row level security;

revoke all on table governance.farmer_verifications from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
grant select (
  id, farmer_user_id, farmer_name, nic_or_reg_no, district, division, assigned_area,
  document_type, document_ref, verification_status, officer_notes, reviewed_by,
  reviewed_at, created_at, updated_at
) on governance.farmer_verifications to agritech_runtime;
grant insert (
  farmer_user_id, farmer_name, nic_or_reg_no, district, division, assigned_area,
  document_type, document_ref, verification_status, officer_notes, reviewed_by, reviewed_at
) on governance.farmer_verifications to agritech_runtime;
grant update (
  district, division, assigned_area, verification_status, officer_notes, reviewed_by, reviewed_at, updated_at
) on governance.farmer_verifications to agritech_runtime;

drop policy if exists agri_officer_read_farmer_verifications on governance.farmer_verifications;
create policy agri_officer_read_farmer_verifications on governance.farmer_verifications
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['agriculture_officer', 'auditor']));

drop policy if exists agri_officer_insert_farmer_verifications on governance.farmer_verifications;
create policy agri_officer_insert_farmer_verifications on governance.farmer_verifications
  for insert to agritech_runtime
  with check (governance.current_actor_has_active_role(array['agriculture_officer']));

drop policy if exists agri_officer_update_farmer_verifications on governance.farmer_verifications;
create policy agri_officer_update_farmer_verifications on governance.farmer_verifications
  for update to agritech_runtime
  using (governance.current_actor_has_active_role(array['agriculture_officer']))
  with check (
    governance.current_actor_has_active_role(array['agriculture_officer'])
    and reviewed_by = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

-- ============================================================================
-- 2. GOVERNANCE SCHEMA: Field Inspections (Agriculture Officer)
-- ============================================================================

create table if not exists governance.field_inspections (
  id uuid primary key default gen_random_uuid(),
  plot_id uuid references crop_land.land_plots(id),
  cultivation_plan_id uuid references crop_land.cultivation_plans(id),
  farmer_user_id uuid references identity.profiles(id),
  plot_label text not null default '',
  district text not null default '',
  inspection_type text not null default 'cultivation_check'
    check (inspection_type in ('land_verification', 'cultivation_check', 'disease_followup', 'phi_compliance')),
  scheduled_date date not null,
  completed_at timestamptz,
  inspection_status text not null default 'scheduled'
    check (inspection_status in ('scheduled', 'completed', 'cancelled')),
  findings text not null default '',
  evidence_refs text[] not null default '{}',
  inspector_id uuid not null references identity.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gov_field_inspections_status_date
  on governance.field_inspections (inspection_status, scheduled_date asc);
create index if not exists idx_gov_field_inspections_district
  on governance.field_inspections (district);

alter table governance.field_inspections enable row level security;
alter table governance.field_inspections force row level security;

revoke all on table governance.field_inspections from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
grant select (
  id, plot_id, cultivation_plan_id, farmer_user_id, plot_label, district,
  inspection_type, scheduled_date, completed_at, inspection_status, findings,
  evidence_refs, inspector_id, created_at, updated_at
) on governance.field_inspections to agritech_runtime;
grant insert (
  plot_id, cultivation_plan_id, farmer_user_id, plot_label, district,
  inspection_type, scheduled_date, completed_at, inspection_status, findings,
  evidence_refs, inspector_id
) on governance.field_inspections to agritech_runtime;
grant update (
  scheduled_date, completed_at, inspection_status, findings, evidence_refs, updated_at
) on governance.field_inspections to agritech_runtime;

drop policy if exists agri_officer_read_field_inspections on governance.field_inspections;
create policy agri_officer_read_field_inspections on governance.field_inspections
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['agriculture_officer', 'auditor']));

drop policy if exists agri_officer_insert_field_inspections on governance.field_inspections;
create policy agri_officer_insert_field_inspections on governance.field_inspections
  for insert to agritech_runtime
  with check (
    governance.current_actor_has_active_role(array['agriculture_officer'])
    and inspector_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

drop policy if exists agri_officer_update_field_inspections on governance.field_inspections;
create policy agri_officer_update_field_inspections on governance.field_inspections
  for update to agritech_runtime
  using (governance.current_actor_has_active_role(array['agriculture_officer']))
  with check (governance.current_actor_has_active_role(array['agriculture_officer']));

-- ============================================================================
-- 3. GOVERNANCE SCHEMA: Government Assistance Requests (Agriculture Officer)
-- ============================================================================

create table if not exists governance.assistance_requests (
  id uuid primary key default gen_random_uuid(),
  farmer_user_id uuid not null references identity.profiles(id),
  farmer_name text not null,
  district text not null default '',
  assistance_type text not null
    check (assistance_type in ('fertilizer', 'seeds', 'subsidy', 'extension_support')),
  crop_type text not null default '',
  requested_qty numeric(12,2) not null default 0 check (requested_qty >= 0),
  unit text not null default 'kg',
  estimated_value_lkr numeric(14,2) not null default 0 check (estimated_value_lkr >= 0),
  request_status text not null default 'pending'
    check (request_status in ('pending', 'approved', 'disbursed', 'rejected')),
  justification text not null default '',
  decision_notes text not null default '',
  reviewed_by uuid references identity.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gov_assistance_requests_status_created
  on governance.assistance_requests (request_status, created_at desc);
create index if not exists idx_gov_assistance_requests_district
  on governance.assistance_requests (district);

alter table governance.assistance_requests enable row level security;
alter table governance.assistance_requests force row level security;

revoke all on table governance.assistance_requests from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
grant select (
  id, farmer_user_id, farmer_name, district, assistance_type, crop_type,
  requested_qty, unit, estimated_value_lkr, request_status, justification,
  decision_notes, reviewed_by, reviewed_at, created_at, updated_at
) on governance.assistance_requests to agritech_runtime;
grant insert (
  farmer_user_id, farmer_name, district, assistance_type, crop_type,
  requested_qty, unit, estimated_value_lkr, request_status, justification
) on governance.assistance_requests to agritech_runtime;
grant update (
  request_status, decision_notes, reviewed_by, reviewed_at, updated_at
) on governance.assistance_requests to agritech_runtime;

drop policy if exists agri_officer_read_assistance_requests on governance.assistance_requests;
create policy agri_officer_read_assistance_requests on governance.assistance_requests
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array['agriculture_officer', 'auditor']));

drop policy if exists agri_officer_insert_assistance_requests on governance.assistance_requests;
create policy agri_officer_insert_assistance_requests on governance.assistance_requests
  for insert to agritech_runtime
  with check (governance.current_actor_has_active_role(array['agriculture_officer']));

drop policy if exists agri_officer_update_assistance_requests on governance.assistance_requests;
create policy agri_officer_update_assistance_requests on governance.assistance_requests
  for update to agritech_runtime
  using (governance.current_actor_has_active_role(array['agriculture_officer']))
  with check (
    governance.current_actor_has_active_role(array['agriculture_officer'])
    and reviewed_by = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

-- ============================================================================
-- 4. GOVERNANCE SCHEMA: Land Verification History (Land Registry Officer,
--    read-only exposure to Agriculture Officer, Bank Officer, and Auditor)
-- ============================================================================

create table if not exists governance.land_verification_history (
  id uuid primary key default gen_random_uuid(),
  plot_id uuid not null references crop_land.land_plots(id),
  plot_label text not null default '',
  owner_user_id uuid references identity.profiles(id),
  owner_name text not null default '',
  district text not null default '',
  deed_number text not null default '',
  extent_acres numeric(10,2) not null default 0 check (extent_acres >= 0),
  boundary_verified boolean not null default false,
  decision_status text not null
    check (decision_status in ('pending', 'verified', 'rejected', 'info_requested')),
  registry_reference text not null default '',
  officer_notes text not null default '',
  verified_by uuid references identity.profiles(id),
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_gov_land_verification_history_plot_time
  on governance.land_verification_history (plot_id, verified_at desc);
create index if not exists idx_gov_land_verification_history_status
  on governance.land_verification_history (decision_status, verified_at desc);

alter table governance.land_verification_history enable row level security;
alter table governance.land_verification_history force row level security;

revoke all on table governance.land_verification_history from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
grant select (
  id, plot_id, plot_label, owner_user_id, owner_name, district, deed_number,
  extent_acres, boundary_verified, decision_status, registry_reference,
  officer_notes, verified_by, verified_at, created_at
) on governance.land_verification_history to agritech_runtime;
grant insert (
  plot_id, plot_label, owner_user_id, owner_name, district, deed_number,
  extent_acres, boundary_verified, decision_status, registry_reference,
  officer_notes, verified_by, verified_at
) on governance.land_verification_history to agritech_runtime;

drop policy if exists land_verification_history_read on governance.land_verification_history;
create policy land_verification_history_read on governance.land_verification_history
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array[
    'land_registry_officer', 'agriculture_officer', 'bank_officer', 'auditor'
  ]));

drop policy if exists land_registry_insert_verification_history on governance.land_verification_history;
create policy land_registry_insert_verification_history on governance.land_verification_history
  for insert to agritech_runtime
  with check (
    governance.current_actor_has_active_role(array['land_registry_officer'])
    and verified_by = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

-- ============================================================================
-- 5. GOVERNANCE SCHEMA: Land Ownership Transfers & Disputes (Land Registry)
-- ============================================================================

create table if not exists governance.land_ownership_transfers (
  id uuid primary key default gen_random_uuid(),
  plot_id uuid not null references crop_land.land_plots(id),
  plot_label text not null default '',
  deed_number text not null default '',
  district text not null default '',
  from_owner_name text not null,
  to_owner_name text not null,
  transfer_type text not null default 'sale'
    check (transfer_type in ('sale', 'inheritance', 'lease_assignment', 'partition')),
  transfer_status text not null default 'pending'
    check (transfer_status in ('pending', 'approved', 'rejected', 'info_requested')),
  dispute_flag boolean not null default false,
  dispute_summary text not null default '',
  officer_notes text not null default '',
  reviewed_by uuid references identity.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gov_land_transfers_status_created
  on governance.land_ownership_transfers (transfer_status, created_at desc);
create index if not exists idx_gov_land_transfers_plot
  on governance.land_ownership_transfers (plot_id);

alter table governance.land_ownership_transfers enable row level security;
alter table governance.land_ownership_transfers force row level security;

revoke all on table governance.land_ownership_transfers from public, anon, authenticated, service_role, agritech_runtime, agritech_api;
grant select (
  id, plot_id, plot_label, deed_number, district, from_owner_name, to_owner_name,
  transfer_type, transfer_status, dispute_flag, dispute_summary, officer_notes,
  reviewed_by, reviewed_at, created_at, updated_at
) on governance.land_ownership_transfers to agritech_runtime;
grant insert (
  plot_id, plot_label, deed_number, district, from_owner_name, to_owner_name,
  transfer_type, transfer_status, dispute_flag, dispute_summary, officer_notes
) on governance.land_ownership_transfers to agritech_runtime;
grant update (
  transfer_status, dispute_flag, dispute_summary, officer_notes, reviewed_by, reviewed_at, updated_at
) on governance.land_ownership_transfers to agritech_runtime;

drop policy if exists land_transfers_read on governance.land_ownership_transfers;
create policy land_transfers_read on governance.land_ownership_transfers
  for select to agritech_runtime
  using (governance.current_actor_has_active_role(array[
    'land_registry_officer', 'agriculture_officer', 'bank_officer', 'auditor'
  ]));

drop policy if exists land_registry_insert_transfers on governance.land_ownership_transfers;
create policy land_registry_insert_transfers on governance.land_ownership_transfers
  for insert to agritech_runtime
  with check (governance.current_actor_has_active_role(array['land_registry_officer']));

drop policy if exists land_registry_update_transfers on governance.land_ownership_transfers;
create policy land_registry_update_transfers on governance.land_ownership_transfers
  for update to agritech_runtime
  using (governance.current_actor_has_active_role(array['land_registry_officer']))
  with check (
    governance.current_actor_has_active_role(array['land_registry_officer'])
    and reviewed_by = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
  );

commit;
