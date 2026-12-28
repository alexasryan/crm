-- Pairing v1. API clients never see the private tables. No account backfill.
create table prism.pairing (
 workspace uuid primary key references public.workspaces on delete cascade,
 account uuid unique not null references auth.users on delete cascade,
 challenge bytea unique, expires timestamptz, issued timestamptz not null default clock_timestamp(),
 subject_hash bytea unique, paired timestamptz,
 check((challenge is not null and expires is not null and subject_hash is null and paired is null)
 or (challenge is null and expires is null and subject_hash is not null and paired is not null))
);
create table prism.try_window (
 subject_hash bytea primary key, started timestamptz not null, attempts int not null
);
alter table prism.pairing enable row level security;
alter table prism.try_window enable row level security;
revoke all on prism.pairing, prism.try_window from public,anon,authenticated,service_role;

-- Only the verified owner issues a challenge. The browser sends only its digest.
create function public.prism_pair(action text, fingerprint text default null) returns text
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); w uuid; consent text; existing prism.pairing;
begin
select ws.id,s.access_mode into w,consent from auth.users p
 join public.workspaces ws on ws.owner_id=p.id
 join public.settings s on s.workspace=ws.id
 join public.memberships m on m.person=p.id and m.workspace=ws.id and m.role='owner'
 where p.id=u and p.email_confirmed_at is not null and p.deleted_at is null and (p.banned_until is null or p.banned_until<now())
 for update of ws,s;
if w is null then raise insufficient_privilege;end if;
select * into existing from prism.pairing where workspace=w and account=u for update;
if action='status' then
 return case when existing.paired is not null then 'linked' when existing.expires>clock_timestamp() then 'pending' else 'none' end;
elsif action='cancel' then
 delete from prism.pairing where workspace=w and account=u;
 insert into public.audit_log(workspace,actor,action) values(w,u,'ChatGPT · unlinked');
 return 'none';
elsif action='issue' and consent in ('read','write') and existing.paired is null and fingerprint~'^[0-9a-f]{64}$' then
 if existing.issued>clock_timestamp()-interval '30 seconds' then return 'slow'; end if;
 insert into prism.pairing(workspace,account,challenge,expires)
 values(w,u,decode(fingerprint,'hex'),clock_timestamp()+interval '5 minutes')
 on conflict(workspace) do update set challenge=excluded.challenge,expires=excluded.expires,issued=clock_timestamp()
 where prism.pairing.account=u and prism.pairing.subject_hash is null;
 if not found then raise insufficient_privilege;end if;
 insert into public.audit_log(workspace,actor,action) values(w,u,'ChatGPT · challenge');
 return 'pending';
end if;
raise insufficient_privilege;
end $$;
revoke all on function public.prism_pair(text,text) from public,anon;
grant execute on function public.prism_pair(text,text) to authenticated;

create function prism.revoke_pair() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.access_mode='off' then delete from prism.pairing where workspace=new.workspace;end if;
 return new;
end $$;
create trigger prism_pair_off after update of access_mode on public.settings for each row execute function prism.revoke_pair();

create function public.prism_redeem(subject text, fingerprint text) returns text
language plpgsql security definer set search_path='' as $$
declare token text:=current_setting('request.headers',true)::jsonb->>'x-prism-proof';
 h bytea:=sha256(convert_to(subject,'UTF8')); hits int; w uuid; u uuid;
begin
 if token is null or length(token)<>64 or not exists(select from prism.bridge where digest=sha256(convert_to(token,'UTF8')))
 or subject is null or length(subject) not between 1 and 256 then raise insufficient_privilege; end if;
 insert into prism.try_window as tw values(h,clock_timestamp(),1)
 on conflict(subject_hash) do update set
 attempts=case when tw.started<=clock_timestamp()-interval '10 minutes' then 1 else least(tw.attempts+1,6) end,
 started=case when tw.started<=clock_timestamp()-interval '10 minutes' then clock_timestamp() else tw.started end
 returning attempts into hits;
 -- Return errors as values so unsuccessful attempts are committed.
 if hits>5 then return 'slow';end if;
 if fingerprint is null or fingerprint!~'^[0-9a-f]{64}$' or exists(select from prism.pairing where subject_hash=h) then return 'invalid';end if;
 select ws.id,p.id into w,u from prism.pairing l
 join public.workspaces ws on ws.id=l.workspace and ws.owner_id=l.account
 join public.settings s on s.workspace=ws.id
 join auth.users p on p.id=l.account
 join public.memberships m on m.workspace=ws.id and m.person=p.id and m.role='owner'
 where l.challenge=decode(fingerprint,'hex') and l.expires>clock_timestamp() and s.access_mode in ('read','write')
 and p.email_confirmed_at is not null and p.deleted_at is null and (p.banned_until is null or p.banned_until<now())
 for update of ws,s;
 if w is null then return 'invalid';end if;
 update prism.pairing set challenge=null,expires=null,subject_hash=h,paired=clock_timestamp()
 where workspace=w and account=u and challenge=decode(fingerprint,'hex') and expires>clock_timestamp();
 if not found then return 'invalid';end if;
 insert into public.audit_log(workspace,actor,action) values(w,u,'ChatGPT · linked');
 return 'linked';
