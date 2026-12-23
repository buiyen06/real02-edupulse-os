begin;
create or replace function operate(actor_id uuid,op text,args jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare who text; pid bigint; due timestamptz; page text; key text; result jsonb;
begin
 select role into strict who from profiles where id=actor_id;
 if who<>'ceo' and not (who='marketing' and op in ('posts','audit','schedule','revise')) then raise insufficient_privilege; end if;
 pid:=(args->>'id')::bigint;
 case op
 when 'posts' then
  insert into posts(body,topic) values(trim(args->>'body'),trim(args->>'topic')) returning id into pid;
 when 'revise' then
  update posts set body=trim(args->>'body'),status='Draft',audit=null
   where id=pid and status in ('Draft','Audited');
  if not found then raise exception 'conflict'; end if;
 when 'reconcile' then
  update telegram_outbox set state=case when args->>'message_id' is null then 'failed' else 'sent' end,
    message_id=(args->>'message_id')::bigint
   where id=args->>'job' and state='uncertain' and
   (args->>'message_id' ~ '^[1-9][0-9]*$' or args->>'confirmed_absent'='true');
  if not found then raise exception 'conflict'; end if;
  insert into audit_log(actor,action) values(actor_id,'reconcile/'||(args->>'job'));
 when 'audit' then
  update posts set status='Audited',audit=args->'audit' where id=pid and status='Draft' and (args->>'original' is null or body=args->>'original') and args->'audit' is not null;
  if not found then raise exception 'conflict'; end if;
 when 'approve' then
  update posts set status='Approved' where id=pid and status='Audited';
  if not found then raise exception 'conflict'; end if;
 when 'schedule' then
  perform pg_advisory_xact_lock(20704);
  due:=date_trunc('minute',(args->>'at')::timestamptz);
  if due<now() or not isfinite(due) then raise exception 'past'; end if;
  update posts set status='Scheduled' where id=pid and status='Approved';
  if not found then raise exception 'conflict'; end if;
  foreach page in array array['HN','HCM','DN'] loop
   if exists(select from publishing_outbox where branch=page and due_at>=due and due_at<due+interval '1 minute') then
    raise exception 'schedule conflict';
   end if;
   insert into publishing_outbox(post,branch,due_at) values(pid,page,due);
   due:=due+make_interval(mins=>15+floor(random()*46)::int);
  end loop;
 when 'settings' then update settings set enabled=(args->>'enabled')::boolean;
 when 'digest' then
  if not (select enabled from settings) then raise exception 'disabled'; end if;
  key:='manual:'||(args->>'request_id')::uuid;
  insert into telegram_outbox(id,payload) values(key,args->>'payload') on conflict do nothing;
  select jsonb_build_object('id',id,'state',state) into result from telegram_outbox where id=key;
 else raise exception 'operation';
 end case;
 insert into audit_log(actor,action) values(actor_id,op||coalesce('/'||pid,''));
 return coalesce(result,jsonb_build_object('id',pid));
end $$;


create function workflow(op text,args jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is null or op not in ('approve','settings','posts','schedule','revise','reconcile','outbox') then
  raise insufficient_privilege;
 end if;
 if op='outbox' then
  if not exists(select from profiles where id=auth.uid() and role='ceo') then raise insufficient_privilege; end if;
  return (select coalesce(jsonb_agg(x),'[]') from
   (select id,state,available,attempts,message_id from telegram_outbox order by (state='uncertain') desc,available desc limit 100) x);
 end if;
 return operate(auth.uid(),op,args);
end $$;
revoke execute on function workflow from public,anon;
grant execute on function workflow to authenticated;
commit;
