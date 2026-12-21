-- AgriTech initial schema, PostgreSQL / Supabase. Run once on a fresh project.
-- Assumption: Supabase Auth replaces Keycloak; all business access via trusted backend.
-- No client grants or RLS policies are opened by this migration.
begin;
create schema if not exists extensions;
create extension if not exists postgis with schema extensions;
set local search_path = pg_catalog, public, extensions;


create schema identity;

create schema crop_land;

create schema market;

create schema logistics;

create schema inventory;

create schema governance;

create schema payment;

create table identity.profiles (
  id uuid primary key references auth.users(id), display_name text not null, email text, contact_no text, reg_date timestamptz not null default now(), street text, city text, district text, account_type text not null check (account_type in ('person','organization')), language text not null default 'en' check (language in ('en','si','ta')), status text not null default 'pending' check (status in ('pending','active','suspended','deactivated'))
);

alter table identity.profiles enable row level security;

create table identity.persons (
  user_id uuid primary key references identity.profiles(id), nic_no text unique, dob date
);

alter table identity.persons enable row level security;

create table identity.organizations (
  user_id uuid primary key references identity.profiles(id), business_reg_no text unique, licence_no text, contact_person text
);

alter table identity.organizations enable row level security;

create table identity.roles (
  code text primary key, description text
);

alter table identity.roles enable row level security;

create table identity.permissions (
  code text primary key, description text
);

alter table identity.permissions enable row level security;

create table identity.user_roles (
  user_id uuid references identity.profiles(id), role_code text references identity.roles(code), assigned_by uuid references identity.profiles(id), assigned_at timestamptz default now(), primary key(user_id,role_code)
);

alter table identity.user_roles enable row level security;

create index on identity.user_roles (user_id);

create index on identity.user_roles (assigned_by);

create table identity.role_permissions (
  role_code text references identity.roles(code), permission_code text references identity.permissions(code), primary key(role_code,permission_code)
);

alter table identity.role_permissions enable row level security;

create table identity.verification_documents (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references identity.profiles(id), document_type text not null, storage_path text not null, status text default 'pending', reviewed_by uuid references identity.profiles(id), reviewed_at timestamptz, review_note text
);

alter table identity.verification_documents enable row level security;

create index on identity.verification_documents (user_id);

create index on identity.verification_documents (reviewed_by);

create table identity.farmer_profiles (
  user_id uuid primary key references identity.profiles(id), experience_yrs int check(experience_yrs>=0), primary_region text, crop_specialty text, reliability_score numeric
);

alter table identity.farmer_profiles enable row level security;

create table identity.driver_profiles (
  user_id uuid primary key references identity.profiles(id), licence_no text, licence_expiry date, vehicle_class text, is_available boolean default false
);

alter table identity.driver_profiles enable row level security;

create table identity.buyer_profiles (
  user_id uuid primary key references identity.profiles(id), buyer_type text, reliability_score numeric, purchase_volume numeric
);

alter table identity.buyer_profiles enable row level security;

create table identity.gov_profiles (
  user_id uuid primary key references identity.profiles(id), department text, jurisdiction text, override_authority boolean default false
);

alter table identity.gov_profiles enable row level security;

create table identity.exporter_profiles (
  user_id uuid primary key references identity.profiles(id)
);

alter table identity.exporter_profiles enable row level security;

create table identity.input_manufacturers (
  user_id uuid primary key references identity.profiles(id)
);

alter table identity.input_manufacturers enable row level security;

create table identity.notification_preferences (
  user_id uuid references identity.profiles(id), channel text, enabled boolean default true, primary key(user_id,channel)
);

alter table identity.notification_preferences enable row level security;

create index on identity.notification_preferences (user_id);

create table identity.notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references identity.profiles(id), notif_type text, subject_ref text, message text not null, sent_datetime timestamptz, channel text, due_date timestamptz, read_status boolean default false
);

alter table identity.notifications enable row level security;

create index on identity.notifications (user_id);

create table crop_land.region_profiles (
  id uuid primary key default gen_random_uuid(), region_name text not null, season text, ph_level numeric check(ph_level between 0 and 14), nutrient_profile jsonb, avg_yield numeric, local_demand_qty numeric, coordinates geography(Point,4326)
);

alter table crop_land.region_profiles enable row level security;

create table crop_land.crop_profiles (
  id uuid primary key default gen_random_uuid(), region_id uuid not null references crop_land.region_profiles(id), crop_name text not null
);

