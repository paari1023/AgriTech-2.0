-- REVIEW ONLY: Do NOT apply automatically. Requires explicit Tech Lead / DBA approval.
-- Migration 015: Vehicle documents, vehicle retirement (soft-inactive), and QR handover tokens.
begin;

-- 1. Vehicle-scoped verification documents (OWN-01: registration book, insurance, revenue license)
create table if not exists logistics.vehicle_documents (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references logistics.vehicles(id) on delete cascade,
  owner_id uuid not null references identity.profiles(id),
  document_type text not null check (document_type in ('registration_book', 'insurance', 'revenue_license')),
  storage_path text not null,
  file_name text not null,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'application/pdf')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 5242880),
  expiry_date date,
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  rejection_reason text,
  uploaded_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (vehicle_id, document_type)
);

alter table logistics.vehicle_documents enable row level security;

-- 2. Vehicle retirement / inactive state (OWN-06)
alter table logistics.vehicles
  add column if not exists is_active boolean not null default true,
  add column if not exists inactive_reason text;

-- 3. Single-use expiring QR / OTP handover codes (DEL-01, feature-flagged off until sender/receiver UI approved)
create table if not exists logistics.delivery_handover_codes (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null references logistics.deliveries(id) on delete cascade,
  step text not null check (step in ('pickup', 'delivery')),
  code_hash text not null,
  issued_by uuid not null references identity.profiles(id),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references identity.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_logistics_handover_codes_delivery_step
  on logistics.delivery_handover_codes (delivery_id, step, expires_at desc);

alter table logistics.delivery_handover_codes enable row level security;

grant select, insert, update on logistics.vehicle_documents to agritech_runtime;
grant select, insert, update on logistics.delivery_handover_codes to agritech_runtime;

commit;
