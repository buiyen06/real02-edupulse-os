begin;
alter table enrollments
 add column lead_owner_id text references sales,
 add column closing_sale_id text references sales,
 add column closing_branch text references branches,
 add column phone_captured_at timestamptz,
 add column split_applied boolean not null default false;

drop trigger protect_orders on enrollments;
update enrollments e set
 closing_sale_id=l.assignee_id,
 closing_branch=l.branch,
 phone_captured_at=coalesce(
  (select ch.phone_captured_at from capture_history ch
   where ch.lead_id=e.lead_id and ch.sale is not null
     and ch.phone_captured_at between e.at-interval '336 hours' and e.at
   order by ch.phone_captured_at asc,ch.evidence asc limit 1),
  l.captured_at),
 lead_owner_id=coalesce(
  (select ch.sale from capture_history ch
   where ch.lead_id=e.lead_id and ch.sale is not null
     and ch.phone_captured_at between e.at-interval '336 hours' and e.at
   order by ch.phone_captured_at asc,ch.evidence asc limit 1),
  l.assignee_id),
 split_applied=false
from leads l where l.id=e.lead_id;

update enrollments set split_applied=(
 lead_owner_id is not null and closing_sale_id is not null
 and lead_owner_id<>closing_sale_id and phone_captured_at is not null
 and at>=phone_captured_at and at<=phone_captured_at+interval '336 hours');

create trigger protect_orders before update or delete or truncate on enrollments for each statement execute function immutable_record();

