-- New messages only. File bytes stay at Telegram. No read grants to browser roles.
create table prism.bot_files(
 update_no bigint primary key references prism.bot_intake(update_no) on delete cascade,
 ref text not null check(length(ref) between 8 and 512 and ref ~ '^[A-Za-z0-9_-]+$'),
 label text not null check(length(label)<=100),
 bytes bigint check(bytes>0), last_download timestamptz
);
alter table prism.bot_files enable row level security;
revoke all on prism.bot_files from public,anon,authenticated,service_role;

alter function public.telegram_worker(text,jsonb) rename to intake_v10;
alter function public.intake_v10(text,jsonb) set schema prism;
revoke all on function prism.intake_v10(text,jsonb) from public,anon,authenticated,service_role;
create function public.telegram_worker(op text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; f jsonb:=payload->'file';
begin
 result:=prism.intake_v10(op,payload-'file');
 if op='receive' and result='"stored"'::jsonb and length(f->>'ref') between 8 and 512 and f->>'ref' ~ '^[A-Za-z0-9_-]+$'
 and payload->>'media' in ('photo','voice','document','video','audio','video_note','sticker','animation') then
   insert into prism.bot_files(update_no,ref,label,bytes)
    values((payload->>'update')::bigint,f->>'ref',left(coalesce(f->>'label',''),100),(f->>'bytes')::bigint);
 end if;
 return result;
end $$;
revoke all on function public.telegram_worker(text,jsonb) from public,anon,authenticated;
grant execute on function public.telegram_worker(text,jsonb) to service_role;

alter function public.telegram_settings(text,text) rename to settings_v10;
alter function public.settings_v10(text,text) set schema prism;
revoke all on function prism.settings_v10(text,text) from public,anon,authenticated,service_role;
create function public.telegram_settings(action_name text,original text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=prism.bot_owner(); result jsonb;
begin
 if u is null or auth.uid() is distinct from u then raise insufficient_privilege;end if;
 if action_name='forget_file' then
   delete from prism.bot_files f using prism.bot_intake i
   where f.update_no=i.update_no and i.recipient=u and i.update_no=original::bigint;
   return '{}'::jsonb;
 end if;
 result:=prism.settings_v10(action_name,original);
 if action_name='queue' then
   select jsonb_build_object('entries',coalesce(jsonb_agg(
    case when f.update_no is null then e else e||jsonb_build_object('attachment',
      jsonb_build_object('label',f.label,'bytes',f.bytes)) end order by ord),'[]'::jsonb))
   into result from jsonb_array_elements(result->'entries') with ordinality items(e,ord)
   left join prism.bot_files f on f.update_no=(e->>'id')::bigint;
 end if;
 return result;
end $$;
revoke all on function public.telegram_settings(text,text) from public,anon;
grant execute on function public.telegram_settings(text,text) to authenticated;

create function public.telegram_attachment(actor uuid, request_no bigint, reserve boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare f prism.bot_files%rowtype;
begin
 if actor is null or actor is distinct from prism.bot_owner() or not exists(
  select from prism.tg_owner t join prism.bot_route r on t.person=r.person
  where t.person=actor and r.intake and t.chat is not null and t.enabled
 ) then raise insufficient_privilege;end if;
 select a.* into f from prism.bot_files a join prism.bot_intake i using(update_no)
 where i.recipient=actor and a.update_no=request_no for update of a;
 if not found then return null;end if;
 if reserve then
   if f.last_download>now()-interval '10 seconds' then return '{"limited":true}'::jsonb;end if;
   perform pg_advisory_xact_lock(641735,11);
   if (select count(*) from prism.bot_files where last_download>now()-interval '1 minute')>=5 then return '{"limited":true}'::jsonb;end if;
   update prism.bot_files set last_download=now() where update_no=f.update_no;
 end if;
 return jsonb_build_object('ref',f.ref,'bytes',f.bytes);
end $$;
revoke all on function public.telegram_attachment(uuid,bigint,boolean) from public,anon,authenticated;
grant execute on function public.telegram_attachment(uuid,bigint,boolean) to service_role;
