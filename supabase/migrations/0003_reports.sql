begin;
create function fact_snapshot() returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare p profiles; d date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date; result jsonb;
begin
 select * into strict p from profiles where id=auth.uid();
 with scope as materialized (
 select l.*, (l.at at time zone 'Asia/Ho_Chi_Minh')::date as day,e.id eid
 from leads l left join enrollments e on e.lead_id=l.id
 where (p.branch is null or p.branch=l.branch) and (p.sale is null or p.sale=l.assignee_id)
 ), cohort as (select * from scope where day between d-89 and d),
 cash as (
 select l.branch,l.source,l.campaign_id,x.amount,(x.at at time zone 'Asia/Ho_Chi_Minh')::date as day
 from scope l join payments x on x.enrollment_id=l.eid
 where p.role<>'sales' and (x.at at time zone 'Asia/Ho_Chi_Minh')::date between d-89 and d),
 costs as (
 select c.branch,c.id,sum(s.amount) amount from spend s join campaigns c on c.id=s.campaign_id
 where s.day between d-89 and d and (p.branch is null or p.branch=c.branch) and p.role<>'sales' group by 1,2),
 groupset as (
 select g.kind,g.key,count(*) leads,count(phone) phones,count(*) filter(where trial) trials,count(eid) enrolled,
 round(avg(minutes),2) minutes,count(*) filter(where day>=d-6) week_now,count(*) filter(where day between d-13 and d-7) week_prior
 from cohort cross join lateral (values ('branch',branch),('sale',assignee_id),('source',source),
 ('campaign',campaign_id),('topic',case when source='Organic' then topic end),('total','all')) g(kind,key)
 where g.key is not null and (p.role<>'marketing' or g.kind<>'sale') and (p.role<>'sales' or g.kind in ('sale','total'))
 group by 1,2),
 finance as (
 select g.*,
 (select sum(amount) from costs where case kind when 'branch' then branch=key when 'campaign' then id=key
 when 'source' then key='Ads' when 'total' then true else false end) spend,
 (select sum(amount) from cash where source='Ads' and case kind when 'branch' then branch=key when 'campaign' then campaign_id=key
 when 'source' then key='Ads' when 'total' then true else false end) ads_net,
 (select count(*) from cohort where source='Ads' and (kind<>'branch' or branch=key) and (kind<>'campaign' or campaign_id=key)) al,
 (select count(phone) from cohort where source='Ads' and (kind<>'branch' or branch=key) and (kind<>'campaign' or campaign_id=key)) ap,
 (select count(eid) from cohort where source='Ads' and (kind<>'branch' or branch=key) and (kind<>'campaign' or campaign_id=key)) ae
 from groupset g),
 metrics as (
 select kind,key,leads,phones,trials,enrolled,minutes,week_now,week_prior,week_now-week_prior delta,
 round(100.0*phones/leads,2) phone_rate,round(100.0*trials/nullif(phones,0),2) trial_rate,
 round(100.0*enrolled/nullif(trials,0),2) trial_close,round(100.0*enrolled/nullif(phones,0),2) close_rate,
 round(100.0*enrolled/leads,2) conversion,spend,round(spend/nullif(al,0),2) cpl,round(spend/nullif(ap,0),2) cpp,
 round(spend/nullif(ae,0),2) cpe,round(coalesce(ads_net,0)/nullif(spend,0),3) roas
 from finance),
 monthly as (select branch,to_char(day,'YYYY-MM') as month,sum(greatest(amount,0)) gross,
 -sum(least(amount,0)) refund,sum(amount) net from cash group by 1,2)
 select jsonb_build_object('date',d,'role',p.role,'branch',p.branch,
 'metrics',coalesce((select jsonb_agg(to_jsonb(m) order by kind,key) from metrics m),'[]'),
 'cash',case when p.role in ('ceo','branch_manager') then (select jsonb_agg(to_jsonb(m) order by month,branch) from monthly m) end,
 'enabled',case when p.role='ceo' then (select enabled from settings) end,
 'quality',case when p.role='ceo' then (select jsonb_build_object('received',count(*),'extracted',count(*) filter(where extracted),
 'merged',count(*) filter(where merged),'errors',(select count(*) from ingestion_dead_letters)) from receipts) end)
 into result;
 return result;
end $$;
revoke execute on function fact_snapshot from public,anon;
grant execute on function fact_snapshot to authenticated;

create function care(lid bigint,stage text,memo text,number_text text default null) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare l leads;
begin
 select * into strict l from leads where id=lid and assignee_id=(select sale from profiles where id=auth.uid() and role='sales') for update;
 if length(memo)>1500 or not (l.status=stage or stage='lost' and l.status<>'enrolled'
 or l.status='new' and stage='phone_captured' and number_text is not null
 or l.status='phone_captured' and stage='trial_booked' or l.status='trial_booked' and stage='enrolled') then raise exception 'stage'; end if;
 update leads set status=stage,note=memo,trial=trial or stage='trial_booked',
 phone=case when stage='phone_captured' then coalesce(phone,number_text) else phone end,
 captured_at=case when stage='phone_captured' then coalesce(captured_at,now()) else captured_at end where id=lid;
 if stage='enrolled' and l.status<>stage then insert into enrollments values('care-'||lid,lid,now()); end if;
 insert into audit_log(action) values('care/'||lid||'/'||stage);
end $$;
revoke execute on function care from public,anon;
grant execute on function care to authenticated;
commit;