alter table crop_land.crop_profiles enable row level security;

create index on crop_land.crop_profiles (region_id);

create table crop_land.land_plots (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null references identity.profiles(id), region_id uuid references crop_land.region_profiles(id), extent numeric check(extent>0), extent_unit text, soil_type text, geo_location geography(Point,4326), description text, verification_status text default 'pending', verified_date timestamptz, availability boolean default false
);

alter table crop_land.land_plots enable row level security;

create index on crop_land.land_plots (owner_id);

create index on crop_land.land_plots (region_id);

create table crop_land.land_agreements (
  id uuid primary key default gen_random_uuid(), land_id uuid not null references crop_land.land_plots(id), farmer_id uuid not null references identity.farmer_profiles(user_id), agreement_type text, lease_period interval, description text, agreed_date date, status text default 'pending', profit_share_percentage numeric check(profit_share_percentage between 0 and 100), fixed_amount numeric check(fixed_amount>=0)
);

alter table crop_land.land_agreements enable row level security;

create index on crop_land.land_agreements (land_id);

create index on crop_land.land_agreements (farmer_id);

create table crop_land.cultivation_plans (
  id uuid primary key default gen_random_uuid(), land_id uuid not null references crop_land.land_plots(id), farmer_id uuid not null references identity.farmer_profiles(user_id), agreement_id uuid references crop_land.land_agreements(id), ai_suggested_crop text, ai_recommendation_score numeric, planting_window daterange, cultivable_extent numeric, expected_yield numeric, approval_status text default 'pending', approved_date date
);

alter table crop_land.cultivation_plans enable row level security;

create index on crop_land.cultivation_plans (land_id);

create index on crop_land.cultivation_plans (farmer_id);

create index on crop_land.cultivation_plans (agreement_id);

create table crop_land.crops (
  id uuid primary key default gen_random_uuid(), plan_id uuid not null references crop_land.cultivation_plans(id), crop_profile_id uuid references crop_land.crop_profiles(id), crop_name text not null, variety text, planted_date date, days_to_harvest int, growth_stage text
);

alter table crop_land.crops enable row level security;

create index on crop_land.crops (plan_id);

create index on crop_land.crops (crop_profile_id);

create table crop_land.crop_observations (
  id uuid primary key default gen_random_uuid(), crop_id uuid not null references crop_land.crops(id), observed_date timestamptz, stage_observed text, image_path text, issue_type text, severity text, ai_detection_score numeric, recommended_action text
);

alter table crop_land.crop_observations enable row level security;

create index on crop_land.crop_observations (crop_id);

create table crop_land.training_sessions (
  id uuid primary key default gen_random_uuid(), organizer_id uuid references identity.profiles(id), topic text not null, session_date date, session_time time, venue text, capacity int check(capacity>=0), seats_left int check(seats_left>=0 and seats_left<=capacity), description text
);

alter table crop_land.training_sessions enable row level security;

create index on crop_land.training_sessions (organizer_id);

create table crop_land.training_attendance (
  session_id uuid references crop_land.training_sessions(id), user_id uuid references identity.profiles(id), attended boolean default false, primary key(session_id,user_id)
);

alter table crop_land.training_attendance enable row level security;

create index on crop_land.training_attendance (session_id);

create index on crop_land.training_attendance (user_id);

create table crop_land.harvests (
  id uuid primary key default gen_random_uuid(), crop_id uuid not null references crop_land.crops(id), predicted_qty numeric, actual_qty numeric, harvest_date date, quality_grade text, surplus_qty numeric, harvest_status text, unit text default 'kg'
);

alter table crop_land.harvests enable row level security;

create index on crop_land.harvests (crop_id);

create table market.input_products (
  id uuid primary key default gen_random_uuid(), manufacturer_id uuid not null references identity.input_manufacturers(user_id), product_name text not null, category text, unit text, unit_price numeric check(unit_price>=0), available_qty numeric check(available_qty>=0)
);

alter table market.input_products enable row level security;

create index on market.input_products (manufacturer_id);

create table market.input_demands (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references market.input_products(id), requester_id uuid not null references identity.profiles(id), quantity numeric check(quantity>0), needed_by date
);

alter table market.input_demands enable row level security;

create index on market.input_demands (product_id);

create index on market.input_demands (requester_id);

create table market.input_orders (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references market.input_products(id), buyer_id uuid not null references identity.profiles(id), quantity numeric check(quantity>0), order_date timestamptz default now(), required_date date, total_amount numeric check(total_amount>=0), delivery_status text
);

