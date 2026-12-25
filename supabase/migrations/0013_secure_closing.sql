begin;
set local lock_timeout = '5s';

-- The intake dedup window is not the commission window.
create or replace function close_enrollment(order_id text,lid bigint,closer_id text,closed_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare p profiles; l leads; cb text; ts timestamptz; owner text; cap timestamptz; is_split boolean;
begin
 select * into strict p from profiles where id=auth.uid();
 if p.role not in ('ceo','branch_manager','sales') or (closed_at is not null and p.role<>'ceo') then
  raise insufficient_privilege;
 end if;
 if order_id is null or order_id !~ '^[a-zA-Z0-9_-]{1,100}$' or closer_id is null then raise exception 'invalid order'; end if;
 perform pg_advisory_xact_lock(20702);
 select branch into cb from sales where id=closer_id;
 if cb is null then raise insufficient_privilege; end if;
 -- Only the CEO can approve a cross-branch handoff. Keep the original PII scope.
 select * into l from leads where id=lid and (
  p.role='ceo' or
  (p.role='branch_manager' and branch=p.branch and cb=p.branch) or
  (p.role='sales' and branch=p.branch and cb=p.branch and assignee_id=p.sale and p.sale=closer_id)
 ) for update;
 if not found then raise insufficient_privilege; end if;
 ts:=coalesce(closed_at,clock_timestamp());
 if l.phone is null or l.captured_at is null or l.status not in ('phone_captured','trial_booked') then raise exception 'not eligible'; end if;
 if not isfinite(ts) or ts<greatest(l.at,l.captured_at) or ts>clock_timestamp() then raise exception 'invalid close time'; end if;

 select ch.sale,ch.phone_captured_at into owner,cap
 from leads related join capture_history ch on ch.lead_id=related.id
 where related.phone=l.phone and ch.sale is not null
 and ch.phone_captured_at between ts-interval '336 hours' and ts
 order by ch.phone_captured_at,ch.evidence,ch.lead_id limit 1;
 is_split:=owner is not null and owner<>closer_id;
 insert into enrollments(id,lead_id,at,lead_owner_id,closing_sale_id,closing_branch,phone_captured_at,split_applied)
 values(order_id,lid,ts,owner,closer_id,cb,cap,is_split);
 update leads set status='enrolled' where id=lid;
 insert into audit_log(action) values('enroll/'||order_id||'/'||l.branch||'/'||cb||'/'||closer_id);
 return jsonb_build_object('id',order_id,'closing_sale_id',closer_id,'split_applied',is_split,
  'lead_owner_id',case when p.role='ceo' then owner end);
end $$;

create or replace function care(lid bigint,stage text,memo text,number_text text default null) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare l leads; v text:=clean_phone(number_text); ts timestamptz;
begin
 perform pg_advisory_xact_lock(20702);
 select * into strict l from leads where id=lid and assignee_id=(select sale from profiles where id=auth.uid() and role='sales') for update;
 if stage is null or memo is null or length(memo)>1500 or not (l.status=stage or stage='lost' and l.status<>'enrolled'
 or l.status='new' and stage='phone_captured' and v is not null
 or l.status='phone_captured' and stage in ('trial_booked','enrolled') or l.status='trial_booked' and stage='enrolled') then raise exception 'stage'; end if;
 ts:=clock_timestamp();
 if l.phone is null and stage='phone_captured' then
  insert into capture_history values(lid,ts,l.assignee_id,'care');
 end if;
 if stage='enrolled' and l.status<>stage then
  perform close_enrollment('care-'||lid,lid,l.assignee_id);
 end if;
 update leads set status=stage,note=memo,trial=trial or stage='trial_booked',
 phone=case when stage='phone_captured' then coalesce(phone,v) else phone end,
 captured_at=case when stage='phone_captured' then coalesce(captured_at,ts) else captured_at end where id=lid;
 insert into audit_log(action) values('care/'||lid||'/'||stage);
end $$;

alter policy visible_orders on enrollments using(exists(
 select from profiles p where p.id=auth.uid() and (p.role='ceo' or p.role='branch_manager' and p.branch=closing_branch)
));

-- The V1 sandbox importer omits the newer columns when bootstrapping an empty database.
create function fill_order_branch() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.closing_branch is null and new.closing_sale_id is null then
  select branch,assignee_id,captured_at into strict new.closing_branch,new.closing_sale_id,new.phone_captured_at
  from leads where id=new.lead_id;
 end if;
 if new.closing_sale_id is not null and not exists(select from sales where id=new.closing_sale_id and branch=new.closing_branch)
 then raise exception 'inconsistent closing branch'; end if;
 return new;
end $$;
revoke execute on function fill_order_branch from public,anon,authenticated;
create trigger check_order_branch before insert on enrollments for each row execute function fill_order_branch();

create or replace function record_payment(tx text,order_id text,vnd bigint) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare existing payments;
begin
 if tx is null or tx !~ '^[a-zA-Z0-9_-]{1,100}$' or vnd is null or vnd=0 or abs(vnd::numeric)>9007199254740991 then
  raise exception 'invalid transaction';
 end if;
 perform 1 from enrollments e join profiles p on p.id=auth.uid()
 where e.id=order_id and (p.role='ceo' or p.role='branch_manager' and p.branch=e.closing_branch) for update of e;
 if not found then raise insufficient_privilege; end if;
 select * into existing from payments where id=tx;
 if found then
  if existing.amount<>vnd or existing.enrollment_id<>order_id then raise exception 'conflicting transaction'; end if;
  return jsonb_build_object('id',tx,'replayed',true);
 end if;
 if vnd<0 and (select coalesce(sum(amount),0) from payments where enrollment_id=order_id)+vnd<0 then
  raise exception 'refund exceeds balance';
 end if;
 insert into payments values(tx,order_id,vnd,clock_timestamp());
 insert into audit_log(action) values('payment/'||tx);
 return jsonb_build_object('id',tx,'replayed',false);
end $$;

commit;
