-- REVIEW ONLY: Do NOT apply automatically. Requires explicit Tech Lead / DBA approval.
-- Migration 017: Add least-privilege RLS policies and grants for:
--   1. logistics.vehicle_documents (created in 016 with RLS enabled and no policies)
--   2. identity.verification_documents (driver licence uploads only; other roles unaffected)
-- Note: logistics.delivery_handover_codes is intentionally excluded (QR handover is switched off).
begin;

-- =============================================================================
-- 1. logistics.vehicle_documents
-- =============================================================================
grant select, insert, update, delete on logistics.vehicle_documents to agritech_runtime;

drop policy if exists agritech_runtime_owner_select_vehicle_docs on logistics.vehicle_documents;
create policy agritech_runtime_owner_select_vehicle_docs on logistics.vehicle_documents
  for select to agritech_runtime
  using (
    owner_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and (select logistics.is_active_vehicle_owner(vehicle_documents.owner_id))
  );

drop policy if exists agritech_runtime_owner_insert_vehicle_docs on logistics.vehicle_documents;
create policy agritech_runtime_owner_insert_vehicle_docs on logistics.vehicle_documents
  for insert to agritech_runtime
  with check (
    owner_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and (select logistics.is_active_vehicle_owner(vehicle_documents.owner_id))
    and status = 'pending'
    and rejection_reason is null
    and reviewed_at is null
    and exists (
      select 1
      from logistics.vehicles v
      where v.id = vehicle_documents.vehicle_id
        and v.owner_id = vehicle_documents.owner_id
    )
  );

drop policy if exists agritech_runtime_owner_update_vehicle_docs on logistics.vehicle_documents;
create policy agritech_runtime_owner_update_vehicle_docs on logistics.vehicle_documents
  for update to agritech_runtime
  using (
    owner_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and (select logistics.is_active_vehicle_owner(vehicle_documents.owner_id))
    and exists (
      select 1
      from logistics.vehicles v
      where v.id = vehicle_documents.vehicle_id
        and v.owner_id = vehicle_documents.owner_id
    )
  )
  with check (
    owner_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and (select logistics.is_active_vehicle_owner(vehicle_documents.owner_id))
    and status = 'pending'
    and rejection_reason is null
    and reviewed_at is null
    and exists (
      select 1
      from logistics.vehicles v
      where v.id = vehicle_documents.vehicle_id
        and v.owner_id = vehicle_documents.owner_id
    )
  );

drop policy if exists agritech_runtime_owner_delete_vehicle_docs on logistics.vehicle_documents;
create policy agritech_runtime_owner_delete_vehicle_docs on logistics.vehicle_documents
  for delete to agritech_runtime
  using (
    owner_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and (select logistics.is_active_vehicle_owner(vehicle_documents.owner_id))
    and status <> 'verified'
    and exists (
      select 1
      from logistics.vehicles v
      where v.id = vehicle_documents.vehicle_id
        and v.owner_id = vehicle_documents.owner_id
    )
  );

-- =============================================================================
-- 2. identity.verification_documents (driver licence front/back uploads only)
-- Existing SELECT policies and other roles' document types are untouched.
-- =============================================================================
grant insert (user_id, document_type, storage_path, status) on identity.verification_documents to agritech_runtime;
grant update (storage_path, status, review_note, reviewed_at, reviewed_by) on identity.verification_documents to agritech_runtime;
grant delete on identity.verification_documents to agritech_runtime;

drop policy if exists agritech_runtime_insert_own_verification_docs on identity.verification_documents;
create policy agritech_runtime_insert_own_verification_docs on identity.verification_documents
  for insert to agritech_runtime
  with check (
    user_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and document_type in ('licence_front', 'licence_back')
    and status = 'pending'
    and review_note is null
    and reviewed_at is null
    and reviewed_by is null
  );

drop policy if exists agritech_runtime_update_own_verification_docs on identity.verification_documents;
create policy agritech_runtime_update_own_verification_docs on identity.verification_documents
  for update to agritech_runtime
  using (
    user_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and document_type in ('licence_front', 'licence_back')
  )
  with check (
    user_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and document_type in ('licence_front', 'licence_back')
    and status = 'pending'
    and review_note is null
    and reviewed_at is null
    and reviewed_by is null
  );

drop policy if exists agritech_runtime_delete_own_verification_docs on identity.verification_documents;
create policy agritech_runtime_delete_own_verification_docs on identity.verification_documents
  for delete to agritech_runtime
  using (
    user_id = nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid
    and document_type in ('licence_front', 'licence_back')
    and status <> 'verified'
  );

commit;

-- =============================================================================
-- Rollback (manual — uncomment and run only if reverting migration 017)
-- =============================================================================
-- begin;
--
-- drop policy if exists agritech_runtime_owner_select_vehicle_docs on logistics.vehicle_documents;
-- drop policy if exists agritech_runtime_owner_insert_vehicle_docs on logistics.vehicle_documents;
-- drop policy if exists agritech_runtime_owner_update_vehicle_docs on logistics.vehicle_documents;
-- drop policy if exists agritech_runtime_owner_delete_vehicle_docs on logistics.vehicle_documents;
-- revoke delete on logistics.vehicle_documents from agritech_runtime;
--
-- drop policy if exists agritech_runtime_insert_own_verification_docs on identity.verification_documents;
-- drop policy if exists agritech_runtime_update_own_verification_docs on identity.verification_documents;
-- drop policy if exists agritech_runtime_delete_own_verification_docs on identity.verification_documents;
-- revoke insert (user_id, document_type, storage_path, status) on identity.verification_documents from agritech_runtime;
-- revoke update (storage_path, status, review_note, reviewed_at, reviewed_by) on identity.verification_documents from agritech_runtime;
-- revoke delete on identity.verification_documents from agritech_runtime;
--
-- commit;
