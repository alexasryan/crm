-- One private lease across both Edge runtimes. No prompts, tokens or records.
create table prism.public_ai_guard(
 singleton boolean primary key default true check(singleton),
 lease uuid, busy_until timestamptz, retry_at timestamptz
);
alter table prism.public_ai_guard enable row level security;
revoke all on prism.public_ai_guard from public, anon, authenticated, service_role;
insert into prism.public_ai_guard(singleton) values(true);

create function public.public_ai_gate(owner_id uuid, chat_id text, ticket uuid, wait_until timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g prism.public_ai_guard%rowtype;
begin
 if ticket is null or owner_id is null or owner_id is distinct from prism.bot_owner() then return null; end if;
 if chat_id is not null and not exists(select from prism.tg_owner where person=owner_id and enabled and chat::text=chat_id) then return null; end if;
 select * into strict g from prism.public_ai_guard where singleton for update;
 if wait_until is not null then
   if g.lease is distinct from ticket then return null; end if;
   update prism.public_ai_guard set retry_at=greatest(retry_at,wait_until) where singleton and lease=ticket;
   return jsonb_build_object('status','limited');
 end if;
 if g.retry_at>clock_timestamp() then return jsonb_build_object('status','limited','until',g.retry_at);end if;
 if g.busy_until>clock_timestamp() or g.lease=ticket then return jsonb_build_object('status','busy');end if;
 update prism.public_ai_guard set lease=ticket,busy_until=clock_timestamp()+interval '20 seconds' where singleton;
 return jsonb_build_object('status','ok');
end $$;
revoke all on function public.public_ai_gate(uuid,text,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.public_ai_gate(uuid,text,uuid,timestamptz) to service_role;
