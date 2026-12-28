begin;
alter table prism.invites add column display_name text check(length(display_name) between 1 and 100);
alter table prism.staff add column display_name text check(length(display_name) between 1 and 100);
create or replace function public.team_ui(op text,args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); w uuid:=(args->>'team')::uuid; x jsonb; label_in text:=trim(args->>'display_name'); addr text:=lower(trim(args->>'email'));
begin
if op='invite' then
 if label_in is null or length(label_in) not between 1 and 100 then raise insufficient_privilege;end if;
 perform 1 from prism.teams where id=w and owner_id=u for update;
 if not found then raise insufficient_privilege;end if;
 if exists(select from prism.staff m join auth.users a on a.id=m.person where m.team=w and m.active and lower(a.email)=addr)
 or exists(select from prism.invites where team=w and email=addr and not used and expires>clock_timestamp()) then raise exception 'duplicate invitation';end if;
end if;
x:=prism.team_call(u,false,op,args);
if op='invite' then
 update prism.invites set display_name=label_in where team=w and hash=sha256(convert_to(x->>'code','UTF8'));
elsif op='accept' then
 update prism.staff set display_name=(select display_name from prism.invites where hash=sha256(convert_to(args->>'code','UTF8'))) where team=(x->>'team')::uuid and person=u;
elsif op='members' then
 select coalesce(jsonb_agg(e.value||jsonb_build_object('display_name',s.display_name)),'[]') into x from jsonb_array_elements(x) e join prism.staff s on s.team=w and s.person=(e.value->>'id')::uuid;
end if;
return x;
end $$;
revoke all on function public.team_ui(text,jsonb) from public,anon;
grant execute on function public.team_ui(text,jsonb) to authenticated;

create table prism.link_requests(
 workspace uuid primary key references public.workspaces on delete cascade,
 request_hash bytea unique, response_hash bytea unique, subject bytea, expires timestamptz not null
);
alter table prism.link_requests enable row level security;
revoke all on prism.link_requests from public,anon,authenticated,service_role;
create function prism.invalidate_request() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.access_mode is distinct from old.access_mode then
 update prism.link_requests set request_hash=null,response_hash=null,subject=null,expires=now() where workspace=new.workspace;
 end if;return new;
end $$;
create trigger stop_pending after update of access_mode on public.settings for each row execute function prism.invalidate_request();

create function public.my_link(reply text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); w uuid; code text; ident bytea;
begin
select ws.id into w from public.workspaces ws join public.memberships m on m.workspace=ws.id
join public.settings s on s.workspace=ws.id join auth.users a on a.id=m.person
where ws.owner_id=u and m.person=u and m.role='owner' and s.access_mode in ('read','write')
and a.email_confirmed_at is not null and a.deleted_at is null and (a.banned_until is null or a.banned_until<now())
for update of ws,s;
if w is null then raise insufficient_privilege;end if;
if exists(select from prism.pairs where workspace=w) then
 if reply is not null then raise insufficient_privilege;end if;
 return jsonb_build_object('linked',true);
end if;
if reply is null then
 code:=replace(gen_random_uuid()::text,'-','');
 insert into prism.link_requests(workspace,request_hash,expires) values(w,sha256(convert_to(code,'UTF8')),clock_timestamp()+interval '5 minutes')
 on conflict(workspace) do update set request_hash=excluded.request_hash,response_hash=null,subject=null,expires=excluded.expires;
 return jsonb_build_object('request_code',code);
end if;
update prism.link_requests set response_hash=null,expires=now()
where workspace=w and response_hash=sha256(convert_to(reply,'UTF8')) and expires>clock_timestamp() returning subject into ident;
if ident is null then raise insufficient_privilege;end if;
insert into prism.pairs as link(subject,workspace) values(ident,w)
on conflict(subject) do update set workspace=w,challenge=null,expires=null where link.workspace is null;
if not found then raise insufficient_privilege;end if;
insert into public.audit_log(workspace,actor,action) values(w,u,'ChatGPT · confirmed');
return jsonb_build_object('linked',true);
end $$;

create function public.answer_link(mail text,op text,args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare token text:=current_setting('request.headers',true)::jsonb->>'x-prism-proof'; code text; ident bytea:=sha256(convert_to(mail,'UTF8'));
begin
if token is null or length(token)<>64 or not exists(select from prism.bridge where digest=sha256(convert_to(token,'UTF8'))) then raise sqlstate 'PT502';end if;
if op is distinct from 'begin_pairing' or left(mail,6) is distinct from 'sites:' or length(mail) not between 7 and 300 or args->'confirmed' is distinct from 'true'::jsonb then raise insufficient_privilege;end if;
if exists(select from prism.pairs where subject=ident and workspace is not null) then raise insufficient_privilege; end if;
code:=replace(gen_random_uuid()::text,'-','');
update prism.link_requests set request_hash=null,subject=ident,response_hash=sha256(convert_to(code,'UTF8'))
 where request_hash=sha256(convert_to(args->>'request_code','UTF8')) and expires>clock_timestamp();
if not found then raise insufficient_privilege;end if;
return jsonb_build_object('confirmation_code',code,'instruction','Confirm in the same Prism account before the original five minutes expire.');
end $$;
revoke all on function public.answer_link(text,text,jsonb),public.my_link(text) from public,anon,authenticated;
grant execute on function public.answer_link(text,text,jsonb) to anon;
grant execute on function public.my_link(text) to authenticated;
commit;