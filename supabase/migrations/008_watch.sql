-- Staged only. No installed schedule, credentials or external requests on migration.
create table prism.watch_settings (
 person uuid references public.profiles on delete cascade, category text check(category in ('law','armenia')),
 enabled boolean not null default false, words text[] not null, primary key(person,category)
);
create table prism.watch_source(
 id text primary key check(id='fl'), approved boolean not null default false,
 pending bigint, due timestamptz, cursor_at timestamptz, etag text, history jsonb not null default '[]'
);
insert into prism.watch_source(id) values('fl');
create table prism.watch_queue(
 url text primary key check(url ~ '^https://www[.]fl[.]ru/projects/[0-9]{5,10}/[a-z0-9_-]+[.]html$'),
 category text not null, published timestamptz not null, title text not null, excerpt text not null
);
alter table prism.watch_settings enable row level security;
alter table prism.watch_source enable row level security;
alter table prism.watch_queue enable row level security;
revoke all on prism.watch_settings,prism.watch_source,prism.watch_queue from public,anon,authenticated,service_role;

-- Fixed RSS shape. Never execute markup, resolve entities or follow project links.
create function prism.watch_read(body text) returns integer language plpgsql set search_path='' as $$
declare item text; link text; headline text; evidence text; stamp timestamptz; added integer:=0; combined text;
begin
 if body is null or octet_length(body)>1000000 or strpos(body,'<rss')=0 or strpos(body,'</rss>')=0 or body ilike '%<!doctype%' then raise exception 'format';end if;
 for item in select split_part(v,'</item>',1) from unnest((string_to_array(body,'<item>'))[2:101]) v loop
  link:=substring(item from '<link>([^<]+)</link>');
  headline:=substring(item from '<title><!\[CDATA\[(.*?)\]\]></title>');
  evidence:=substring(item from '<description><!\[CDATA\[(.*?)\]\]></description>');
  begin stamp:=substring(item from '<pubDate>([^<]+)</pubDate>')::timestamptz;
  exception when others then continue;end;
  if stamp is null or stamp>now() or stamp<now()-interval '7 days' or headline is null or evidence is null or link is null
    or link !~ '^https://www[.]fl[.]ru/projects/[0-9]{5,10}/[a-z0-9_-]+[.]html$'
    or strpos(item,'Юриспруденция')=0 then continue;end if;
  combined:=lower(headline||' '||evidence);
  if combined ~ '(@|https?:|[0-9][0-9 ()-]{8}|ваканси|подписк|платный доступ|штат|зарплат|депозит|предлагаю|не готов|бесплат|for free|deposit|not willing|job vacancy|անվճար)'
    or lower(evidence) !~ '(оплачу|готов[аы]? (заплатить|оплатить|нанять)|ищу платн|will pay|ready to hire|պատրաստ եմ վճարել)' then continue;end if;
  insert into prism.watch_queue values(link,case when combined ~ '(гражданств[аоуе] армении|armenian citizenship|citizenship of armenia|armenian repatriation|հայաստանի քաղաքացիություն|հհ քաղաքացիություն|հայրենադարձություն)' then 'armenia' else 'law' end,
    stamp,left(headline,120),left(evidence,360)) on conflict do nothing;
  if found then added:=added+1;end if;
 end loop;
 return added;
end $$;
revoke all on function prism.watch_read(text) from public,anon,authenticated,service_role;

-- Only the database job owner can invoke this invoker function. pg_net dispatches on commit.
create function prism.watch_tick() returns void language plpgsql security invoker set search_path='' as $$
declare s prism.watch_source%rowtype; response record; result text; count_new integer:=0;
begin
 if not pg_try_advisory_xact_lock(641735,8) then return;end if;
 select * into s from prism.watch_source where id='fl' for update;
 if not s.approved or s.due>now() then return;end if;
 if s.pending is not null then
   select status_code,headers,content into response from net._http_response where id=s.pending;
   if not found or response.status_code is null then result:='timeout';
   elsif response.status_code=304 then result:='unchanged';
   elsif response.status_code<>200 then result:='http '||response.status_code;
   else
    begin
      count_new:=prism.watch_read(response.content);
      s.etag:=left(response.headers->>'etag',200);
      s.cursor_at:=(select max(published) from prism.watch_queue);
      result:='ok';
    exception when others then result:='format';end;
   end if;
 end if;
 s.pending:=null;s.due:=null;
 if exists(select from prism.watch_settings where enabled) then
   begin
     select net.http_get(url:='https://www.fl.ru/rss/?subcategory=120&category=13',
       headers:=case when s.etag is null then '{}'::jsonb else jsonb_build_object('If-None-Match',s.etag) end,
       timeout_milliseconds:=8000) into s.pending;
   exception when others then result:='dispatch';end;
   s.due:=date_trunc('minute',now())+interval '5 minutes';
 end if;
 if result is not null then
   s.history:=jsonb_build_array(jsonb_build_object('at',now(),'status',result,'new',count_new))||(s.history-19);
 end if;
 update prism.watch_source set pending=s.pending,due=s.due,etag=s.etag,cursor_at=s.cursor_at,history=s.history where id='fl';
 -- Only transient public feed cache, never CRM rows.
 delete from prism.watch_queue where published<now()-interval '7 days';
end $$;
revoke all on function prism.watch_tick() from public,anon,authenticated,service_role;

create function public.prospect_watch(category_name text, turn_on boolean default null, keywords text[] default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); config prism.watch_settings%rowtype; s prism.watch_source%rowtype; matches jsonb;
begin
 if actor is null or category_name is null or category_name not in ('law','armenia') or
 not exists(select from public.memberships m where m.person=actor and m.role='owner') then raise insufficient_privilege;end if;
 select * into s from prism.watch_source where id='fl';
 if turn_on is not null then
   if turn_on and not s.approved then raise exception 'offline';end if;
   if keywords is null or cardinality(keywords) not between 1 and 30 or
     exists(select from unnest(keywords) w where w is null or length(trim(w)) not between 3 and 64) then raise exception 'keywords';end if;
   insert into prism.watch_settings values(actor,category_name,turn_on,keywords)
    on conflict(person,category) do update set enabled=excluded.enabled,words=excluded.words;
 end if;
 select * into config from prism.watch_settings where person=actor and category=category_name;
 select coalesce(jsonb_agg(to_jsonb(r)),'[]') into matches from (
   select q.url,q.published,q.title,q.excerpt from prism.watch_queue q
   where q.category=category_name and q.published>=now()-interval '7 days'
     and (q.category<>'armenia' or q.published>=now()-interval '48 hours') and exists(select from unnest(config.words) w where strpos(lower(q.title||' '||q.excerpt),lower(trim(w)))>0)
     and not exists(select from public.records rec join public.memberships m on m.workspace=rec.workspace where m.person=actor and split_part(rec.note,E'\n',1)=q.url)
   order by q.published desc limit 30
 ) r;
 return jsonb_build_object('approved',s.approved,'enabled',coalesce(config.enabled,false),'words',config.words,'queue',matches,'due',s.due,'history',s.history);
end $$;
revoke all on function public.prospect_watch(text,boolean,text[]) from public,anon;
grant execute on function public.prospect_watch(text,boolean,text[]) to authenticated;
