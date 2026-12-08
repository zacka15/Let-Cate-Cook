-- Let Cate Cook beta. Lives in Cate's Supabase project but ONLY in two new schemas:
--   lcc          tables and functions the beta app reads through the Supabase API
--   lcc_private  helpers and the Google usage counter, never exposed
-- It creates nothing outside these schemas and alters nothing that already exists.
-- It reads auth.uid() (the signed-in user's id) and changes nothing in auth.
-- Base tables copy Cate's shapes (orgs, profiles, accounts, locations, contacts)
-- so this can merge into Cate later. Sales tables are prefixed sales_.

create schema lcc;
create schema lcc_private;
revoke all on schema lcc_private from public;
grant usage on schema lcc to authenticated, service_role;

create table lcc.orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 200),
  created_at timestamptz not null default now()
);

create table lcc.profiles (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references lcc.orgs(id) on delete cascade,
  auth_user_id uuid not null unique,
  role text not null default 'member' check (role in ('owner','admin','member','viewer')),
  name text,
  email text,
  created_at timestamptz not null default now()
);

create table lcc.accounts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references lcc.orgs(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 300),
  type text,
  website text check (website is null or char_length(website) <= 2000),
  phone text,
  address text,
  google_place_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table lcc.locations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references lcc.orgs(id) on delete cascade,
  name text not null,
  brand text,
  address text,
  phone text,
  website text,
  created_at timestamptz not null default now()
);

create table lcc.contacts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references lcc.orgs(id) on delete cascade,
  account_id uuid references lcc.accounts(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  email text check (email is null or (char_length(email) <= 320 and email = lower(email))),
  phone text,
  title text,
  status text not null default 'active' check (status in ('active','inactive')),
  is_primary_buyer boolean not null default false,
  source_url text check (source_url is null or char_length(source_url) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Restaurants Cate sells for, entered by Google Place ID.
create table lcc.sales_restaurants (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references lcc.orgs(id) on delete cascade,
  location_id uuid references lcc.locations(id) on delete set null,
  google_place_id text not null check (google_place_id ~ '^[A-Za-z0-9_-]+$' and char_length(google_place_id) between 10 and 300),
  name text not null,
  address text,
  phone text,
  website text,
  google_maps_uri text,
  google_types text[] not null default '{}',
  google_price_level text,
  -- Price tier and service type are Cate's classification, set by the team.
  price_tier text check (price_tier in ('under_20','20_to_45','over_45')),
  service_types text[] not null default '{}' check (service_types <@ array['drop_off','buffet','boxed','full_service','group_dining']),
  cate_offer text check (cate_offer in ('catering_partnership','group_dining')),
  volume_band text check (volume_band in ('none_yet','under_5k','5k_15k','15k_30k','over_30k')),
  sending_mode text not null default 'cate_portfolio' check (sending_mode in ('restaurant_inbox','cate_portfolio','both')),
  -- Google lets us keep coordinates for 30 days only; see lcc_private.forget_stale_google_locations().
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  location_fetched_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, google_place_id)
);

-- Organizations found around a restaurant (10, 20 or 30 miles).
create table lcc.sales_prospects (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references lcc.orgs(id) on delete cascade,
  restaurant_id uuid not null references lcc.sales_restaurants(id) on delete cascade,
  account_id uuid references lcc.accounts(id) on delete set null,
  google_place_id text not null,
  name text not null,
  address text,
  google_maps_uri text,
  primary_type text,
  segment text not null check (segment in ('office','medical','school','partner')),
  buyer_type text check (buyer_type ~ '^[a-z_]{2,40}$'),
  fit_score smallint check (fit_score between 0 and 100),
  distance_miles numeric(5,1) not null check (distance_miles >= 0 and distance_miles <= 30),
  radius_band smallint not null check (radius_band in (10,20,30)),
  status text not null default 'new' check (status in ('new','researching','contact_found','queued','contacted','won','not_a_fit')),
  latitude double precision,
  longitude double precision,
  location_fetched_at timestamptz,
  created_at timestamptz not null default now(),
  unique (restaurant_id, google_place_id)
);

-- Email verification results (Reoon power mode statuses).
create table lcc.sales_email_checks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references lcc.orgs(id) on delete cascade,
  contact_id uuid references lcc.contacts(id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) <= 320),
  provider text not null default 'reoon' check (provider in ('reoon')),
  status text not null check (status in ('safe','invalid','disabled','disposable','inbox_full','catch_all','role_account','spamtrap','unknown')),
  checked_at timestamptz not null default now()
);

create index on lcc.profiles (auth_user_id);
create index on lcc.contacts (account_id);
create index on lcc.sales_prospects (restaurant_id, radius_band);
create index on lcc.sales_email_checks (email, checked_at desc);

-- Which orgs the signed-in person works in (internal roles only).
create function lcc_private.my_org_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.org_id from lcc.profiles p
  where p.auth_user_id = auth.uid() and p.role in ('owner','admin','member')
$$;
revoke all on function lcc_private.my_org_ids() from public;
grant usage on schema lcc_private to authenticated;
grant execute on function lcc_private.my_org_ids() to authenticated;

alter table lcc.orgs enable row level security;
alter table lcc.profiles enable row level security;
alter table lcc.accounts enable row level security;
alter table lcc.locations enable row level security;
alter table lcc.contacts enable row level security;
alter table lcc.sales_restaurants enable row level security;
alter table lcc.sales_prospects enable row level security;
alter table lcc.sales_email_checks enable row level security;

