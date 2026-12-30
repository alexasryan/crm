-- One personal destination per verified workspace owner. No group or team destinations.
create table prism.tg_owner(
 person uuid primary key references public.profiles(id) on delete cascade,
 chat bigint unique check(chat>0), enabled boolean not null default false,
 generation uuid not null default gen_random_uuid(), challenge bytea unique, expires timestamptz
);
create table prism.tg_outbox(
 person uuid references prism.tg_owner(person) on delete cascade, event_key text,
 generation uuid not null, published timestamptz, category text not null,
 state text not null default 'pending' check(state in ('pending','sending','sent','failed','cancelled')),
 attempts int not null default 0, due timestamptz default now(), claim uuid unique,
 primary key(person,event_key)
);
create index tg_pending on prism.tg_outbox(due) where state='pending';
alter table prism.tg_owner enable row level security;
alter table prism.tg_outbox enable row level security;
revoke all on prism.tg_owner,prism.tg_outbox from public,anon,authenticated,service_role;

create function public.telegram_settings(action_name text,original text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); x prism.tg_owner%rowtype; code text; job prism.watch_queue%rowtype;
begin
 if u is null or not exists(select from auth.users a join public.memberships m on m.person=a.id
   join public.workspaces w on w.id=m.workspace and w.owner_id=a.id
   where a.id=u and a.email_confirmed_at is not null and a.deleted_at is null and (a.banned_until is null or a.banned_until<=now()) and m.role='owner')
 then raise insufficient_privilege;end if;
 insert into prism.tg_owner(person) values(u) on conflict do nothing;
 select * into x from prism.tg_owner where person=u for update;
 if action_name='code' and x.chat is null then
   code:=replace(gen_random_uuid()::text,'-','');
   x.challenge:=sha256(convert_to(code,'UTF8'));x.expires:=now()+interval '5 minutes';
 elsif action_name in ('off','unlink') then
   x.enabled:=false;x.challenge:=null;x.expires:=null;
   x.generation:=gen_random_uuid();
   if action_name='unlink' then x.chat:=null;end if;
   update prism.tg_outbox set state='cancelled' where person=u and state in ('pending','sending');
 elsif action_name='on' and x.chat is not null then x.enabled:=true;
 elsif action_name='confirm' and x.enabled and x.chat is not null then
   -- Only a confirmed public item in this owner's configured queue. No custom text/destination.
   select q.* into job from prism.watch_queue q join prism.watch_settings s on s.category=q.category and s.person=u
   where s.enabled and q.url=original and q.published between now()-interval '48 hours' and now()
    and exists(select from unnest(s.words) w where strpos(lower(q.title||' '||q.excerpt),lower(trim(w)))>0)
    and (q.category='armenia' or (q.category='law' and lower(q.title||' '||q.excerpt) ~ '(срочн|сегодня|urgent|today|շտապ)'));
   if not found then raise insufficient_privilege;end if;
   insert into prism.tg_outbox(person,event_key,generation,published,category)
    values(u,job.url,x.generation,job.published,job.category) on conflict do nothing;
   if not found then raise exception 'duplicate';end if;
 elsif action_name is distinct from 'status' then raise insufficient_privilege;end if;
 update prism.tg_owner set chat=x.chat,enabled=x.enabled,challenge=x.challenge,expires=x.expires,generation=x.generation where person=u;
 return jsonb_build_object('linked',x.chat is not null,'enabled',x.enabled,'code',code);
end $$;
revoke all on function public.telegram_settings(text,text) from public,anon;
grant execute on function public.telegram_settings(text,text) to authenticated;

-- Only the dedicated server calls this RPC using the server credential.
create function public.telegram_worker(op text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare x prism.tg_owner%rowtype; item prism.tg_outbox%rowtype; dest bigint; ticket uuid;
begin
 if op='bind' then
   dest:=(payload->>'chat')::bigint;
   if dest is null or dest<=0 or length(payload->>'digest')<>64 then return null;end if;
   update prism.tg_owner t set chat=dest,enabled=true,challenge=null,expires=null,generation=gen_random_uuid()
    where t.chat is null and t.challenge=decode(payload->>'digest','hex') and t.expires>now()
    and exists(select from auth.users a join public.memberships m on m.person=a.id
      where a.id=t.person and a.email_confirmed_at is not null and a.deleted_at is null and (a.banned_until is null or a.banned_until<=now()) and m.role='owner')
    returning * into x;
   if not found then return null;end if;
   insert into prism.tg_outbox(person,event_key,generation,category)
    values(x.person,'test:'||x.generation,x.generation,'test');
 elsif op='finish' then
   update prism.tg_outbox set state=case when payload->>'outcome'='sent' then 'sent'
     when payload->>'outcome'='retry' and attempts<3 then 'pending' else 'failed' end,
     due=now()+interval '5 minutes',claim=null
    where state='sending' and claim=(payload->>'claim')::uuid;
   return null;
 elsif op<>'next' or op is null then raise insufficient_privilege;end if;
 select o.* into item from prism.tg_outbox o join prism.tg_owner t on t.person=o.person and t.generation=o.generation
  join auth.users a on a.id=o.person join public.memberships m on m.person=a.id and m.role='owner'
  join public.workspaces w on w.id=m.workspace and w.owner_id=a.id
  where t.enabled and t.chat is not null and o.state='pending' and o.due<=now() and o.attempts<3
   and a.email_confirmed_at is not null and a.deleted_at is null and (a.banned_until is null or a.banned_until<=now())
   and (op='next' or (o.person=x.person and o.category='test'))
   and (o.category='test' or o.published>=now()-interval '48 hours')
  order by o.due limit 1 for update of o skip locked;
 if not found then return null;end if;
 select chat into dest from prism.tg_owner where person=item.person and generation=item.generation and enabled;
 if dest is null then return null;end if;
 ticket:=gen_random_uuid();
 update prism.tg_outbox set state='sending',attempts=attempts+1,claim=ticket where person=item.person and event_key=item.event_key;
 return jsonb_build_object('claim',ticket,'chat',dest::text,'category',item.category,'published',item.published,'url',case when item.category<>'test' then item.event_key end);
exception when unique_violation then return null;
end $$;
revoke all on function public.telegram_worker(text,jsonb) from public,anon,authenticated;
grant execute on function public.telegram_worker(text,jsonb) to service_role;

-- Only the job owner reads this separate Vault dispatch credential. No automatic scheduling.
create function prism.tg_dispatch() returns void language plpgsql security invoker set search_path='' as $$
declare credential text;
begin
 if not pg_try_advisory_xact_lock(641735,9) or not exists(
   select from prism.tg_outbox where state='pending' and attempts<3 and due<=now()
     and (category='test' or published>=now()-interval '48 hours')
 ) then return;end if;
 select decrypted_secret into credential from vault.decrypted_secrets where name='prism_telegram_dispatch';
 if credential is null or length(credential)<40 then raise exception 'dispatch disabled';end if;
 perform net.http_post(url:='https://jyxbgmkuhcsjviqtuxom.supabase.co/functions/v1/prism-telegram/dispatch',
    headers:=jsonb_build_object('Content-Type','application/json','x-prism-dispatch',credential),
    body:='{}'::jsonb,timeout_milliseconds:=45000);
end $$;
revoke all on function prism.tg_dispatch() from public,anon,authenticated,service_role;