alter table market.input_orders enable row level security;

create index on market.input_orders (product_id);

create index on market.input_orders (buyer_id);

create table market.price_records (
  id uuid primary key default gen_random_uuid(), crop_type text not null, region text, fair_price numeric, effective_from timestamptz, is_overridden boolean default false, override_price numeric, override_reason text, overridden_by uuid references identity.profiles(id)
);

alter table market.price_records enable row level security;

create index on market.price_records (overridden_by);

create table market.market_listings (
  id uuid primary key default gen_random_uuid(), seller_id uuid not null references identity.profiles(id), harvest_id uuid not null references crop_land.harvests(id), price_id uuid references market.price_records(id), quantity numeric check(quantity>0), asking_price numeric check(asking_price>=0), listed_date timestamptz default now(), expiry_date timestamptz, listing_status text default 'draft'
);

alter table market.market_listings enable row level security;

create index on market.market_listings (seller_id);

create index on market.market_listings (harvest_id);

create index on market.market_listings (price_id);

create table market.harvest_demands (
  id uuid primary key default gen_random_uuid(), buyer_id uuid not null references identity.buyer_profiles(user_id), crop_type text, required_qty numeric, needed_by date, actual_sales_qty numeric, variance numeric generated always as (actual_sales_qty-required_qty) stored
);

alter table market.harvest_demands enable row level security;

create index on market.harvest_demands (buyer_id);

create table market.bids (
  id uuid primary key default gen_random_uuid(), listing_id uuid not null references market.market_listings(id), buyer_id uuid not null references identity.buyer_profiles(user_id), bid_amount numeric check(bid_amount>=0), bid_qty numeric check(bid_qty>0), bid_timestamp timestamptz default now(), match_score numeric, bid_status text default 'pending'
);

alter table market.bids enable row level security;

create index on market.bids (listing_id);

create index on market.bids (buyer_id);

create table market.harvest_orders (
  id uuid primary key default gen_random_uuid(), listing_id uuid not null references market.market_listings(id), buyer_id uuid not null references identity.buyer_profiles(user_id), bid_id uuid references market.bids(id), demand_id uuid references market.harvest_demands(id), quantity numeric check(quantity>0), total_amount numeric check(total_amount>=0), status text default 'pending', order_date timestamptz default now()
);

alter table market.harvest_orders enable row level security;

create index on market.harvest_orders (listing_id);

create index on market.harvest_orders (buyer_id);

create index on market.harvest_orders (bid_id);

create index on market.harvest_orders (demand_id);

create table market.seller_reviews (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references market.harvest_orders(id), reviewer_id uuid not null references identity.profiles(id), rating int check(rating between 1 and 5), comment text
);

alter table market.seller_reviews enable row level security;

create index on market.seller_reviews (order_id);

create index on market.seller_reviews (reviewer_id);

create table logistics.vehicles (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null references identity.profiles(id), vehicle_no text unique not null, vehicle_type text, capacity numeric check(capacity>0), operating_region text, availability boolean default false, verification_status text default 'pending'
);

alter table logistics.vehicles enable row level security;

create index on logistics.vehicles (owner_id);

create table logistics.deliveries (
  id uuid primary key default gen_random_uuid(), requester_id uuid not null references identity.profiles(id), vehicle_id uuid references logistics.vehicles(id), driver_id uuid references identity.driver_profiles(user_id), harvest_order_id uuid references market.harvest_orders(id), input_order_id uuid references market.input_orders(id), pickup_location geography(Point,4326), drop_location geography(Point,4326), cargo_qty numeric check(cargo_qty>0), requested_date timestamptz default now(), assigned_date timestamptz, pickup_time timestamptz, arrival_time timestamptz, delivery_status text default 'requested', qr_code text, handover_time timestamptz, received_qty numeric, estimated_arrival_time timestamptz, check(num_nonnulls(harvest_order_id,input_order_id)<=1)
);

alter table logistics.deliveries enable row level security;

create index on logistics.deliveries (requester_id);

create index on logistics.deliveries (vehicle_id);

create index on logistics.deliveries (driver_id);

create index on logistics.deliveries (harvest_order_id);

create index on logistics.deliveries (input_order_id);

create table logistics.optimized_routes (
  id uuid primary key default gen_random_uuid(), waypoints jsonb, total_distance numeric, estimated_duration interval, batched_stop_count int
);