create function close_enrollment(order_id text,lid bigint,closer_id text,closed_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare p profiles; l leads; cb text; ts timestamptz:=coalesce(closed_at,now());
 owner text; cap timestamptz; is_split boolean;
begin
 if order_id is null or order_id !~ '^[a-zA-Z0-9_-]{1,100}$' or closer_id is null then raise exception 'invalid order'; end if;
 select * into strict p from profiles where id=auth.uid();
 select branch into strict cb from sales where id=closer_id;
 if not (p.role='ceo' or p.role='branch_manager' and p.branch=cb or p.role='sales' and p.sale=closer_id) then
  raise insufficient_privilege;
 end if;
 select * into strict l from leads where id=lid for update;
 if l.phone is null then raise exception 'phone required'; end if;
 select ch.sale,ch.phone_captured_at into owner,cap from capture_history ch
  where ch.lead_id=lid and ch.sale is not null and ch.phone_captured_at between ts-interval '336 hours' and ts
  order by ch.phone_captured_at asc,ch.evidence asc limit 1;
 if owner is null and l.captured_at is not null and l.assignee_id is not null
   and l.captured_at between ts-interval '336 hours' and ts then
  owner:=l.assignee_id; cap:=l.captured_at;
 end if;
 is_split:=(owner is not null and owner<>closer_id and cap is not null and ts>=cap and ts<=cap+interval '336 hours');
 insert into enrollments(id,lead_id,at,lead_owner_id,closing_sale_id,closing_branch,phone_captured_at,split_applied)
  values(order_id,lid,ts,owner,closer_id,cb,cap,is_split);
 update leads set status='enrolled' where id=lid;
 insert into audit_log(action) values('enroll/'||order_id);
 return jsonb_build_object('id',order_id,'lead_owner_id',owner,'closing_sale_id',closer_id,'split_applied',is_split);
end $$;
revoke execute on function close_enrollment from public,anon;
grant execute on function close_enrollment to authenticated;

create or replace function care(lid bigint,stage text,memo text,number_text text default null) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare l leads; v text:=clean_phone(number_text); ts timestamptz:=now(); owner text; cap timestamptz; is_split boolean;
begin
 perform pg_advisory_xact_lock(20702);
 select * into strict l from leads where id=lid and assignee_id=(select sale from profiles where id=auth.uid() and role='sales') for update;
 if stage is null or memo is null or length(memo)>1500 or not (l.status=stage or stage='lost' and l.status<>'enrolled'
 or l.status='new' and stage='phone_captured' and v is not null
 or l.status='phone_captured' and stage in ('trial_booked','enrolled') or l.status='trial_booked' and stage='enrolled') then raise exception 'stage'; end if;
 if l.phone is null and stage='phone_captured' then
  insert into capture_history values(lid,ts,l.assignee_id,'care');
 end if;
 update leads set status=stage,note=memo,trial=trial or stage='trial_booked',
 phone=case when stage='phone_captured' then coalesce(phone,v) else phone end,
 captured_at=case when stage='phone_captured' then coalesce(captured_at,ts) else captured_at end where id=lid;
 if stage='enrolled' and l.status<>stage then
  select ch.sale,ch.phone_captured_at into owner,cap from capture_history ch
   where ch.lead_id=lid and ch.sale is not null and ch.phone_captured_at between ts-interval '336 hours' and ts
   order by ch.phone_captured_at asc,ch.evidence asc limit 1;
  if owner is null then owner:=l.assignee_id; cap:=coalesce(l.captured_at,ts); end if;
  is_split:=(owner is not null and owner<>l.assignee_id and cap is not null and ts>=cap and ts<=cap+interval '336 hours');
  insert into enrollments(id,lead_id,at,lead_owner_id,closing_sale_id,closing_branch,phone_captured_at,split_applied)
   values('care-'||lid,lid,ts,owner,l.assignee_id,l.branch,cap,is_split);
 end if;
 insert into audit_log(action) values('care/'||lid||'/'||stage);
end $$;

create or replace function record_payment(tx text,order_id text,vnd bigint) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare existing payments;
begin
 if tx is null or tx !~ '^[a-zA-Z0-9_-]{1,100}$' or vnd is null or vnd=0 or abs(vnd::numeric)>9007199254740991 then
  raise exception 'invalid transaction';
 end if;
 perform 1 from enrollments e join leads l on l.id=e.lead_id join profiles p on p.id=auth.uid()
 where e.id=order_id and (p.role='ceo' or p.role='branch_manager' and (p.branch=l.branch or p.branch=e.closing_branch)) for update of e;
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

create or replace function fact_snapshot() returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare p profiles; d date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date; result jsonb;
begin
 select * into strict p from profiles where id=auth.uid();
 with scope as materialized (
 select l.*, (l.at at time zone 'Asia/Ho_Chi_Minh')::date as day,e.id eid,
 case when source='Ads' then coalesce(campaign_id,'UNATTRIBUTED_ADS') end camp
 from leads l left join enrollments e on e.lead_id=l.id
 where (p.branch is null or p.branch=l.branch) and (p.sale is null or p.sale=l.assignee_id)
 ), cash as (
 select l.branch,l.source,l.camp,x.amount,(x.at at time zone 'Asia/Ho_Chi_Minh')::date as day
 from scope l join payments x on x.enrollment_id=l.eid
 where p.role<>'sales' and (x.at at time zone 'Asia/Ho_Chi_Minh')::date between d-89 and d),
 order_net as (
 select e.id,e.lead_owner_id,e.closing_sale_id,e.split_applied,sum(x.amount)::bigint net
 from enrollments e join payments x on x.enrollment_id=e.id
 where p.role<>'marketing' and (x.at at time zone 'Asia/Ho_Chi_Minh')::date between d-89 and d
 group by e.id,e.lead_owner_id,e.closing_sale_id,e.split_applied),
 credit_rows as (
 select closing_sale_id sale_id,net self_amt,0::bigint split_amt from order_net where not split_applied and closing_sale_id is not null
 union all select lead_owner_id,0::bigint,trunc(net*0.4)::bigint from order_net where split_applied and lead_owner_id is not null
 union all select closing_sale_id,0::bigint,(net-trunc(net*0.4)::bigint) from order_net where split_applied and closing_sale_id is not null),
 sale_credit as (
 select c.sale_id as sale_key,coalesce(sum(c.self_amt),0)::bigint self_closed,coalesce(sum(c.split_amt),0)::bigint split_credit
 from credit_rows c join sales s on s.id=c.sale_id
 where (p.branch is null or p.branch=s.branch) and (p.sale is null or p.sale=s.id)
 group by 1),
 cohort as (
 select g.kind,g.key,count(*) leads,count(phone) phones,count(*) filter(where trial) trials,count(eid) enrolled,
 count(eid) filter(where trial) after_trial,round(avg(minutes),2) minutes,
 count(*) filter(where day>=d-6) week_now,count(*) filter(where day between d-13 and d-7) week_prior,
 count(*) filter(where source='Ads') al,count(phone) filter(where source='Ads') ap,count(eid) filter(where source='Ads') ae
 from scope cross join lateral (values ('branch',branch),('sale',assignee_id),('source',source),
 ('campaign',camp),('topic',case when source='Organic' then case when topic in ('Lộ trình thực tế','Trực diện') then topic else 'Khác' end end),
 ('total','all')) g(kind,key)
 where day between d-89 and d and g.key is not null and (p.role<>'marketing' or g.kind<>'sale')
 and (p.role<>'sales' or g.kind in ('sale','total')) group by 1,2),
 finance as (
 select g.kind,g.key,sum(cost) spend,coalesce(sum(net),0) ads_net
 from (
 select c.branch,c.id camp,s.amount cost,null::bigint net from spend s join campaigns c on c.id=s.campaign_id
 where s.day between d-89 and d and (p.branch is null or p.branch=c.branch) and p.role<>'sales'
 union all select branch,camp,null,amount from cash where source='Ads'
 ) x cross join lateral (values ('branch',branch),('campaign',camp),('source','Ads'),('total','all')) g(kind,key)
 group by 1,2),
 metrics as (
 select kind,key,coalesce(leads,0) leads,coalesce(phones,0) phones,coalesce(trials,0) trials,coalesce(enrolled,0) enrolled,
 coalesce(enrolled-after_trial,0) direct_enrollments,minutes,coalesce(week_now,0) week_now,coalesce(week_prior,0) week_prior,
 coalesce(week_now-week_prior,0) delta,round(100.0*(week_now-week_prior)/nullif(week_prior,0),2) delta_pct,
 round(100.0*phones/leads,2) phone_rate,round(100.0*trials/nullif(phones,0),2) trial_rate,
 round(100.0*after_trial/nullif(trials,0),2) trial_close,round(100.0*enrolled/nullif(phones,0),2) close_rate,
 round(100.0*enrolled/leads,2) conversion,spend,coalesce(al,0) ads_leads,coalesce(ap,0) ads_phones,coalesce(ae,0) ads_enrolled,
 case when p.role<>'sales' and kind<>'sale' then coalesce(ads_net,0) end ads_net,
 round(spend/nullif(al,0),2) cpl,round(spend/nullif(ap,0),2) cpp,round(spend/nullif(ae,0),2) cpe,
 round(ads_net/nullif(spend,0),3) roas,
 case when kind='sale' then coalesce(sc.self_closed,0) end self_closed,
 case when kind='sale' then coalesce(sc.split_credit,0) end split_credit,
 case when kind='sale' then coalesce(sc.self_closed,0)+coalesce(sc.split_credit,0) end total_credit
 from cohort full join finance using(kind,key) left join sale_credit sc on kind='sale' and sc.sale_key=key),
 monthly as (select branch,to_char(day,'YYYY-MM') month_key,sum(greatest(amount,0)) gross,
 -sum(least(amount,0)) refund,sum(amount) net from cash group by 1,2)
 select jsonb_build_object('date',d,'from',d-89,'role',p.role,'branch',p.branch,
 'metrics',coalesce((select jsonb_agg(to_jsonb(m) order by kind,key) from metrics m),'[]'),
 'cash',case when p.role in ('ceo','branch_manager') then (select jsonb_agg(to_jsonb(m) order by month,branch)
 from (select branch,month_key as month,gross,refund,net from monthly) m) end,
 'enabled',case when p.role='ceo' then (select enabled from settings) end,
 'quality',case when p.role='ceo' then receipt_stats('conversations') end,
 'spend_quality',case when p.role='ceo' then receipt_stats('ad-spend') end,
 'legacy_receipts',case when p.role='ceo' then receipt_stats('legacy') end)
 into result;
 return result;
end $$;
commit;
