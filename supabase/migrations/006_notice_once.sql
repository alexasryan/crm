-- Dedupe new public tender contacts within each team, including concurrent accepts.
create unique index prism_team_notice_once on prism.items(team, (split_part(note,E'\n',1)))
where kind='Contacts' and not removed
  and split_part(note,E'\n',1) ~ '^https://www[.]find-tender[.]service[.]gov[.]uk/Notice/[0-9]{6}-[0-9]{4}$';

-- A single serialized reservation covers every Edge isolate. No raw request data.
create table prism.prospect_budget (
  person uuid not null,
  operation text not null check(operation in ('search','qualify')),
  used_on date not null,
  last_use timestamptz not null,
  uses integer not null,
  primary key(person,operation)
);
alter table prism.prospect_budget enable row level security;
revoke all on prism.prospect_budget from public,anon,authenticated;
create function public.reserve_prospect(operation_name text, destination uuid default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  stamp timestamptz;
  today_utc date;
  prior prism.prospect_budget%rowtype;
begin
  if actor is null or operation_name is null or operation_name not in ('search','qualify')
    or not exists(select from public.memberships m join public.workspaces w on w.id=m.workspace
      where m.person=actor and m.role='owner' and w.owner_id=actor)
  then raise insufficient_privilege; end if;
  if destination is not null and
    (prism.team_call(actor,false,'rights',jsonb_build_object('team',destination,'kind','Contacts'))->>'add')::boolean is not true
  then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(641735,case when operation_name='search' then 1 else 2 end);
  stamp:=clock_timestamp();
  today_utc:=(stamp at time zone 'UTC')::date;
  select * into prior from prism.prospect_budget where person=actor and operation=operation_name;
  if prior.last_use>stamp-interval '1 minute' or (prior.used_on=today_utc and prior.uses>=10)
    or (select coalesce(sum(uses),0) from prism.prospect_budget where used_on=today_utc and operation=operation_name)>=50
  then return false;end if;
  insert into prism.prospect_budget values(actor,operation_name,today_utc,stamp,case when prior.used_on=today_utc then prior.uses+1 else 1 end)
    on conflict(person,operation) do update set used_on=excluded.used_on,last_use=excluded.last_use,uses=excluded.uses;
  return true;
end $$;
revoke all on function public.reserve_prospect(text,uuid) from public,anon;
grant execute on function public.reserve_prospect(text,uuid) to authenticated;