end $$;
revoke all on function public.prism_redeem(text,text) from public,authenticated;
grant execute on function public.prism_redeem(text,text) to anon;

-- Retire the email-based RPC entirely. No client-selected identity.
drop function public.prism_tool(text,text,jsonb);
create function public.prism_tool(subject text,op text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare w uuid; u uuid; consent text; kind text; result jsonb; rec uuid; changed boolean:=op in ('create_contact','create_deal','create_task','update_deal_stage'); token text:=current_setting('request.headers',true)::jsonb->>'x-prism-proof';
begin
if token is null or length(token)<>64 or not exists(select from prism.bridge where digest=sha256(convert_to(token,'UTF8'))) then raise insufficient_privilege; end if;
select ws.id,p.id,s.access_mode into w,u,consent from auth.users p
join public.workspaces ws on ws.owner_id=p.id join public.memberships m on m.workspace=ws.id and m.person=p.id and m.role='owner'
join public.settings s on s.workspace=ws.id
join prism.pairing l on l.workspace=ws.id and l.account=p.id
where l.subject_hash=sha256(convert_to(subject,'UTF8')) and p.email_confirmed_at is not null and p.deleted_at is null and (p.banned_until is null or p.banned_until<now()) for update of ws,s,l;
if w is null or consent='off' or (changed and (consent<>'write' or args->'confirmed' is distinct from 'true'::jsonb)) then raise insufficient_privilege;end if;
kind:=case when op in ('list_contacts','search_contacts','get_contact','create_contact') then 'Contacts'
when op in ('list_deals','search_deals','get_deal','create_deal','update_deal_stage') then 'Deals'
when op in ('list_tasks','list_calendar_events','create_task') then 'Tasks'
when op='list_companies' then 'Companies' end;
if op='get_dashboard_summary' then
select jsonb_build_object('contacts',count(*) filter(where type='Contacts'),'open_deals',count(*) filter(where type='Deals' and status not in ('Closed won','Lost')),'won_usd',coalesce(sum(amount) filter(where status='Closed won'),0),'tasks',count(*) filter(where type='Tasks' and status='Open')) into result from public.records where workspace=w;
elsif kind is null then raise insufficient_privilege;
elsif changed then
if op='update_deal_stage' then
update public.records set status=args->>'stage' where workspace=w and type='Deals' and id=(args->>'id')::uuid returning id into rec;
if rec is null then raise insufficient_privilege;end if;
else
if (select count(*) from public.records where workspace=w)>=2500 then raise exception 'limit'; end if;
insert into public.records(workspace,type,name,status,day,amount) values(w,kind,args->>'name',case when kind='Tasks' then 'Open' else 'Lead' end,coalesce((args->>'day')::date,current_date),coalesce((args->>'amount')::bigint,0)) returning id into rec;
end if;
update public.workspaces set revision=revision+1 where id=w;
result:=jsonb_build_object('id',rec,'saved',true);
else
select coalesce(jsonb_agg(to_jsonb(t)),'[]') into result from
(select id,name,status,day,case when kind='Deals' then amount end usd,case when kind='Tasks' then time end due_time from public.records
where workspace=w and type=kind and (not(args?'id') or id=(args->>'id')::uuid)
and (not(args?'day') or day=(args->>'day')::date)
and strpos(lower(name),lower(coalesce(args->>'query','')))>0
order by day,id limit least(25,coalesce((args->>'limit')::int,10)) offset least(2500,coalesce((args->>'offset')::int,0))) t;
end if;
insert into public.audit_log(workspace,actor,action) values(w,u,'ChatGPT · '||op);
return result;
end $$;
revoke all on function public.prism_tool(text,text,jsonb) from public,authenticated;
grant execute on function public.prism_tool(text,text,jsonb) to anon;
