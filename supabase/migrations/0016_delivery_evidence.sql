begin;
-- Leave timestamps unknown for pre-existing deliveries.
alter table telegram_outbox add column queued_at timestamptz,add column scheduled_at timestamptz,
 add column confirmed_at timestamptz;
alter table telegram_outbox alter column queued_at set default clock_timestamp();
create function stamp_confirmation() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.state='sent' and old.state<>'sent' then new.confirmed_at:=clock_timestamp(); end if;
 return new;
end $$;
revoke execute on function stamp_confirmation from public,anon,authenticated;
create trigger confirm_delivery before update of state on telegram_outbox for each row execute function stamp_confirmation();
create or replace function delivery(op text,args jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare job telegram_outbox;
begin
 if op='enqueue' then
  insert into telegram_outbox(id,payload,scheduled_at) values(args->>'id',args->>'payload',(args->>'scheduled_at')::timestamptz) on conflict do nothing;
 elsif op='claim' and (select enabled from settings) then
  update telegram_outbox set state='sending',attempts=attempts+1,available=now()+interval '2 minutes'
  where id=(select id from telegram_outbox where state='pending' and available<=now()
  and (args->>'id' is null or id=args->>'id') order by available limit 1 for update skip locked) returning * into job;
  if found then return to_jsonb(job); end if;
 elsif op in ('sent','pending','failed','uncertain') then
  update telegram_outbox set state=case when attempts>=4 and op='pending' then 'failed' else op end,
  available=now()+make_interval(secs=>greatest(30,(args->>'delay')::int)),message_id=(args->>'message_id')::bigint
  where id=args->>'id' and state='sending' and attempts=(args->>'attempts')::int returning * into job;
  return to_jsonb(job.state);
 end if;
 return null;
end $$;
create or replace function workflow(op text,args jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is null or op not in ('approve','settings','posts','schedule','revise','reconcile','outbox') then
  raise insufficient_privilege;
 end if;
 if op='outbox' then
  if not exists(select from profiles where id=auth.uid() and role='ceo') then raise insufficient_privilege; end if;
  return (select coalesce(jsonb_agg(x),'[]') from
   (select id,state,available,attempts,message_id,scheduled_at,queued_at,confirmed_at from telegram_outbox order by (state='uncertain') desc,available desc limit 100) x);
 end if;
 return operate(auth.uid(),op,args);
end $$;
revoke execute on function workflow from public,anon;
grant execute on function workflow to authenticated;
commit;
