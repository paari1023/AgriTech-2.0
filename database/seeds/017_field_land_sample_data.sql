-- LOCAL / STAGING TEST SEED ONLY for Task 2 (AGR-19):
-- Inserts realistic sample rows for:
--   1. governance.farmer_verifications
--   2. governance.field_inspections
--   3. governance.assistance_requests
--   4. governance.land_verification_history
--   5. governance.land_ownership_transfers
--
-- Prerequisites:
--   - Migration 017_agri_and_land_registry_portals.sql must already be applied.
--   - At least one row in identity.profiles and crop_land.land_plots must exist.
-- Do NOT run against production or shared databases without DBA approval.

begin;

do $$
declare
  v_officer_id uuid;
  v_farmer_id uuid;
  v_plot_1 uuid;
  v_plot_2 uuid;
begin
  if current_user in ('agritech_runtime', 'agritech_api', 'anon', 'authenticated', 'service_role') then
    raise exception 'seed 017 must be run by an approved database administrator on a local/test database';
  end if;

  select id into v_officer_id from identity.profiles order by created_at asc limit 1;
  select id into v_farmer_id from identity.profiles order by created_at desc limit 1;
  select id into v_plot_1 from crop_land.land_plots order by created_at asc limit 1;
  select id into v_plot_2 from crop_land.land_plots order by created_at desc limit 1;

  if v_officer_id is null or v_farmer_id is null then
    raise notice 'Skipping seed 017: no identity.profiles rows found.';
    return;
  end if;

  -- 1. Farmer Verifications (Agriculture Officer)
  if not exists (select 1 from governance.farmer_verifications where nic_or_reg_no = '198812345678') then
    insert into governance.farmer_verifications (
      farmer_user_id, farmer_name, nic_or_reg_no, district, division, assigned_area,
      document_type, document_ref, verification_status, officer_notes
    ) values
      (v_farmer_id, 'Kamal Bandara', '198812345678', 'Anuradhapura', 'Mihintale', 'Block B - Irrigation Zone', 'national_id', 'NIC-ANR-88123', 'pending', 'Awaiting Grama Niladhari residency confirmation.'),
      (v_farmer_id, 'Nadeesha Kumari', '199245678901', 'Polonnaruwa', 'Hingurakgoda', 'Unit 04 - Minneriya', 'farmer_registry_card', 'FRC-PL-4410', 'verified', 'Identity and cultivation registry verified.'),
      (v_farmer_id, 'Ruwan Dissanayake', '197934512345', 'Kurunegala', 'Nikaweratiya', 'Block A - Maha', 'national_id', 'NIC-KUR-79345', 'info_requested', 'Clearer copy of land lease consent required.');
  end if;

  -- 2. Field Inspections (Agriculture Officer)
  if not exists (select 1 from governance.field_inspections where plot_label = 'North Paddy Block A-12') then
    insert into governance.field_inspections (
      plot_id, farmer_user_id, plot_label, district, inspection_type,
      scheduled_date, inspection_status, findings, evidence_refs, inspector_id
    ) values
      (v_plot_1, v_farmer_id, 'North Paddy Block A-12', 'Anuradhapura', 'disease_followup', current_date + 2, 'scheduled', 'Follow-up on early leaf blight alerts reported in Maha crop.', array['photo-anr-001.jpg', 'gps-8.3114-80.4037'], v_officer_id),
      (v_plot_2, v_farmer_id, 'Minneriya Highland Plot 07', 'Polonnaruwa', 'cultivation_check', current_date - 3, 'completed', 'Crop canopy uniform; PHI pre-harvest interval compliance confirmed.', array['photo-pl-014.jpg'], v_officer_id),
      (v_plot_1, v_farmer_id, 'Nikaweratiya Maize Lot 03', 'Kurunegala', 'phi_compliance', current_date + 5, 'scheduled', 'Scheduled pesticide residue & PHI compliance audit.', array[]::text[], v_officer_id);
  end if;

  -- 3. Government Assistance Requests (Agriculture Officer)
  if not exists (select 1 from governance.assistance_requests where justification = 'Maha season urea top-dressing allocation') then
    insert into governance.assistance_requests (
      farmer_user_id, farmer_name, district, assistance_type, crop_type,
      requested_qty, unit, estimated_value_lkr, request_status, justification, decision_notes
    ) values
      (v_farmer_id, 'Kamal Bandara', 'Anuradhapura', 'fertilizer', 'Paddy (BG 352)', 150, 'kg', 48500, 'pending', 'Maha season urea top-dressing allocation', ''),
      (v_farmer_id, 'Nadeesha Kumari', 'Polonnaruwa', 'seeds', 'Paddy (AT 362)', 80, 'kg', 32000, 'approved', 'Certified drought-tolerant seed paddy support', 'Approved under regional Maha seed quota.'),
      (v_farmer_id, 'Ruwan Dissanayake', 'Kurunegala', 'subsidy', 'Maize', 1, 'grant', 75000, 'disbursed', 'Drip irrigation micro-subsidy disbursement', 'Disbursed following completed field verification.');
  end if;

  -- 4 & 5. Land Verification History & Ownership Transfers (Land Registry Officer)
  if v_plot_1 is not null and not exists (select 1 from governance.land_verification_history where deed_number = 'DEED-ANR-2026-091') then
    insert into governance.land_verification_history (
      plot_id, plot_label, owner_user_id, owner_name, district, deed_number,
      extent_acres, boundary_verified, decision_status, registry_reference,
      officer_notes, verified_by
    ) values
      (v_plot_1, 'North Paddy Block A-12', v_farmer_id, 'Sunil Wijesinghe', 'Anuradhapura', 'DEED-ANR-2026-091', 4.50, true, 'verified', 'LRO-SIM-9A2B3C4D', 'Deed extract and Survey Plan #4412 confirmed.', v_officer_id),
      (coalesce(v_plot_2, v_plot_1), 'Minneriya Highland Plot 07', v_farmer_id, 'Chaminda Jayasinghe', 'Polonnaruwa', 'DEED-PL-2026-118', 2.75, false, 'info_requested', 'LRO-SIM-4E7F1A22', 'Updated licensed surveyor boundary sketch requested.', v_officer_id),
      (v_plot_1, 'Nikaweratiya Maize Lot 03', v_farmer_id, 'Malkanthi Perera', 'Kurunegala', 'DEED-KUR-2025-884', 3.20, false, 'rejected', 'LRO-SIM-C1098B55', 'Deed folio mismatch with Land Registry index.', v_officer_id);
  end if;

  if v_plot_1 is not null and not exists (select 1 from governance.land_ownership_transfers where deed_number = 'DEED-ANR-2026-091') then
    insert into governance.land_ownership_transfers (
      plot_id, plot_label, deed_number, district, from_owner_name, to_owner_name,
      transfer_type, transfer_status, dispute_flag, dispute_summary, officer_notes
    ) values
      (v_plot_1, 'North Paddy Block A-12', 'DEED-ANR-2026-091', 'Anuradhapura', 'Sunil Wijesinghe', 'Nadeesha Wijesinghe', 'inheritance', 'pending', false, '', 'Succession affidavit attached; awaiting final sign-off.'),
      (coalesce(v_plot_2, v_plot_1), 'Minneriya Highland Plot 07', 'DEED-PL-2026-118', 'Polonnaruwa', 'Chaminda Jayasinghe', 'Saman Ekanayake', 'sale', 'info_requested', true, 'Adjacent parcel holder filed an eastern boundary encroachment objection.', 'Hold transfer until Divisional Secretary survey mediation concludes.'),
      (v_plot_1, 'Rajarata Paddy Lot 19', 'DEED-ANR-2024-512', 'Anuradhapura', 'Lakshman Silva', 'Pradeep Silva', 'lease_assignment', 'approved', false, '', '5-year cultivation lease assignment recorded.');
  end if;
end
$$;

commit;
