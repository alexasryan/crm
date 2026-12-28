begin;
create table prism.teams(id uuid primary key default gen_random_uuid(),label text not null check(length(trim(label)) between 1 and 80),owner_id uuid not null references public.profiles);
create table prism.staff(team uuid references prism.teams,person uuid references public.profiles,active boolean not null default true,primary key(team,person));
create index staff_by_user on prism.staff(person,team);
create table prism.invites(team uuid not null references prism.teams,hash bytea primary key,email text not null,expires timestamptz not null,used boolean not null default false);
create index invites_team on prism.invites(team,email);
create table prism.rights(team uuid,person uuid,kind text check(kind in ('Contacts','Companies','Deals','Tasks')),scope text not null check(scope in ('none','own','assigned','all')),can_add boolean not null,can_edit boolean not null,can_delete boolean not null,mcp boolean not null,primary key(team,person,kind),foreign key(team,person) references prism.staff);
create table prism.items(team uuid not null, id uuid primary key default gen_random_uuid(),kind text not null check(kind in ('Contacts','Companies','Deals','Tasks')),author uuid not null,assignee uuid, name text not null check(length(trim(name)) between 1 and 100),note text not null default '' check(length(note)<=3000),day date not null check(day between date '0001-01-01' and date '9999-12-31'),amount bigint not null default 0 check(amount between 0 and 999999999 and (kind='Deals' or amount=0)),status text not null check(case kind when 'Deals' then status in ('Lead','Qualified','Proposal','Negotiation','Closed won','Lost') when 'Tasks' then status in ('Open','Done') else status='Active' end),rev int not null default 1,removed boolean not null default false,foreign key(team,author) references prism.staff,foreign key(team,assignee) references prism.staff);
create index team_items on prism.items(team,kind,day,id) where not removed;
create table prism.team_log(team uuid references prism.teams,actor uuid not null,via text not null,action text not null,target uuid,kind text,at timestamptz not null default clock_timestamp());
create index recent_team on prism.team_log(team,at desc);
do $$ declare t text;begin
foreach t in array array['teams','staff','invites','rights','items','team_log'] loop
execute format('alter table prism.%I enable row level security',t);
execute format('revoke all on prism.%I from public,anon,authenticated,service_role',t);
end loop;end $$;
create function prism.team_call(u uuid,bot boolean,op text,a jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 w uuid:=(a->>'team')::uuid; k text:=a->>'kind'; obj uuid:=(a->>'id')::uuid; who uuid:=(a->>'person')::uuid;
 own boolean; res jsonb; ticket text; addr text; perm prism.rights%rowtype; rec prism.items%rowtype;
begin
select lower(email) into addr from auth.users where id=u and email_confirmed_at is not null and deleted_at is null and (banned_until is null or banned_until<now());
if addr is null then raise insufficient_privilege;end if;
if op='teams' then
return (select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'label',t.label,'owner',t.owner_id=u)),'[]') from prism.teams t join prism.staff m on m.team=t.id where m.person=u and m.active and (not bot or t.owner_id=u or exists(select from prism.rights g where g.team=t.id and g.person=u and g.mcp and g.scope<>'none')));
end if;
if not bot and op='create' then
insert into prism.teams(label,owner_id) values(a->>'label',u) returning id into w;
insert into prism.staff(team,person) values(w,u);
elsif not bot and op='accept' then
select team into w from prism.invites where hash=sha256(convert_to(a->>'code','UTF8')) and email=addr;
end if;
select owner_id=u into own from prism.teams where id=w for update;
if not found then raise insufficient_privilege; end if;
if not bot and op='accept' then
update prism.invites set used=true where team=w and hash=sha256(convert_to(a->>'code','UTF8')) and email=addr and not used and expires>clock_timestamp();
if not found or exists(select from prism.staff where team=w and person=u and active) then raise insufficient_privilege; end if;
insert into prism.staff(team,person) values(w,u) on conflict(team,person) do update set active=true;
end if;
if not exists(select from prism.staff where team=w and person=u and active) then raise insufficient_privilege;end if;
res:=jsonb_build_object('team',w);
if not bot and op in ('create','accept') then null;
elsif not bot and own and op='invite' then
addr:=lower(trim(a->>'email'));
if length(addr)>254 or addr !~ '^[^ @]+@[^ @]+[.][^ @]+$' then raise insufficient_privilege;end if;
update prism.invites set used=true where team=w and email=addr;
ticket:=replace(gen_random_uuid()::text,'-','');
insert into prism.invites(team,hash,email,expires) values(w,sha256(convert_to(ticket,'UTF8')),addr,clock_timestamp()+interval '24 hours');
res:=jsonb_build_object('code',ticket);
elsif not bot and own and op='cancel' then
update prism.invites set used=true where team=w and email=lower(trim(a->>'email'));
elsif not bot and own and op='members' then
return (select coalesce(jsonb_agg(jsonb_build_object('id',m.person,'email',p.email,'rights',(select jsonb_agg(to_jsonb(g)) from prism.rights g where g.team=w and g.person=m.person))),'[]') from prism.staff m join auth.users p on p.id=m.person where m.team=w and m.active and m.person<>u);
elsif not bot and own and op='audit' then
return (select coalesce(jsonb_agg(to_jsonb(z)),'[]') from (select actor,via,action,target,kind,at from prism.team_log where team=w order by at desc limit 60) z);
elsif not bot and own and op in ('grant','revoke') then
if who=u or not exists(select from prism.staff where team=w and person=who and active) then raise insufficient_privilege;end if;
obj:=who;
if op='revoke' then
update prism.staff set active=false where team=w and person=who;
update prism.rights set scope='none',can_add=false,can_edit=false,can_delete=false,mcp=false where team=w and person=who;
update prism.items set assignee=null,rev=rev+1 where team=w and assignee=who;
update prism.invites set used=true where team=w and email=(select lower(email) from auth.users where id=who);
else
insert into prism.rights values(w,who,k,a->>'scope',(a->'add') is not distinct from 'true'::jsonb,(a->'edit') is not distinct from 'true'::jsonb,(a->'delete') is not distinct from 'true'::jsonb,(a->'mcp') is not distinct from 'true'::jsonb)
on conflict(team,person,kind) do update set scope=excluded.scope,can_add=excluded.can_add,can_edit=excluded.can_edit,can_delete=excluded.can_delete,mcp=excluded.mcp;
end if;
elsif op='summary' then
select jsonb_build_object('contacts',count(*) filter(where i.kind='Contacts'),'open_deals',count(*) filter(where i.kind='Deals' and i.status not in ('Closed won','Lost')),'won_usd',coalesce(sum(i.amount) filter(where i.status='Closed won'),0),'tasks',count(*) filter(where i.status='Open')) into res from prism.items i left join prism.rights g on g.team=w and g.person=u and g.kind=i.kind where i.team=w and not i.removed and (own or ((not bot or g.mcp) and (g.scope='all' or (g.scope in ('assigned','own') and i.author=u) or (g.scope='assigned' and i.assignee=u))));
else
select * into perm from prism.rights where team=w and person=u and kind=k;
if own then perm.scope:='all';perm.can_edit:=true;perm.can_add:=true;perm.can_delete:=true;perm.mcp:=true;end if;
if coalesce(perm.scope,'none')='none' or (bot and not perm.mcp) then raise insufficient_privilege;end if;
if op='rights' and not bot then
return jsonb_build_object('add',perm.can_add,'edit',perm.can_edit,'delete',perm.can_delete);
elsif op='list' then
select coalesce(jsonb_agg(to_jsonb(z)),'[]') into res from (select i.id,i.name,i.status,i.day,i.amount,i.rev,case when not bot then i.note end note,case when own and not bot then i.assignee end assignee from prism.items i where i.team=w and i.kind=k and not i.removed and (perm.scope='all' or i.author=u or (perm.scope='assigned' and i.assignee=u)) and (obj is null or i.id=obj) and (not (a?'day') or i.day=(a->>'day')::date) and strpos(lower(i.name),lower(coalesce(a->>'query','')))>0 order by i.day,i.id limit greatest(1,least(25,coalesce((a->>'limit')::int,25))) offset greatest(0,coalesce((a->>'offset')::int,0))) z;
elsif op='add' and perm.can_add then
insert into prism.items(team,kind,author,name,note,day,amount,status) values(w,k,u,a->>'name',coalesce(a->>'note',''),coalesce((a->>'day')::date,current_date),coalesce((a->>'amount')::bigint,0),case k when 'Deals' then 'Lead' when 'Tasks' then 'Open' else 'Active' end) returning id into obj;
res:=jsonb_build_object('id',obj);
elsif op in ('edit','delete','assign','stage') then
select * into rec from prism.items i where i.team=w and i.id=obj and i.kind=k and not i.removed and (perm.scope='all' or i.author=u or (perm.scope='assigned' and i.assignee=u)) for update;
if not found or (a->>'rev')::int is distinct from rec.rev then raise insufficient_privilege;end if;
if op='delete' and not bot and perm.can_delete then rec.removed:=true;
elsif op='assign' and own and not bot then
if who is not null and not exists(select from prism.staff where team=w and person=who and active) then raise insufficient_privilege;end if;
rec.assignee:=who;
elsif op in ('edit','stage') and perm.can_edit then
if op='edit' then rec.name:=a->>'name';rec.note:=coalesce(a->>'note',rec.note);rec.day:=coalesce((a->>'day')::date,rec.day);rec.amount:=coalesce((a->>'amount')::bigint,rec.amount);end if;
rec.status:=coalesce(a->>'stage',rec.status);
else raise insufficient_privilege;end if;
update prism.items set name=rec.name,note=rec.note,day=rec.day,amount=rec.amount,status=rec.status,removed=rec.removed,assignee=rec.assignee,rev=rev+1 where id=obj and team=w;
res:=jsonb_build_object('id',obj,'rev',rec.rev+1);
else raise insufficient_privilege;end if;
end if;
insert into prism.team_log(team,actor,via,action,target,kind) values(w,u,case when bot then 'MCP' else 'CRM' end,op,obj,k);
return res;
end $$;
revoke all on function prism.team_call(uuid,boolean,text,jsonb) from public,anon,authenticated,service_role;
create function public.team_ui(op text,args jsonb) returns jsonb language sql security definer set search_path='' as $$select prism.team_call(auth.uid(),false,op,args)$$;
revoke all on function public.team_ui(text,jsonb) from public,anon;
grant execute on function public.team_ui(text,jsonb) to authenticated;
create function public.prism_team_tool(mail text,op text,args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare token text:=current_setting('request.headers',true)::jsonb->>'x-prism-proof';u uuid;consent text;act text;k text;begin
if token is null or length(token)<>64 or not exists(select from prism.bridge where digest=sha256(convert_to(token,'UTF8'))) or left(mail,6) is distinct from 'sites:' then raise insufficient_privilege;end if;
select ws.owner_id,s.access_mode into u,consent from prism.pairs l join public.workspaces ws on ws.id=l.workspace join public.settings s on s.workspace=ws.id join public.memberships m on m.workspace=ws.id and m.person=ws.owner_id and m.role='owner' where l.subject=sha256(convert_to(mail,'UTF8')) for share of s;
if not found or consent='off' then raise insufficient_privilege;end if;
if op='list_my_teams' then return prism.team_call(u,true,'teams','{}');end if;
if args->>'team' is null then raise insufficient_privilege;end if;
select v.action,v.kind into act,k from (values
('get_dashboard_summary','summary',null),('list_contacts','list','Contacts'),('search_contacts','list','Contacts'),('get_contact','list','Contacts'),
('list_companies','list','Companies'),('list_deals','list','Deals'),('search_deals','list','Deals'),('get_deal','list','Deals'),
('list_tasks','list','Tasks'),('list_calendar_events','list','Tasks'),('create_contact','add','Contacts'),('create_task','add','Tasks'),('create_deal','add','Deals'),('update_deal_stage','stage','Deals'),
('team_create_company','add','Companies'),('team_edit_record','edit',args->>'kind')) v(n,action,kind) where v.n=op;
if not found or (act in ('edit','stage','add') and (consent<>'write' or args->'confirmed' is distinct from 'true'::jsonb)) then raise insufficient_privilege;end if;
return prism.team_call(u,true,act,args||jsonb_build_object('kind',k));
end $$;
revoke all on function public.prism_team_tool(text,text,jsonb) from public,authenticated;
grant execute on function public.prism_team_tool(text,text,jsonb) to anon;
commit;