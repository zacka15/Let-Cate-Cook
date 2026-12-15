-- The same buyer location can be discovered by multiple kitchens, but only
-- one can own active outreach at a time. Preserve all historical wins.
create unique index lcc_one_active_pitch_per_place
  on lcc.sales_prospects (org_id, google_place_id)
  where status in ('queued','contacted');

-- Store the same per-prospect result the browser uses in Preview.
alter table lcc.sales_prospects add column if not exists research jsonb
  check (research is null or jsonb_typeof(research) = 'object');

-- Explicit onboarding links. Names, cuisine and shared owners do not prove
-- that a sales restaurant and a Cate location are the same branch.
create table lcc_private.cate_location_links (
  restaurant_id uuid primary key references lcc.sales_restaurants(id) on delete cascade,
  cate_location_id uuid not null
);
alter table lcc_private.cate_location_links enable row level security;
revoke all on lcc_private.cate_location_links from public, anon, authenticated, service_role;

create function lcc.team_location_map(target_org uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(r.id, p.cate_location_id), '{}'::jsonb)
  from lcc.sales_restaurants r
  left join lcc_private.cate_location_links p on p.restaurant_id=r.id
  where r.org_id=target_org
$$;
revoke all on function lcc.team_location_map(uuid) from public, anon, authenticated;
grant execute on function lcc.team_location_map(uuid) to service_role;

-- Reoon has a separate monthly budget. Reserve before sending a request,
-- including retries, so parallel requests cannot spend the same credit.
create table lcc_private.reoon_usage (
  month date primary key,
  used integer not null check (used >= 0)
);
alter table lcc_private.reoon_usage enable row level security;
revoke all on lcc_private.reoon_usage from public, anon, authenticated, service_role;

create function lcc.reserve_reoon_call(monthly_cap integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  billing_month date := date_trunc('month', clock_timestamp() at time zone 'America/Los_Angeles')::date;
begin
  if monthly_cap is null or monthly_cap not between 0 and 10000 then
    raise exception 'Invalid Reoon budget' using errcode = '22023';
  end if;
  if monthly_cap = 0 then return false; end if;
  insert into lcc_private.reoon_usage as u (month, used) values (billing_month, 1)
    on conflict (month) do update set used = u.used + 1 where u.used < monthly_cap;
  return found;
end $$;

create function lcc.reoon_usage_this_month()
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce((select u.used from lcc_private.reoon_usage u
    where u.month = date_trunc('month', current_timestamp at time zone 'America/Los_Angeles')::date), 0)
$$;

revoke all on function lcc.reserve_reoon_call(integer) from public, anon, authenticated;
revoke all on function lcc.reoon_usage_this_month() from public, anon, authenticated;
grant execute on function lcc.reserve_reoon_call(integer) to service_role;
grant execute on function lcc.reoon_usage_this_month() to service_role;
