begin;
create schema prism;
revoke all on schema prism from public;
create table public.profiles(id uuid primary key references auth.users on delete cascade);
create table public.workspaces(id uuid primary key default gen_random_uuid(),owner_id uuid unique not null references profiles on delete cascade,revision bigint not null default 0,currency text not null default 'USD' check(currency='USD'));
create table public.memberships(workspace uuid references workspaces on delete cascade,person uuid unique references profiles on delete cascade,role text not null default 'owner' check(role in ('owner','admin','member')),primary key(workspace,person));
create table public.settings(workspace uuid primary key references workspaces on delete cascade,lang text check(lang in ('ru','en')),dark boolean default false not null,goal bigint default 600000 not null check(goal between 1 and 999999999),access_mode text default 'off' not null check(access_mode in ('off','read','write')));
create table public.pipeline_stages(status text primary key,probability int not null check(probability between 0 and 100));
insert into pipeline_stages values ('Lead',15),('Qualified',35),('Proposal',60),('Negotiation',80),('Closed won',100),('Lost',0);
create table public.records(
 workspace uuid references workspaces on delete cascade,id uuid default gen_random_uuid(),type text not null,name text not null check(length(trim(name)) between 1 and 100),
 company uuid,contact uuid,amount bigint not null default 0 check(amount between 0 and 999999999 and (type in ('Quotes','Deals') or amount=0)),
 status text not null,day date not null check(day between date '0001-01-01' and date '9999-12-31'),time text not null default '12:00' check(time~'^([01][0-9]|2[0-3]):[0-5][0-9]$'),note text not null default '' check(length(note)<=3000),
 company_type text generated always as ('Companies'::text) stored,contact_type text generated always as ('Contacts'::text) stored,
 stage text generated always as (case when type='Deals' then status end) stored references pipeline_stages,
 primary key(workspace,id),unique(workspace,id,type),
 foreign key(workspace,company,company_type) references records(workspace,id,type) deferrable initially deferred,
 foreign key(workspace,contact,contact_type) references records(workspace,id,type) deferrable initially deferred,
 check(type<>'Companies' or company is null),check(type not in ('Contacts','Companies') or contact is null),
 check(case type when 'Contacts' then status in ('Lead','Customer','Qualified','At risk') when 'Companies' then status in ('Prospect','Client','Partner') when 'Deals' then true when 'Tasks' then status in ('Open','Done') when 'Inbox' then status in ('Unread','Read') when 'Quotes' then status in ('Draft','Accepted','Declined') else false end));
create index by_day on records(workspace,type,day);
create index by_company on records(workspace,company);
create index by_contact on records(workspace,contact);
create table public.audit_log(id bigint generated always as identity primary key,workspace uuid references workspaces on delete cascade,actor uuid,action text not null,created_at timestamptz default now());
create index audit_recent on audit_log(workspace,created_at desc);
create function prism.bootstrap() returns trigger language plpgsql security definer set search_path='' as $$
declare w uuid;
begin
 insert into public.profiles values(new.id);
 insert into public.workspaces(owner_id) values(new.id) returning id into w;
 insert into public.memberships(workspace,person) values(w,new.id);
 insert into public.settings(workspace) values(w);
 return new;
end $$;
create trigger prism_signup after insert on auth.users for each row execute function prism.bootstrap();
do $$ declare t text;
begin
 foreach t in array array['profiles','memberships','workspaces','settings','records','pipeline_stages','audit_log'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 end loop;
 foreach t in array array['settings','records','audit_log'] loop
 execute format('create policy tenant_read on public.%I for select to authenticated using(workspace in (select workspace from public.memberships where person=(select auth.uid())))',t);
 end loop;
 foreach t in array array['contacts','companies','deals','tasks','inbox','quotes','calendar_events'] loop
 execute format('create view public.%I with(security_invoker=true) as select * from public.records where type=%L',t,case when t='calendar_events' then 'Tasks' else initcap(t) end);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 end loop;
end $$;
create policy self on profiles for select to authenticated using(id=(select auth.uid()));
create policy self on memberships for select to authenticated using(person=(select auth.uid()));
create policy self on workspaces for select to authenticated using(id in(select workspace from memberships where person=(select auth.uid())));
create policy stages on pipeline_stages for select to authenticated using((select auth.uid()) is not null);
-- No direct mutation grants. Writes go through the revision-checked RPC only.
create policy add_record on records for insert to authenticated with check(workspace in(select workspace from memberships where person=(select auth.uid())));
create policy change_record on records for update to authenticated using(workspace in(select workspace from memberships where person=(select auth.uid()))) with check(workspace in(select workspace from memberships where person=(select auth.uid())));
create policy remove_record on records for delete to authenticated using(workspace in(select workspace from memberships where person=(select auth.uid())));
create function public.snapshot() returns jsonb language sql stable security invoker set search_path='' as $$
select jsonb_build_object('revision',w.revision,'prefs',to_jsonb(s),'rows',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',type,'name',name,'status',status,'amount',amount,'day',day,'time',time,'company',coalesce(company::text,''),'contact',coalesce(contact::text,''),'note',note) order by day desc,id) from public.records where workspace=w.id),'[]'::jsonb))
from public.workspaces w join public.settings s on s.workspace=w.id where w.owner_id=auth.uid()
$$;
create function public.commit_changes(expected bigint,changes jsonb,removed uuid[],prefs jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); w uuid;
begin
update public.workspaces set revision=revision+1 where owner_id=u and revision=expected and id in(select workspace from public.memberships where person=u and role='owner') returning id into w;
if w is null then raise exception 'conflict'; end if;
delete from public.records where workspace=w and id=any(removed);
insert into public.records(workspace,id,type,name,status,company,contact,day,time,amount,note)
select w,x.id,x.type,x.name,x.status,nullif(x.company,'')::uuid,nullif(x.contact,'')::uuid,x.day,x.time,x.amount,x.note from jsonb_to_recordset(changes) x(id uuid,type text,name text,status text,company text,contact text,day date,time text,amount bigint,note text)
on conflict(workspace,id) do update set name=excluded.name,status=excluded.status,company=excluded.company,contact=excluded.contact,day=excluded.day,time=excluded.time,amount=excluded.amount,note=excluded.note;
if (select count(*) from public.records where workspace=w)>2500 then raise exception 'limit'; end if;
update public.settings set goal=(prefs->>'goal')::bigint,dark=(prefs->>'dark')::boolean,lang=prefs->>'lang',access_mode=prefs->>'access_mode' where workspace=w;
insert into public.audit_log(workspace,actor,action) values(w,u,'CRM · '||jsonb_array_length(changes)||' / '||cardinality(removed)||' · '||(prefs->>'access_mode'));
return expected+1;
end $$;
revoke all on function public.snapshot(),public.commit_changes(bigint,jsonb,uuid[],jsonb) from public,anon;
grant execute on function public.snapshot(),public.commit_changes(bigint,jsonb,uuid[],jsonb) to authenticated;
commit;
