-- Inert until the operator records owner consent and schedules the private tick.
create table prism.jobicy_cycle(
 person uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default false, seeded boolean not null default false,
 due timestamptz not null default now(), ticket uuid, started timestamptz,
 outcome text not null default 'idle', finished timestamptz
);
create table prism.jobicy_seen(
 person uuid references prism.jobicy_cycle(person) on delete cascade,
 job bigint, observed timestamptz default now(), primary key(person,job)
);
alter table prism.jobicy_cycle enable row level security;
alter table prism.jobicy_seen enable row level security;
revoke all on prism.jobicy_cycle,prism.jobicy_seen from public,anon,authenticated,service_role;

create function public.jobicy_step(person_id uuid, op text, nonce uuid, ids bigint[] default '{}',
 hot bigint[] default '{}', wait_until timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c prism.jobicy_cycle%rowtype; dest bigint; fresh bigint[];
begin
 if person_id is null or nonce is null or person_id is distinct from prism.bot_owner() then return null;end if;
 select t.chat into dest from prism.tg_owner t join prism.bot_route r on r.person=t.person
 where t.person=person_id and t.enabled and r.automatic and r.intake;
 if dest is null then return null;end if;
 select * into c from prism.jobicy_cycle where person=person_id and enabled for update;
 if not found then return null;end if;
 if op='claim' then
  if c.due>clock_timestamp() or nonce=c.ticket then return null;end if;
  update prism.jobicy_cycle set ticket=nonce,started=clock_timestamp(),due=clock_timestamp()+interval '60 minutes',outcome='running'
  where person=person_id;
  return jsonb_build_object('seeded',c.seeded);
 end if;
 if c.ticket is distinct from nonce or c.started<clock_timestamp()-interval '45 seconds' then return null;end if;
 if op='commit' and c.outcome='running' and cardinality(ids)<=100 and cardinality(hot)<=100 then
  with added as (
   insert into prism.jobicy_seen(person,job) select person_id,x from unnest(ids) x where x>0
   on conflict do nothing returning job
  ) select coalesce(array_agg(job order by job),'{}') into fresh from added where c.seeded and job=any(hot);
  delete from prism.jobicy_seen where person=person_id and observed<now()-interval '14 days';
  update prism.jobicy_cycle set seeded=true,finished=clock_timestamp(),
   outcome=case when cardinality(fresh)>0 then 'claimed' when c.seeded then 'checked' else 'seeded' end
   where person=person_id;
  return jsonb_build_object('fresh',fresh);
 elsif op='destination' and c.outcome='claimed' then
  update prism.jobicy_cycle set outcome='sending' where person=person_id;
  return to_jsonb(dest::text);
 elsif (op in ('sent','send_failed') and c.outcome='sending') or (op='source_failed' and c.outcome='running') then
  update prism.jobicy_cycle set outcome=op,finished=clock_timestamp(),due=greatest(due,wait_until) where person=person_id;
 end if;
 return null;
end $$;
revoke all on function public.jobicy_step(uuid,text,uuid,bigint[],bigint[],timestamptz) from public,anon,authenticated;
grant execute on function public.jobicy_step(uuid,text,uuid,bigint[],bigint[],timestamptz) to service_role;

-- This invoker function is for a trusted cron operator only. No row locks across HTTP.
create function prism.jobicy_tick() returns integer language plpgsql security invoker set search_path='' as $$
declare msg text; signature text; code integer;
begin
 if not pg_try_advisory_xact_lock(107553913) then return 204;end if;
 if not exists(select from prism.jobicy_cycle c join prism.tg_owner t on t.person=c.person
  join prism.bot_route b on b.person=c.person where c.enabled and c.person=prism.bot_owner() and c.due<=now()
  and t.enabled and t.chat is not null and b.intake and b.automatic) then return 204;end if;
 msg:='prism-jobicy-v1:'||floor(extract(epoch from clock_timestamp()))::bigint::text||':'||gen_random_uuid()::text;
 select encode(extensions.hmac(msg,decrypted_secret,'sha256'),'hex') into strict signature
  from vault.decrypted_secrets where name='prism_telegram_dispatch' and length(decrypted_secret)>=40;
 perform set_config('http.curlopt_timeout_ms','28000',true);
 perform set_config('http.curlopt_connecttimeout_ms','3000',true);
 select status into code from extensions.http_post('https://jyxbgmkuhcsjviqtuxom.supabase.co/functions/v1/prism-jobicy'::varchar,
  (msg||':'||signature)::varchar,'text/plain'::varchar);
 return code;
exception when others then raise exception 'Jobicy tick unavailable';
end $$;
revoke all on function prism.jobicy_tick() from public,anon,authenticated,service_role;

create function public.jobicy_status() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('enabled',c.enabled and t.enabled and t.chat is not null and b.automatic and b.intake,
   'last',c.finished,'eligible',c.due,'result',c.outcome)
 from prism.jobicy_cycle c join prism.tg_owner t on t.person=c.person join prism.bot_route b on b.person=c.person
 where c.person=auth.uid() and c.person=prism.bot_owner()
$$;
revoke all on function public.jobicy_status() from public,anon,authenticated,service_role;
grant execute on function public.jobicy_status() to authenticated;
