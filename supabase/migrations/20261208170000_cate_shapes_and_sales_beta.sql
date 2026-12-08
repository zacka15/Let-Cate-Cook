-- Let Cate Cook beta: its own database, separate from the live Cate app.
-- Base tables copy Cate's shapes (orgs, profiles, accounts, locations, contacts)
-- so this work can merge into Cate later. Sales tables are prefixed sales_.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 200),
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  auth_user_id uuid not null unique,
  role text not null default 'member' check (role in ('owner','admin','member','viewer')),
  name text,
  email text,
  created_at timestamptz not null default now()
);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 300),
  type text,
  website text check (website is null or char_length(website) <= 2000),
  phone text,
  address text,
  google_place_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  name text not null,
  brand text,
  address text,
  phone text,
  website text,
  created_at timestamptz not null default now()
);

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  account_id uuid references public.accounts(id) on delete cascade,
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
create table public.sales_restaurants (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  location_id uuid references public.locations(id) on delete set null,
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
  -- Google lets us keep coordinates for 30 days only; see private.forget_stale_google_locations().
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  location_fetched_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, google_place_id)
);

-- Organizations found around a restaurant (10, 20 or 30 miles).
create table public.sales_prospects (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  restaurant_id uuid not null references public.sales_restaurants(id) on delete cascade,
  account_id uuid references public.accounts(id) on delete set null,
  google_place_id text not null,
  name text not null,
  address text,
  google_maps_uri text,
  primary_type text,
  segment text not null check (segment in ('office','medical','school','partner')),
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
create table public.sales_email_checks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) <= 320),
  provider text not null default 'reoon' check (provider in ('reoon')),
  status text not null check (status in ('safe','invalid','disabled','disposable','inbox_full','catch_all','role_account','spamtrap','unknown')),
  checked_at timestamptz not null default now()
);

create index on public.profiles (auth_user_id);
create index on public.contacts (account_id);
create index on public.sales_prospects (restaurant_id, radius_band);
create index on public.sales_email_checks (email, checked_at desc);

-- Which orgs the signed-in person works in (internal roles only).
create function private.my_org_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.org_id from public.profiles p
  where p.auth_user_id = auth.uid() and p.role in ('owner','admin','member')
$$;
revoke all on function private.my_org_ids() from public;
grant usage on schema private to authenticated;
grant execute on function private.my_org_ids() to authenticated;

alter table public.orgs enable row level security;
alter table public.profiles enable row level security;
alter table public.accounts enable row level security;
alter table public.locations enable row level security;
alter table public.contacts enable row level security;
alter table public.sales_restaurants enable row level security;
alter table public.sales_prospects enable row level security;
alter table public.sales_email_checks enable row level security;

create policy orgs_team_read on public.orgs for select to authenticated using (id in (select private.my_org_ids()));
create policy profiles_self_read on public.profiles for select to authenticated using (auth_user_id = auth.uid() or org_id in (select private.my_org_ids()));

create policy accounts_team on public.accounts for all to authenticated using (org_id in (select private.my_org_ids())) with check (org_id in (select private.my_org_ids()));
create policy locations_team on public.locations for all to authenticated using (org_id in (select private.my_org_ids())) with check (org_id in (select private.my_org_ids()));
create policy contacts_team on public.contacts for all to authenticated using (org_id in (select private.my_org_ids())) with check (org_id in (select private.my_org_ids()));
create policy sales_restaurants_team on public.sales_restaurants for all to authenticated using (org_id in (select private.my_org_ids())) with check (org_id in (select private.my_org_ids()));
create policy sales_prospects_team on public.sales_prospects for all to authenticated using (org_id in (select private.my_org_ids())) with check (
  org_id in (select private.my_org_ids())
  and exists (select 1 from public.sales_restaurants r where r.id = restaurant_id and r.org_id = sales_prospects.org_id)
);
create policy sales_email_checks_team_read on public.sales_email_checks for select to authenticated using (org_id in (select private.my_org_ids()));

revoke all on public.orgs, public.profiles from anon, authenticated;
grant select on public.orgs, public.profiles to authenticated;
revoke all on public.accounts, public.locations, public.contacts, public.sales_restaurants, public.sales_prospects, public.sales_email_checks from anon;
grant select, insert, update, delete on public.accounts, public.locations, public.contacts, public.sales_restaurants, public.sales_prospects to authenticated;
revoke all on public.sales_email_checks from authenticated;
grant select on public.sales_email_checks to authenticated;

-- Google Places terms: coordinates may be cached for 30 days. Run daily (pg_cron) or by hand.
create function private.forget_stale_google_locations() returns integer
language plpgsql security definer set search_path = '' as $$
declare cleared integer := 0; n integer;
begin
  update public.sales_restaurants set latitude = null, longitude = null, location_fetched_at = null
  where location_fetched_at < now() - interval '30 days';
  get diagnostics n = row_count; cleared := cleared + n;
  update public.sales_prospects set latitude = null, longitude = null, location_fetched_at = null
  where location_fetched_at < now() - interval '30 days';
  get diagnostics n = row_count; cleared := cleared + n;
  return cleared;
end $$;
revoke all on function private.forget_stale_google_locations() from public;
