-- Internal, append-only event history. A referral can credit a tasting without
-- combining the host, the ordering organization and the paying contact.
create table lcc.sales_activities (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  org_id uuid not null references lcc.orgs(id),
  prospect_id uuid not null references lcc.sales_prospects(id),
  recorded_by uuid not null default auth.uid(),
  created_at timestamptz not null default clock_timestamp(),
  happened_on date not null,
  kind text not null check (kind in ('note','approved','outbound','reply','hold','resume','scheduled','drop','order','closed','opt_out')),
  note text not null default '' check (length(note)<=4000),
  contact_name text check (length(contact_name) between 1 and 200),
  recipient text check (length(recipient) between 3 and 320),
  next_on date,
  amount_cents integer check (amount_cents>=0),
  order_ref text check (length(order_ref) between 1 and 150),
  sample_id uuid references lcc.sales_activities(id),
  source_key text check (length(source_key) between 1 and 500),
  check (next_on is null or next_on>=happened_on),
  check (kind <> 'scheduled' or next_on is not null),
  check (kind <> 'approved' or (recipient is not null and length(trim(note))>0)),
  check (kind <> 'note' or length(trim(note))>0),
  check (kind in ('order','drop') or amount_cents is null),
  constraint lcc_order_requires_payer check (kind <> 'order' or (contact_name is not null and contact_name ~ '[^[:space:]]')),
  check ((kind='order' and amount_cents is not null and amount_cents>0 and order_ref is not null)
      or (kind<>'order' and sample_id is null and order_ref is null)),
  check (kind='reply' or source_key is null)
);
create index on lcc.sales_activities (prospect_id,seq desc);
create unique index lcc_one_order on lcc.sales_activities (org_id,lower(order_ref)) where order_ref is not null;
create unique index lcc_one_source on lcc.sales_activities (org_id,source_key) where source_key is not null;
alter table lcc.sales_activities enable row level security;
revoke all on lcc.sales_activities from public, anon, authenticated;
grant select on lcc.sales_activities to authenticated, service_role;
create policy read_history on lcc.sales_activities for select to authenticated
  using (org_id in (select lcc_private.my_org_ids()));

-- Keep an explicit opt-out distinct from a sales rep's "not a fit".
-- The flag follows all copies of this Place in this team, including future imports.
create table lcc_private.suppressed_places (
  org_id uuid not null, google_place_id text not null, primary key(org_id,google_place_id)
);
alter table lcc_private.suppressed_places enable row level security;
revoke all on lcc_private.suppressed_places from public, anon, authenticated, service_role;

create function lcc_private.guard_place() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and (old.org_id,old.restaurant_id,old.google_place_id,old.id)
    is distinct from (new.org_id,new.restaurant_id,new.google_place_id,new.id) then
    raise exception 'Cannot reassign a prospect';
  end if;
  if exists(select 1 from lcc_private.suppressed_places where org_id=new.org_id and google_place_id=new.google_place_id) then
    if tg_op='UPDATE' and new.status<>'not_a_fit' then raise exception 'This location opted out'; end if;
    new.status:='not_a_fit';
  end if;
  return new;
end $$;
revoke all on function lcc_private.guard_place() from public,anon,authenticated;
create trigger lcc_guard_place before insert or update on lcc.sales_prospects
for each row execute function lcc_private.guard_place();

create function lcc.record_activity(target uuid, expected_status text, expected_seq bigint, entry jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  p lcc.sales_prospects%rowtype;
  action text := entry->>'kind';
  event_day date := (entry->>'happened_on')::date;
  linked uuid := (entry->>'sample_id')::uuid;
  destination text := lower(nullif(trim(entry->>'recipient'),''));
  saved uuid;
  last_action text;
  resume_on date;
  today date := (clock_timestamp() at time zone 'America/Chicago')::date;
begin
  select * into p from lcc.sales_prospects where id=target and org_id in (select lcc_private.my_org_ids()) for update;
  if not found then raise exception 'Unknown prospect' using errcode='42501'; end if;
  if p.status is distinct from expected_status or expected_seq is distinct from
      (select coalesce(max(seq),0) from lcc.sales_activities where prospect_id=target) then
    raise exception 'Refresh history before recording' using errcode='40001';
  end if;
  if event_day > today or not isfinite(event_day) or not isfinite(coalesce((entry->>'next_on')::date,today)) then
    raise exception 'Invalid activity date';
  end if;
  if linked is not null and not exists (
    select 1 from lcc.sales_activities where id=linked and prospect_id=target and kind='drop' and happened_on<=event_day
  ) then raise exception 'Choose an earlier completed tasting for this prospect'; end if;
  if action in ('approved','outbound','scheduled','drop','resume') then
    if p.status='not_a_fit' then raise exception 'Outreach stopped'; end if;
    select kind, next_on into last_action,resume_on from lcc.sales_activities
      where prospect_id=target and kind in ('hold','resume','closed') order by seq desc limit 1;
    if last_action='hold' and action<>'resume' and (resume_on is null or resume_on>today) then
      raise exception 'Outreach on hold';
    end if;
  end if;
  if action='approved' and (destination is null or p.research->'verified'->destination->>'status' is distinct from 'safe'
     or p.research->'verified'->destination->'safe' is distinct from 'true'::jsonb
     or not exists (select 1 from jsonb_array_elements(p.research->'emails') u
       where u->>'email'=destination and u->'onDomain'='true'::jsonb)) then
    raise exception 'Verify the recipient first';
  end if;
  insert into lcc.sales_activities(org_id,prospect_id,happened_on,kind,note,contact_name,recipient,next_on,
    amount_cents,order_ref,sample_id,source_key)
  values(p.org_id,target,event_day,action,trim(coalesce(entry->>'note','')),nullif(trim(entry->>'contact_name'),''),
    destination,(entry->>'next_on')::date,(entry->>'amount_cents')::integer,nullif(trim(entry->>'order_ref'),''),linked,
    nullif(trim(entry->>'source_key'),'')) returning id into saved;

  if action='opt_out' then
    insert into lcc_private.suppressed_places values(p.org_id,p.google_place_id) on conflict do nothing;
    update lcc.sales_prospects set status='not_a_fit' where org_id=p.org_id and google_place_id=p.google_place_id;
  elsif action='closed' then
    update lcc.sales_prospects set status='not_a_fit' where id=target;
  elsif p.status not in ('won','not_a_fit') then
    update lcc.sales_prospects set status=case
      when action='order' then 'won'
      when action='approved' and status<>'contacted' then 'queued'
      when action in ('outbound','reply','hold','scheduled','drop') then 'contacted'
      else status end where id=target;
  end if;
  return saved;
end $$;
revoke all on function lcc.record_activity(uuid,text,bigint,jsonb) from public,anon;
grant execute on function lcc.record_activity(uuid,text,bigint,jsonb) to authenticated;
