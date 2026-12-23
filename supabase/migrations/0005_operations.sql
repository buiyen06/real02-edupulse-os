begin;
create function operate(actor_id uuid,op text,args jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare who text; pid bigint; due timestamptz; page text; key text; result jsonb;
begin
 select role into strict who from profiles where id=actor_id;
 if who<>'ceo' and not (who='marketing' and op in ('posts','audit','schedule')) then raise insufficient_privilege; end if;
 pid:=(args->>'id')::bigint;
 case op
 when 'posts' then
  insert into posts(body,topic) values(trim(args->>'body'),trim(args->>'topic')) returning id into pid;
 when 'audit' then
  update posts set status='Audited',audit=args->'audit' where id=pid and status='Draft' and args->'audit' is not null;
  if not found then raise exception 'conflict'; end if;
 when 'approve' then
  update posts set status='Approved' where id=pid and status='Audited';
  if not found then raise exception 'conflict'; end if;
 when 'schedule' then
  due:=(args->>'at')::timestamptz;
  if due<now() or not isfinite(due) then raise exception 'past'; end if;
  update posts set status='Scheduled' where id=pid and status='Approved';
  if not found then raise exception 'conflict'; end if;
  foreach page in array array['HN','HCM','DN'] loop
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

create function tick() returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare local_time timestamp:=now() at time zone 'Asia/Ho_Chi_Minh'; boss uuid;
begin
 perform pg_advisory_xact_lock(20703);
 update publishing_outbox set published_at=now(),mock_id='mock-'||post||'-'||branch where published_at is null and due_at<=now();
 update posts p set status='Published' where status='Scheduled' and not exists
 (select from publishing_outbox where post=p.id and published_at is null);
 update publishing_outbox set h24=10+floor(random()*200)::int where h24 is null and published_at<=now()-interval '24 hours';
 update publishing_outbox set h72=h24+floor(random()*400)::int where h72 is null and published_at<=now()-interval '72 hours';
 update telegram_outbox set state='uncertain' where state='sending' and available<now();
 if local_time::time>=time '20:00' and (select enabled from settings)
 and not exists(select from telegram_outbox where id='daily:'||local_time::date) then
  select id into boss from profiles where role='ceo' order by id limit 1;
  if boss is not null then
   perform set_config('request.jwt.claim.sub',boss::text,true);
   return jsonb_build_object('id','daily:'||local_time::date,'facts',fact_snapshot());
  end if;
 end if;
 return null;
end $$;
create function delivery(op text,args jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare job telegram_outbox;
begin
 if op='enqueue' then
  insert into telegram_outbox(id,payload) values(args->>'id',args->>'payload') on conflict do nothing;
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
revoke execute on function operate,tick,delivery from public,anon,authenticated;
grant execute on function operate,tick,delivery to service_role;
commit;