alter table logistics.optimized_routes enable row level security;

create table logistics.route_deliveries (
  route_id uuid references logistics.optimized_routes(id), delivery_id uuid references logistics.deliveries(id), stop_order int not null, primary key(route_id,delivery_id), unique(route_id,stop_order)
);

alter table logistics.route_deliveries enable row level security;

create index on logistics.route_deliveries (route_id);

create index on logistics.route_deliveries (delivery_id);

create table logistics.tracking_logs (
  id uuid primary key default gen_random_uuid(), delivery_id uuid not null references logistics.deliveries(id), route_id uuid references logistics.optimized_routes(id), log_time timestamptz default now(), gps_position geography(Point,4326), status_note text
);

alter table logistics.tracking_logs enable row level security;

create index on logistics.tracking_logs (delivery_id);

create index on logistics.tracking_logs (route_id);

create table logistics.handovers (
  id uuid primary key default gen_random_uuid(), delivery_id uuid not null references logistics.deliveries(id), confirmed_by uuid not null references identity.profiles(id), event_type text, confirmed_at timestamptz default now(), received_qty numeric
);

alter table logistics.handovers enable row level security;

create index on logistics.handovers (delivery_id);

create index on logistics.handovers (confirmed_by);

create table logistics.driver_reviews (
  id uuid primary key default gen_random_uuid(), delivery_id uuid not null references logistics.deliveries(id), reviewer_id uuid not null references identity.profiles(id), rating int check(rating between 1 and 5), comment text
);

alter table logistics.driver_reviews enable row level security;

create index on logistics.driver_reviews (delivery_id);

create index on logistics.driver_reviews (reviewer_id);

create table inventory.warehouses (
  id uuid primary key default gen_random_uuid(), operator_id uuid not null references identity.profiles(id), warehouse_name text not null, location geography(Point,4326), availability boolean default false, total_capacity numeric check(total_capacity>=0), verification_status text default 'pending'
);

alter table inventory.warehouses enable row level security;

create index on inventory.warehouses (operator_id);

create table inventory.bay_profiles (
  id uuid primary key default gen_random_uuid(), warehouse_id uuid not null references inventory.warehouses(id), type text, capacity numeric check(capacity>0), availability boolean default true
);

alter table inventory.bay_profiles enable row level security;

create index on inventory.bay_profiles (warehouse_id);

create table inventory.storage_bookings (
  id uuid primary key default gen_random_uuid(), requester_id uuid not null references identity.profiles(id), warehouse_id uuid not null references inventory.warehouses(id), bay_id uuid references inventory.bay_profiles(id), requested_qty numeric check(requested_qty>0), allocated_qty numeric check(allocated_qty>=0 and allocated_qty<=requested_qty), from_date date, to_date date, deallocated_date date, status text default 'requested', check(to_date>=from_date)
);

alter table inventory.storage_bookings enable row level security;

create index on inventory.storage_bookings (requester_id);

create index on inventory.storage_bookings (warehouse_id);

create index on inventory.storage_bookings (bay_id);

create table inventory.stock_movements (
  id uuid primary key default gen_random_uuid(), booking_id uuid not null references inventory.storage_bookings(id), delivery_id uuid references logistics.deliveries(id), recorded_by uuid not null references identity.profiles(id), movement_type text not null check(movement_type in ('in','out')), quantity numeric not null check(quantity>0), recorded_at timestamptz default now()
);

alter table inventory.stock_movements enable row level security;

create index on inventory.stock_movements (booking_id);

create index on inventory.stock_movements (delivery_id);

create index on inventory.stock_movements (recorded_by);

create table inventory.alert_thresholds (
  id uuid primary key default gen_random_uuid(), warehouse_id uuid not null references inventory.warehouses(id), metric text not null, threshold numeric not null
);

alter table inventory.alert_thresholds enable row level security;

create index on inventory.alert_thresholds (warehouse_id);

create table payment.payout_accounts (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references identity.profiles(id), provider_reference text not null, verification_status text default 'pending'
);

alter table payment.payout_accounts enable row level security;

create index on payment.payout_accounts (user_id);