create policy orgs_team_read on lcc.orgs for select to authenticated using (id in (select lcc_private.my_org_ids()));
create policy profiles_self_read on lcc.profiles for select to authenticated using (auth_user_id = auth.uid() or org_id in (select lcc_private.my_org_ids()));

create policy accounts_team on lcc.accounts for all to authenticated using (org_id in (select lcc_private.my_org_ids())) with check (org_id in (select lcc_private.my_org_ids()));
create policy locations_team on lcc.locations for all to authenticated using (org_id in (select lcc_private.my_org_ids())) with check (org_id in (select lcc_private.my_org_ids()));
create policy contacts_team on lcc.contacts for all to authenticated using (org_id in (select lcc_private.my_org_ids())) with check (org_id in (select lcc_private.my_org_ids()));
create policy sales_restaurants_team on lcc.sales_restaurants for all to authenticated using (org_id in (select lcc_private.my_org_ids())) with check (org_id in (select lcc_private.my_org_ids()));
create policy sales_prospects_team on lcc.sales_prospects for all to authenticated using (org_id in (select lcc_private.my_org_ids())) with check (
  org_id in (select lcc_private.my_org_ids())
  and exists (select 1 from lcc.sales_restaurants r where r.id = restaurant_id and r.org_id = sales_prospects.org_id)
);
create policy sales_email_checks_team_read on lcc.sales_email_checks for select to authenticated using (org_id in (select lcc_private.my_org_ids()));

revoke all on lcc.orgs, lcc.profiles from anon, authenticated;
grant select on lcc.orgs, lcc.profiles to authenticated;
revoke all on lcc.accounts, lcc.locations, lcc.contacts, lcc.sales_restaurants, lcc.sales_prospects, lcc.sales_email_checks from anon;
grant select, insert, update, delete on lcc.accounts, lcc.locations, lcc.contacts, lcc.sales_restaurants, lcc.sales_prospects to authenticated;
revoke all on lcc.sales_email_checks from authenticated;
grant select on lcc.sales_email_checks to authenticated;

-- Google Places terms: coordinates may be cached for 30 days. Run daily (pg_cron) or by hand.
create function lcc_private.forget_stale_google_locations() returns integer
language plpgsql security definer set search_path = '' as $$
declare cleared integer := 0; n integer;
begin
  update lcc.sales_restaurants set latitude = null, longitude = null, location_fetched_at = null
  where location_fetched_at < now() - interval '30 days';
  get diagnostics n = row_count; cleared := cleared + n;
  update lcc.sales_prospects set latitude = null, longitude = null, location_fetched_at = null
  where location_fetched_at < now() - interval '30 days';
  get diagnostics n = row_count; cleared := cleared + n;
  return cleared;
end $$;
revoke all on function lcc_private.forget_stale_google_locations() from public;

-- Monthly usage cap for Google Places API (New), so testing stays inside the free tier.
-- One row per billing month (Pacific time, matching Google Cloud billing) and SKU.
-- Each call reserves a unit before the network request; a refused reservation means
-- Google is never called. Failed calls still count, which errs on the side of staying free.
create table lcc_private.google_places_usage (
 month date not null,
 sku text not null check (sku in ('nearby_pro','details_enterprise','text_pro')),
 used integer not null default 0 check (used >= 0),
 updated_at timestamptz not null default clock_timestamp(),
 primary key (month, sku)
);
alter table lcc_private.google_places_usage enable row level security;
revoke all on lcc_private.google_places_usage from public, anon, authenticated, service_role;

create function lcc.reserve_google_places_call(target_sku text, monthly_cap integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
 billing_month date := date_trunc('month', clock_timestamp() at time zone 'America/Los_Angeles')::date;
 reserved boolean;
begin
 if target_sku is null or target_sku not in ('nearby_pro','details_enterprise','text_pro') then
  raise exception 'Unknown Google Places SKU' using errcode = '22023';
 end if;
 if monthly_cap is null or monthly_cap < 0 or monthly_cap > (case target_sku when 'details_enterprise' then 1000 else 5000 end) then
  raise exception 'Google Places cap must stay within the free tier' using errcode = '22023';
 end if;
 insert into lcc_private.google_places_usage (month, sku) values (billing_month, target_sku) on conflict do nothing;
 update lcc_private.google_places_usage
    set used = used + 1, updated_at = clock_timestamp()
  where month = billing_month and sku = target_sku and used < monthly_cap
 returning true into reserved;
 return coalesce(reserved, false);
end $$;
revoke all on function lcc.reserve_google_places_call(text, integer) from public, anon, authenticated;
grant execute on function lcc.reserve_google_places_call(text, integer) to service_role;

-- Read-only usage for the Cate team console and for checking the cap.
create function lcc.google_places_usage_this_month()
returns table (sku text, used integer) language sql stable security definer set search_path = '' as $$
 select u.sku, u.used from lcc_private.google_places_usage u
  where u.month = date_trunc('month', clock_timestamp() at time zone 'America/Los_Angeles')::date
$$;
revoke all on function lcc.google_places_usage_this_month() from public, anon, authenticated;
grant execute on function lcc.google_places_usage_this_month() to service_role;

-- The beta's server functions (service role) read the team list to check access.
grant select on all tables in schema lcc to service_role;
