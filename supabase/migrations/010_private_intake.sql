-- The operator must explicitly provision the one verified bot owner. No implicit first user.
create table prism.bot_route(
 singleton boolean primary key default true check(singleton),
 person uuid not null unique references public.profiles(id), automatic boolean not null default false,
 intake boolean not null default false
);
create table prism.bot_intake(
 update_no bigint primary key, recipient uuid not null references public.profiles(id),
 sender_key text not null check(sender_key ~ '^[0-9a-f]{64}$'), message_no bigint not null,
 handle text check(handle ~ '^[A-Za-z][A-Za-z0-9_]{4,31}$'),
 body text not null check(length(body)<=4096), media text not null,
 published timestamptz not null, received timestamptz not null default now(),
 category text, deadline timestamptz, unique(sender_key,message_no)
);
create index bot_intake_window on prism.bot_intake(received);
create index bot_intake_rate on prism.bot_intake(sender_key,received);
create index bot_intake_owner on prism.bot_intake(recipient,update_no desc);
alter table prism.bot_route enable row level security;
alter table prism.bot_intake enable row level security;
revoke all on prism.bot_route,prism.bot_intake from public,anon,authenticated,service_role;

create function prism.bot_owner() returns uuid language sql stable set search_path='' as $$
 select r.person from prism.bot_route r join auth.users a on a.id=r.person
 join public.memberships m on m.person=a.id and m.role='owner'
 join public.workspaces w on w.id=m.workspace and w.owner_id=a.id
 where a.email_confirmed_at is not null and a.deleted_at is null and (a.banned_until is null or a.banned_until<=now())
$$;
revoke all on function prism.bot_owner() from public,anon,authenticated,service_role;

alter function public.telegram_settings(text,text) set schema prism;
revoke all on function prism.telegram_settings(text,text) from public,anon,authenticated,service_role;
create function public.telegram_settings(action_name text,original text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=prism.bot_owner(); result jsonb; rows_json jsonb;
begin
 if owner_id is null or auth.uid() is distinct from owner_id or action_name='confirm' then raise insufficient_privilege;end if;
 if action_name='queue' then
  select coalesce(jsonb_agg(to_jsonb(row_data)),'[]') into rows_json from (
    select update_no::text as id,body,handle,media,published,deadline,category from prism.bot_intake
    where recipient=owner_id and (original is null or update_no<original::bigint) order by update_no desc limit 20
  ) row_data;
  return jsonb_build_object('entries',rows_json);
 end if;
 result:=prism.telegram_settings(case when action_name in ('auto_on','auto_off') then 'status' else action_name end,null);
 if action_name='auto_on' then
   if not (result->>'enabled')::boolean or not (select intake from prism.bot_route) then raise insufficient_privilege;end if;
   update prism.bot_route set automatic=true;
 elsif action_name in ('off','unlink','auto_off') then
   update prism.bot_route set automatic=false;
   update prism.tg_outbox set state='cancelled' where person=owner_id and category<>'test' and state='pending';
 end if;
 return result||(select jsonb_build_object('automatic',automatic,'intake',intake) from prism.bot_route);
end $$;
revoke all on function public.telegram_settings(text,text) from public,anon;
grant execute on function public.telegram_settings(text,text) to authenticated;

alter function public.telegram_worker(text,jsonb) set schema prism;
revoke all on function prism.telegram_worker(text,jsonb) from public,anon,authenticated,service_role;
create function public.telegram_worker(op text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=prism.bot_owner(); result jsonb; r prism.bot_intake%rowtype; tag text;
begin
 if u is null then raise insufficient_privilege;end if;
 if op='receive' then
   if not (select intake from prism.bot_route where person=u) then raise insufficient_privilege;end if;
   perform pg_advisory_xact_lock(641735,10);
   r.update_no:=(payload->>'update')::bigint;r.message_no:=(payload->>'message')::bigint;
   r.sender_key:=payload->>'sender';
   if exists(select from prism.bot_intake where update_no=r.update_no or (sender_key=r.sender_key and message_no=r.message_no)) then return '"duplicate"';end if;
   if (select count(*) from prism.bot_intake where sender_key=r.sender_key and received>now()-interval '1 minute')>=10
      or (select count(*) from prism.bot_intake where received>now()-interval '1 minute')>=100
      or (select count(*) from prism.bot_intake where received>now()-interval '24 hours')>=500
      or (select count(*) from (select 1 from prism.bot_intake limit 10000) quota)>=10000
   then return '"limited"';end if;
   if exists(select from prism.tg_owner where person=u and chat=(payload->>'chat')::bigint) then return '"ignored"';end if;
   r.handle:=payload->>'handle';r.body:=payload->>'body';r.media:=payload->>'media';r.recipient:=u;
   r.published:=to_timestamp((payload->>'published')::bigint);
   if r.handle is not null and r.media='text' and r.published between now()-interval '48 hours' and now()
     and payload->>'category' in ('law','armenia') and (payload->>'deadline')::timestamptz>now()
     and (payload->>'deadline')::timestamptz<=r.published+interval '30 days' then
     r.category:=payload->>'category';r.deadline:=(payload->>'deadline')::timestamptz;
   end if;
   r.received:=now();
   insert into prism.bot_intake select r.*;
   if r.category is not null then
     insert into prism.tg_outbox(person,event_key,generation,published,category)
      select u,'inbox:'||r.update_no,t.generation,r.published,r.category
      from prism.tg_owner t join prism.bot_route b on b.person=t.person
      where t.person=u and t.enabled and t.chat is not null and b.automatic and b.intake
       and t.chat<>(payload->>'chat')::bigint and not exists(
         select from prism.bot_intake prev where prev.sender_key=r.sender_key and prev.category=r.category and prev.body=r.body and prev.update_no<>r.update_no
         and prev.received>now()-interval '48 hours')
      on conflict do nothing;
   end if;
   return '"stored"';
 elsif op='bind' then
   if not exists(select from prism.tg_owner where person=u and challenge=decode(payload->>'digest','hex')) then return null;end if;
 elsif op='next' then
   update prism.tg_outbox o set state='cancelled' where state='pending' and
     (person<>u or (category<>'test' and not exists(
       select from prism.bot_intake i join prism.bot_route b on b.person=i.recipient
       where i.recipient=u and b.automatic and b.intake and 'inbox:'||i.update_no=o.event_key
         and i.deadline>now() and i.published>=now()-interval '48 hours' and i.category=o.category)));
 end if;
 result:=prism.telegram_worker(op,payload);
 if result->>'category' in ('law','armenia') then
   select * into r from prism.bot_intake where recipient=u and 'inbox:'||update_no=(result->>'url');
   if not found or r.deadline<=now() then return null;end if;
   result:=result||jsonb_build_object('deadline',r.deadline);
 end if;
 return result;
end $$;
revoke all on function public.telegram_worker(text,jsonb) from public,anon,authenticated;
grant execute on function public.telegram_worker(text,jsonb) to service_role;
