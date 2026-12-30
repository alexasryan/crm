create table prism.bot_click(id text primary key, event bigint unique not null, generation uuid not null, at_time timestamptz default now(), result text);
alter table prism.bot_click enable row level security;
revoke all on prism.bot_click from public,anon,authenticated,service_role;
create index bot_click_time on prism.bot_click(at_time);

create function public.bot_click(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=prism.bot_owner(); t prism.tg_owner%rowtype; cmd text:=p->>'cmd'; prior prism.prospect_budget%rowtype;
 stamp timestamptz; d date; previous text;
begin
 perform pg_advisory_xact_lock(641735,1);
 select * into t from prism.tg_owner where person=u and chat=(p->>'chat')::bigint and enabled for share;
 if not found then return null;end if;
 stamp:=clock_timestamp(); d:=(stamp at time zone 'UTC')::date;
 if cmd='deliver' then
   update prism.bot_click set result=p->>'result' where id=p->>'id' and generation=t.generation and result is null and at_time>stamp-interval '45 seconds';
   if found then return to_jsonb(t.chat::text);end if;
   return null;
 end if;
 if cmd not in ('menu','law','armenia','status') or (select count(*) from prism.bot_click where at_time>stamp-interval '1 minute')>=12 or (select count(*) from prism.bot_click where at_time>stamp-interval '24 hours')>=150 then return null;end if;
 select result into previous from prism.bot_click where generation=t.generation and result in ('ok','empty','403','error') order by at_time desc limit 1;
 insert into prism.bot_click(id,event,generation) values(p->>'id',(p->>'event')::bigint,t.generation) on conflict do nothing;
 if not found then return null;end if;
 if cmd in ('law','armenia') then
   select * into prior from prism.prospect_budget where person=u and operation='search' for update;
   if prior.last_use>stamp-interval '60 seconds' or (prior.used_on=d and prior.uses>=10) or
     (select coalesce(sum(uses),0) from prism.prospect_budget where used_on=d and operation='search')>=50 then return '{"state":"limited"}';end if;
   insert into prism.prospect_budget values(u,'search',d,stamp,case when prior.used_on=d then prior.uses+1 else 1 end)
   on conflict(person,operation) do update set used_on=excluded.used_on,last_use=excluded.last_use,uses=excluded.uses;
 end if;
 return jsonb_build_object('state',cmd,'previous',previous);
end $$;
revoke all on function public.bot_click(jsonb) from public,anon,authenticated;
grant execute on function public.bot_click(jsonb) to service_role;