create table payment.transactions (
  id uuid primary key default gen_random_uuid(), payer_id uuid not null references identity.profiles(id), payee_id uuid not null references identity.profiles(id), amount numeric(16,2) not null check(amount>0), currency text not null default 'LKR', timestamp timestamptz default now(), payment_method text, qr_reference text unique, gateway_reference text unique, status text default 'pending', harvest_order_id uuid references market.harvest_orders(id), input_order_id uuid references market.input_orders(id), delivery_id uuid references logistics.deliveries(id), booking_id uuid references inventory.storage_bookings(id), agreement_id uuid references crop_land.land_agreements(id), check(num_nonnulls(harvest_order_id,input_order_id,delivery_id,booking_id,agreement_id)=1)
);

alter table payment.transactions enable row level security;

create index on payment.transactions (payer_id);

create index on payment.transactions (payee_id);

create index on payment.transactions (harvest_order_id);

create index on payment.transactions (input_order_id);

create index on payment.transactions (delivery_id);

create index on payment.transactions (booking_id);

create index on payment.transactions (agreement_id);

create table payment.escrows (
  id uuid primary key default gen_random_uuid(), transaction_id uuid unique not null references payment.transactions(id), amount numeric(16,2) check(amount>0), status text default 'pending', held_at timestamptz, released_at timestamptz
);

alter table payment.escrows enable row level security;

create table payment.settlements (
  id uuid primary key default gen_random_uuid(), transaction_id uuid not null references payment.transactions(id), payout_account_id uuid not null references payment.payout_accounts(id), amount numeric(16,2) check(amount>0), provider_reference text unique, status text default 'pending', settled_at timestamptz
);

alter table payment.settlements enable row level security;

create index on payment.settlements (transaction_id);

create index on payment.settlements (payout_account_id);

create table payment.refunds (
  id uuid primary key default gen_random_uuid(), transaction_id uuid not null references payment.transactions(id), requested_by uuid not null references identity.profiles(id), processed_by uuid references identity.profiles(id), amount numeric(16,2) check(amount>0), reason text, status text default 'pending', requested_at timestamptz default now(), processed_at timestamptz
);

alter table payment.refunds enable row level security;

create index on payment.refunds (transaction_id);

create index on payment.refunds (requested_by);

create index on payment.refunds (processed_by);

create table payment.ledger_entries (
  id uuid primary key default gen_random_uuid(), transaction_id uuid not null references payment.transactions(id), event_type text not null, amount numeric(16,2) not null, recorded_at timestamptz default now(), actor_id uuid references identity.profiles(id), provider_event_id text unique
);

alter table payment.ledger_entries enable row level security;

create index on payment.ledger_entries (transaction_id);

create index on payment.ledger_entries (actor_id);

create table payment.receipts (
  id uuid primary key default gen_random_uuid(), transaction_id uuid not null references payment.transactions(id), receipt_number text unique not null, storage_path text, issued_at timestamptz default now()
);

alter table payment.receipts enable row level security;

create index on payment.receipts (transaction_id);

create table governance.financial_plans (
  id uuid primary key default gen_random_uuid(), provider_id uuid references identity.profiles(id), plan_type text, interest_rate numeric, max_amount numeric, tenure_months int
);

alter table governance.financial_plans enable row level security;

create index on governance.financial_plans (provider_id);

create table governance.credit_assessments (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references identity.profiles(id), score_value numeric, score_band text, computed_date timestamptz, basis_summary text
);

alter table governance.credit_assessments enable row level security;

create index on governance.credit_assessments (user_id);

create table governance.finance_applications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references identity.profiles(id), plan_id uuid not null references governance.financial_plans(id), assessment_id uuid references governance.credit_assessments(id), amount numeric check(amount>0), status text default 'pending', reviewed_by uuid references identity.profiles(id)
);

alter table governance.finance_applications enable row level security;

create index on governance.finance_applications (user_id);

create index on governance.finance_applications (plan_id);

create index on governance.finance_applications (assessment_id);

create index on governance.finance_applications (reviewed_by);

create table governance.data_access_consents (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references identity.profiles(id), recipient_id uuid not null references identity.profiles(id), application_id uuid references governance.finance_applications(id), scope text not null, granted_at timestamptz default now(), revoked_at timestamptz
);

alter table governance.data_access_consents enable row level security;

create index on governance.data_access_consents (user_id);

create index on governance.data_access_consents (recipient_id);

create index on governance.data_access_consents (application_id);

create table governance.export_consignments (
  id uuid primary key default gen_random_uuid(), exporter_id uuid not null references identity.exporter_profiles(user_id), crop_type text, quantity numeric, destination_country text, scheduled_date date, fob_value numeric, clearance_status text, threshold_met boolean
);

