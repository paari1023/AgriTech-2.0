-- REVIEW ONLY: apply through the approved migration process to an isolated
-- development/test database first. This migration is additive and is not run
-- automatically by the Go API.
begin;

do $$
begin
  if to_regrole('agritech_runtime') is null then
    raise exception 'agritech_runtime must exist before migration 014 is applied';
  end if;
  if to_regclass('market.market_listings') is null then
    raise exception 'market.market_listings must exist before migration 014 is applied';
  end if;
end
$$;

alter table market.market_listings
  add column if not exists sale_type text not null default 'direct';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'market_listings_sale_type_check'
      and conrelid = 'market.market_listings'::regclass
  ) then
    alter table market.market_listings
      add constraint market_listings_sale_type_check
      check (lower(sale_type) in ('direct', 'bid'));
  end if;
end
$$;

create index if not exists market_listings_sale_type_status_idx
  on market.market_listings (lower(listing_status), lower(sale_type));

-- Least-privilege column grants for runtime API role.
grant select (sale_type) on market.market_listings to agritech_runtime;
grant insert (sale_type) on market.market_listings to agritech_runtime;
grant update (sale_type) on market.market_listings to agritech_runtime;

commit;
