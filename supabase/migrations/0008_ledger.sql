begin;
create trigger protect_orders before update or delete or truncate on enrollments for each statement execute function immutable_record();
revoke update,delete,truncate on enrollments,payments,audit_log from service_role;
create table capture_history(
 lead_id bigint references leads, phone_captured_at timestamptz not null,
 sale text references sales, evidence text not null,primary key(lead_id,evidence));
alter table capture_history enable row level security;
revoke all on capture_history from public,anon,authenticated;
insert into capture_history select id,captured_at,null,'legacy-unverified' from leads where captured_at is not null;
create function track_capture() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.got_phone then
  insert into capture_history values(new.lead_id,new.event_at,new.captured_by,new.event_id);
 end if;
 return new;
end $$;
revoke execute on function track_capture from public,anon,authenticated;
create trigger receipt_history after insert on receipts for each row execute function track_capture();

create or replace function care(lid bigint,stage text,memo text,number_text text default null) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare l leads; v text:=clean_phone(number_text);
begin
 perform pg_advisory_xact_lock(20702);
 select * into strict l from leads where id=lid and assignee_id=(select sale from profiles where id=auth.uid() and role='sales') for update;
 if stage is null or memo is null or length(memo)>1500 or not (l.status=stage or stage='lost' and l.status<>'enrolled'
 or l.status='new' and stage='phone_captured' and v is not null
 or l.status='phone_captured' and stage in ('trial_booked','enrolled') or l.status='trial_booked' and stage='enrolled') then raise exception 'stage'; end if;
 if l.phone is null and stage='phone_captured' then
  insert into capture_history values(lid,now(),l.assignee_id,'care');
 end if;
 update leads set status=stage,note=memo,trial=trial or stage='trial_booked',
 phone=case when stage='phone_captured' then coalesce(phone,v) else phone end,
 captured_at=case when stage='phone_captured' then coalesce(captured_at,now()) else captured_at end where id=lid;
 if stage='enrolled' and l.status<>stage then insert into enrollments(id,lead_id,at) values('care-'||lid,lid,now()); end if;
 insert into audit_log(action) values('care/'||lid||'/'||stage);
end $$;

create function record_payment(tx text,order_id text,vnd bigint) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare existing payments;
begin
 if tx is null or tx !~ '^[a-zA-Z0-9_-]{1,100}$' or vnd is null or vnd=0 or abs(vnd::numeric)>9007199254740991 then
  raise exception 'invalid transaction';
 end if;
 perform 1 from enrollments e join leads l on l.id=e.lead_id join profiles p on p.id=auth.uid()
 where e.id=order_id and (p.role='ceo' or p.role='branch_manager' and p.branch=l.branch) for update of e;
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
revoke execute on function record_payment from public,anon;
grant execute on function record_payment to authenticated;
commit;