alter table governance.export_consignments enable row level security;

create index on governance.export_consignments (exporter_id);

create table governance.anomalies (
  id uuid primary key default gen_random_uuid(), reviewer_id uuid references identity.profiles(id), anomaly_type text, subject_ref text, severity text, detected_date timestamptz default now(), resolution_status text default 'open'
);

alter table governance.anomalies enable row level security;

create index on governance.anomalies (reviewer_id);

create table governance.reports (
  id uuid primary key default gen_random_uuid(), requested_by uuid references identity.profiles(id), report_type text, subject_ref text, period daterange, generated_date timestamptz, findings jsonb, report_status text
);

alter table governance.reports enable row level security;

create index on governance.reports (requested_by);

create table governance.audit_logs (
  id uuid primary key default gen_random_uuid(), actor_id uuid references identity.profiles(id), action_type text not null, entity_reference text, action_time timestamptz default now(), old_value jsonb, new_value jsonb
);

alter table governance.audit_logs enable row level security;

create index on governance.audit_logs (actor_id);

create table governance.disputes (
  id uuid primary key default gen_random_uuid(), raised_by uuid not null references identity.profiles(id), assigned_to uuid references identity.profiles(id), subject_ref text, raised_date timestamptz default now(), resolution_status text default 'open', dispute_type text, description text
);

alter table governance.disputes enable row level security;

create index on governance.disputes (raised_by);

create index on governance.disputes (assigned_to);

create table governance.dispute_evidence (
  id uuid primary key default gen_random_uuid(), dispute_id uuid not null references governance.disputes(id), uploaded_by uuid not null references identity.profiles(id), storage_path text not null
);

alter table governance.dispute_evidence enable row level security;

create index on governance.dispute_evidence (dispute_id);

create index on governance.dispute_evidence (uploaded_by);

create table governance.demand_thresholds (
  id uuid primary key default gen_random_uuid(), crop_type text not null, region text, threshold_qty numeric check(threshold_qty>=0), effective_from timestamptz default now(), set_by uuid not null references identity.profiles(id)
);

alter table governance.demand_thresholds enable row level security;

create index on governance.demand_thresholds (set_by);

insert into identity.roles(code) values ('farmer'),('landowner'),('buyer'),('exporter'),('input_manufacturer'),('driver'),('vehicle_owner'),('warehouse_operator'),('super_admin'),('agriculture_officer'),('land_registry_officer'),('environmental_officer'),('bank_officer'),('auditor'),('consumer_affairs_officer');

revoke all on schema identity from public, anon, authenticated;
revoke all on all tables in schema identity from public, anon, authenticated;
grant usage on schema identity to service_role;
grant select, insert, update, delete on all tables in schema identity to service_role;

revoke all on schema crop_land from public, anon, authenticated;
revoke all on all tables in schema crop_land from public, anon, authenticated;
grant usage on schema crop_land to service_role;
grant select, insert, update, delete on all tables in schema crop_land to service_role;

revoke all on schema market from public, anon, authenticated;
revoke all on all tables in schema market from public, anon, authenticated;
grant usage on schema market to service_role;
grant select, insert, update, delete on all tables in schema market to service_role;

revoke all on schema logistics from public, anon, authenticated;
revoke all on all tables in schema logistics from public, anon, authenticated;
grant usage on schema logistics to service_role;
grant select, insert, update, delete on all tables in schema logistics to service_role;

revoke all on schema inventory from public, anon, authenticated;
revoke all on all tables in schema inventory from public, anon, authenticated;
grant usage on schema inventory to service_role;
grant select, insert, update, delete on all tables in schema inventory to service_role;

revoke all on schema governance from public, anon, authenticated;
revoke all on all tables in schema governance from public, anon, authenticated;
grant usage on schema governance to service_role;
grant select, insert, update, delete on all tables in schema governance to service_role;

revoke all on schema payment from public, anon, authenticated;
revoke all on all tables in schema payment from public, anon, authenticated;
grant usage on schema payment to service_role;
grant select, insert, update, delete on all tables in schema payment to service_role;

-- Append-only ledger/audit for ordinary backend role; database owners remain privileged.
revoke update, delete, truncate on payment.ledger_entries, governance.audit_logs, logistics.handovers from service_role;
commit;
-- Verify tables and RLS:
select schemaname, tablename, rowsecurity from pg_tables
where schemaname in ('identity','crop_land','market','logistics','inventory','governance','payment')
order by schemaname, tablename;
