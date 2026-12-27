-- REVIEW ONLY: Do NOT apply automatically. Requires explicit Tech Lead / DBA approval.
-- Migration 018:
--   1. Add original_file_name column to identity.verification_documents so driver documents
--      can display a human-readable filename instead of the random storage object name.
--   2. Add a partial unique index on (user_id, document_type) for driver licence documents
--      ('licence_front', 'licence_back') after checking that no duplicate rows exist.
begin;

alter table identity.verification_documents
  add column if not exists original_file_name text;

do $$
declare
  dup_count integer;
begin
  select count(*)
  into dup_count
  from (
    select user_id, document_type
    from identity.verification_documents
    where document_type in ('licence_front', 'licence_back')
    group by user_id, document_type
    having count(*) > 1
  ) d;

  if dup_count > 0 then
    raise exception 'Cannot create unique index: found % duplicate (user_id, document_type) pair(s) for licence_front/licence_back in identity.verification_documents. Resolve duplicates first.', dup_count;
  end if;
end $$;

create unique index if not exists uidx_identity_verification_docs_driver_licence
  on identity.verification_documents (user_id, document_type)
  where document_type in ('licence_front', 'licence_back');

commit;

-- =============================================================================
-- Rollback (manual — uncomment and run only if reverting migration 018)
-- =============================================================================
-- begin;
-- drop index if exists identity.uidx_identity_verification_docs_driver_licence;
-- alter table identity.verification_documents drop column if exists original_file_name;
-- commit;
