-- Stable inbox IDs. Persist only the latest content and minimal edit receipts.
alter table prism.bot_intake add column edited_at timestamptz,
 add column edit_no bigint, add column missing_original boolean, add column file_forgotten boolean;
create table prism.bot_edit_receipt(
 event bigint primary key, inbox bigint not null references prism.bot_intake(update_no) on delete cascade,
 received timestamptz not null default now()
);
create index bot_edit_recent on prism.bot_edit_receipt(received);
alter table prism.bot_edit_receipt enable row level security;
revoke all on prism.bot_edit_receipt from public,anon,authenticated,service_role;
-- Pre-012 rows cannot distinguish a deleted attachment from unavailable metadata.
update prism.bot_intake i set file_forgotten=true where media<>'text'
 and not exists(select from prism.bot_files f where f.update_no=i.update_no);

alter function public.telegram_worker(text,jsonb) rename to worker_v11;
alter function public.worker_v11(text,jsonb) set schema prism;
revoke all on function prism.worker_v11(text,jsonb) from public,anon,authenticated,service_role;
create function public.telegram_worker(op text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid; incoming bigint; stamp timestamptz; prior prism.bot_intake%rowtype;
  result jsonb; f jsonb; orphan boolean;
begin
 if op not in ('receive','edit') then return prism.worker_v11(op,payload);end if;
 perform pg_advisory_xact_lock(641735,10);
 u:=prism.bot_owner();
 if u is null or not exists(select from prism.bot_route where person=u and intake) then raise insufficient_privilege;end if;
 incoming:=(payload->>'update')::bigint;
 if exists(select from prism.bot_edit_receipt where event=incoming) then return '"duplicate"';end if;
 if op='receive' then return prism.worker_v11(op,payload);end if;
 if exists(select from prism.bot_intake where update_no=incoming) then return '"duplicate"';end if;
 if exists(select from prism.tg_owner where person=u and chat=(payload->>'chat')::bigint) then return '"ignored"';end if;
 stamp:=to_timestamp((payload->>'edited')::bigint);
 if stamp is null or stamp<to_timestamp((payload->>'published')::bigint) or stamp>now()+interval '5 minutes' then return '"ignored"';end if;
 select * into prior from prism.bot_intake where sender_key=payload->>'sender'
  and message_no=(payload->>'message')::bigint for update;
 orphan:=not found;
 if not orphan then
   if prior.recipient<>u or prior.published<>to_timestamp((payload->>'published')::bigint) then return '"ignored"';end if;
   if prior.edited_at is not null and (stamp,incoming)<=(prior.edited_at,prior.edit_no) then return '"duplicate"';end if;
 elsif payload->>'command'='true' then return '"ignored"';end if;
 if (select count(*) from prism.bot_edit_receipt where received>now()-interval '1 minute')>=100
  or (select count(*) from prism.bot_edit_receipt where received>now()-interval '24 hours')>=500
  or (select count(*) from prism.bot_edit_receipt e join prism.bot_intake i on i.update_no=e.inbox
       where e.received>now()-interval '1 minute' and i.sender_key=payload->>'sender')>=10
 then return '"limited"';end if;
 if orphan then
   -- A delayed original will collide on sender_key + message_no. Never qualify an edit.
   result:=prism.worker_v11('receive',payload-'category'-'deadline');
   if result is distinct from '"stored"'::jsonb then return result;end if;
   prior.update_no:=incoming;
 else
   update prism.tg_outbox set state='cancelled',claim=null
    where person=u and event_key='inbox:'||prior.update_no and state in ('pending','sending');
   f:=payload->'file';
   if prior.file_forgotten is not true and length(f->>'ref') between 8 and 512 and f->>'ref' ~ '^[A-Za-z0-9_-]+$'
      and payload->>'media' in ('photo','voice','document','video','audio','video_note','sticker','animation') then
     insert into prism.bot_files(update_no,ref,label,bytes)
      values(prior.update_no,f->>'ref',left(coalesce(f->>'label',''),100),(f->>'bytes')::bigint)
      on conflict(update_no) do update set ref=excluded.ref,label=excluded.label,bytes=excluded.bytes;
   else
     delete from prism.bot_files where update_no=prior.update_no;
   end if;
 end if;
 update prism.bot_intake set body=payload->>'body',media=payload->>'media',handle=payload->>'handle',
   category=null,deadline=null,edited_at=stamp,edit_no=incoming,missing_original=orphan or coalesce(prior.missing_original,false)
   where update_no=prior.update_no;
 insert into prism.bot_edit_receipt(event,inbox) values(incoming,prior.update_no);
 return '"stored"';
end $$;
revoke all on function public.telegram_worker(text,jsonb) from public,anon,authenticated;
grant execute on function public.telegram_worker(text,jsonb) to service_role;

create or replace function public.telegram_settings(action_name text,original text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=prism.bot_owner(); result jsonb;
begin
 if u is null or auth.uid() is distinct from u then raise insufficient_privilege;end if;
 if action_name='forget_file' then
   update prism.bot_intake set file_forgotten=true where recipient=u and update_no=original::bigint;
   if found then delete from prism.bot_files where update_no=original::bigint;end if;
   return '{}'::jsonb;
 end if;
 result:=prism.settings_v10(action_name,original);
 if action_name='queue' then
   select jsonb_build_object('entries',coalesce(jsonb_agg(
     e || jsonb_build_object('edited',i.edited_at,'review',coalesce(i.missing_original,false)) ||
     case when f.update_no is null then '{}'::jsonb else jsonb_build_object('attachment',
       jsonb_build_object('label',f.label,'bytes',f.bytes)) end order by ord),'[]'::jsonb))
    into result from jsonb_array_elements(result->'entries') with ordinality items(e,ord)
    join prism.bot_intake i on i.update_no=(e->>'id')::bigint and i.recipient=u
    left join prism.bot_files f on f.update_no=i.update_no;
 end if;
 return result;
end $$;
