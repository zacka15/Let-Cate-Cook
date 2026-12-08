-- Monthly usage cap for Google Places API (New), so testing stays inside the free tier.
-- One row per billing month (Pacific time, matching Google Cloud billing) and SKU.
-- Each call reserves a unit before the network request; a refused reservation means
-- Google is never called. Failed calls still count, which errs on the side of staying free.
create table private.google_places_usage (
 month date not null,
 sku text not null check (sku in ('nearby_pro','details_enterprise')),
 used integer not null default 0 check (used >= 0),
 updated_at timestamptz not null default clock_timestamp(),
 primary key (month, sku)
);
alter table private.google_places_usage enable row level security;
revoke all on private.google_places_usage from public, anon, authenticated, service_role;

create function public.reserve_google_places_call(target_sku text, monthly_cap integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
 billing_month date := date_trunc('month', clock_timestamp() at time zone 'America/Los_Angeles')::date;
 reserved boolean;
begin
 if target_sku is null or target_sku not in ('nearby_pro','details_enterprise') then
  raise exception 'Unknown Google Places SKU' using errcode = '22023';
 end if;
 if monthly_cap is null or monthly_cap < 0 or monthly_cap > (case target_sku when 'nearby_pro' then 5000 else 1000 end) then
  raise exception 'Google Places cap must stay within the free tier' using errcode = '22023';
 end if;
 insert into private.google_places_usage (month, sku) values (billing_month, target_sku) on conflict do nothing;
 update private.google_places_usage
    set used = used + 1, updated_at = clock_timestamp()
  where month = billing_month and sku = target_sku and used < monthly_cap
 returning true into reserved;
 return coalesce(reserved, false);
end $$;
revoke all on function public.reserve_google_places_call(text, integer) from public, anon, authenticated;
grant execute on function public.reserve_google_places_call(text, integer) to service_role;

-- Read-only usage for the Cate team console and for checking the cap.
create function public.google_places_usage_this_month()
returns table (sku text, used integer) language sql stable security definer set search_path = '' as $$
 select u.sku, u.used from private.google_places_usage u
  where u.month = date_trunc('month', clock_timestamp() at time zone 'America/Los_Angeles')::date
$$;
revoke all on function public.google_places_usage_this_month() from public, anon, authenticated;
grant execute on function public.google_places_usage_this_month() to service_role;
