-- Only a digest is provisioned, outside this migration. No privileges for API roles.
create table prism.bridge(digest bytea primary key);
alter table prism.bridge enable row level security;
revoke all on prism.bridge from public,anon,authenticated;
create function public.prism_tool(mail text,op text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare w uuid; u uuid; consent text; kind text; result jsonb; rec uuid; changed boolean:=op in ('create_contact','create_deal','create_task','update_deal_stage'); token text:=current_setting('request.headers',true)::jsonb->>'x-prism-proof';
begin
if token is null or length(token)<>64 or not exists(select from prism.bridge where digest=sha256(convert_to(token,'UTF8'))) then raise insufficient_privilege; end if;
select ws.id,p.id,s.access_mode into w,u,consent from auth.users p
join public.workspaces ws on ws.owner_id=p.id join public.memberships m on m.workspace=ws.id and m.person=p.id and m.role='owner'
join public.settings s on s.workspace=ws.id
where lower(p.email)=lower(mail) and p.email_confirmed_at is not null and p.deleted_at is null and (p.banned_until is null or p.banned_until<now()) for update of ws,s;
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
