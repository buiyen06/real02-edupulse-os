begin;
create function receipt_stats(ch text) returns jsonb language sql stable as $$
 select jsonb_build_object('received',count(*),'created',count(*) filter(where not merged and d.event_id is null),
 'merged',count(*) filter(where merged),'errors',count(d.event_id),'extracted',count(*) filter(where extracted),
 'replayed',coalesce(sum(replays),0),'attempts',count(*)+coalesce(sum(replays),0))
 from receipts r left join ingestion_dead_letters d using(event_id) where channel=ch
$$;
revoke execute on function receipt_stats from public,anon,authenticated;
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
 round(ads_net/nullif(spend,0),3) roas
 from cohort full join finance using(kind,key)),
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
