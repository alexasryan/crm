-- Preserve the private helper's ACL and require owner predicates under safeupdate.
create or replace function prism.settings_v10(action_name text,original text default null)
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
   update prism.bot_route set automatic=true where person=owner_id;
 elsif action_name in ('off','unlink','auto_off') then
   update prism.bot_route set automatic=false where person=owner_id;
   update prism.tg_outbox set state='cancelled' where person=owner_id and category<>'test' and state='pending';
 end if;
 return result||(select jsonb_build_object('automatic',automatic,'intake',intake) from prism.bot_route);
end $$;
