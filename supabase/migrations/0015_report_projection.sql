begin;
create or replace function report_model(section text) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare p profiles; d date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
 start_ts timestamptz:=((d-89)::timestamp at time zone 'Asia/Ho_Chi_Minh');
 end_ts timestamptz:=((d+1)::timestamp at time zone 'Asia/Ho_Chi_Minh');
 result jsonb;
begin
 select * into strict p from profiles where id=auth.uid();
 with cohort_leads as (
 select l.branch,l.assignee_id,l.source,l.topic,l.phone,l.trial,l.minutes,
 (l.at at time zone 'Asia/Ho_Chi_Minh')::date as day,e.id eid,
 case when l.source='Ads' then coalesce(l.campaign_id,'UNATTRIBUTED_ADS') end camp
 from leads l left join enrollments e on e.lead_id=l.id
 where section<>'cash' and l.at>=start_ts and l.at<end_ts
 and (p.branch is null or p.branch=l.branch) and (p.sale is null or p.sale=l.assignee_id)
 ), cash as (
 select e.closing_branch as branch,l.branch origin_branch,l.source,case when l.source='Ads' then coalesce(l.campaign_id,'UNATTRIBUTED_ADS') end camp,
 x.amount,(x.at at time zone 'Asia/Ho_Chi_Minh')::date as day
 from payments x join enrollments e on e.id=x.enrollment_id join leads l on l.id=e.lead_id
 where section<>'sale' and p.role<>'sales' and x.at>=start_ts and x.at<end_ts
 and (p.branch is null or p.branch in (l.branch,e.closing_branch))
 ), order_net as (
 select e.id,e.lead_owner_id,e.closing_sale_id,e.split_applied,
  sum(x.amount) filter(where x.at>=start_ts) net,
  coalesce(sum(x.amount) filter(where x.at<start_ts),0) prior
 from payments x join enrollments e on e.id=x.enrollment_id
 where section in ('all','sale') and p.role<>'marketing' and x.at<end_ts
 group by e.id having bool_or(x.at>=start_ts)
 ), allocations as (
 select *,trunc((prior+net)*0.4)-trunc(prior*0.4) owner_delta from order_net
 ), credit_rows as (
 select closing_sale_id sale_id,net self_amt,0::numeric split_amt from allocations where not split_applied
 union all select lead_owner_id,0::numeric,owner_delta from allocations where split_applied
 union all select closing_sale_id,0::numeric,net-owner_delta from allocations where split_applied
 ), sale_credit as (
 select c.sale_id as sale_key,coalesce(sum(c.self_amt),0)::bigint self_closed,coalesce(sum(c.split_amt),0)::bigint split_credit
 from credit_rows c join sales s on s.id=c.sale_id
 where (p.branch is null or p.branch=s.branch) and (p.sale is null or p.sale=s.id)
 group by 1),
 cohort as (
 select g.kind,g.key,count(*) leads,count(phone) phones,count(*) filter(where trial) trials,count(eid) enrolled,
 count(eid) filter(where trial) after_trial,round(avg(minutes),2) minutes,
 count(*) filter(where day>=d-6) week_now,count(*) filter(where day between d-13 and d-7) week_prior,
 count(*) filter(where source='Ads') al,count(phone) filter(where source='Ads') ap,count(eid) filter(where source='Ads') ae
 from cohort_leads cross join lateral (values ('branch',branch),('sale',assignee_id),('source',source),
 ('campaign',camp),('topic',case when source='Organic' then case when topic in ('Lộ trình thực tế','Trực diện') then topic else 'Khác' end end),
 ('total','all')) g(kind,key)
 where (section='all' or g.kind=section) and g.key is not null and (p.role<>'marketing' or g.kind<>'sale')
 and (p.role<>'sales' or g.kind in ('sale','total')) group by 1,2),
 finance as (
 select g.kind,g.key,sum(cost) spend,coalesce(sum(net),0) ads_net
 from (
 select c.branch,c.id camp,s.amount cost,null::bigint net from spend s join campaigns c on c.id=s.campaign_id
 where section in ('all','branch') and s.day between d-89 and d and (p.branch is null or p.branch=c.branch) and p.role<>'sales'
 union all select origin_branch,camp,null,amount from cash where section in ('all','branch') and source='Ads' and (p.branch is null or p.branch=origin_branch)
 ) x cross join lateral (values ('branch',branch),('campaign',camp),('source','Ads'),('total','all')) g(kind,key)
 where section='all' or g.kind=section group by 1,2),
 report_keys as (
 select kind,key from cohort union select kind,key from finance
 union select 'sale',s.id from sales s where section in ('all','sale') and p.role<>'marketing'
 and (p.branch is null or s.branch=p.branch) and (p.sale is null or s.id=p.sale)
 ), metrics as (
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
 from report_keys left join cohort using(kind,key) left join finance using(kind,key) left join sale_credit sc on kind='sale' and sc.sale_key=key),
 monthly as (select branch,to_char(day,'YYYY-MM') month_key,sum(greatest(amount,0)) gross,
 -sum(least(amount,0)) refund,sum(amount) net from cash where section in ('all','cash') and (p.branch is null or p.branch=branch) group by 1,2)
 select jsonb_build_object('date',d,'from',d-89,'role',p.role,'branch',p.branch,
 'metrics',coalesce((select jsonb_agg(to_jsonb(m) order by kind,key) from metrics m),'[]'),
 'cash',case when p.role in ('ceo','branch_manager') then (select jsonb_agg(to_jsonb(m) order by month,branch)
 from (select branch,month_key as month,gross,refund,net from monthly) m) end,
 'enabled',case when section='all' and p.role='ceo' then (select enabled from settings) end,
 'quality',case when section='all' and p.role='ceo' then receipt_stats('conversations') end,
 'spend_quality',case when section='all' and p.role='ceo' then receipt_stats('ad-spend') end,
 'legacy_receipts',case when section='all' and p.role='ceo' then receipt_stats('legacy') end)
 into result;
 return result;
end $$;

revoke execute on function report_model from public,anon,authenticated;
create or replace function fact_snapshot() returns jsonb
language sql security definer set search_path=public,pg_temp as $$ select report_model('all') $$;
create or replace function executive_report(section text) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare snapshot jsonb;
begin
 if not exists(select from profiles where id=auth.uid() and role='ceo') then raise insufficient_privilege; end if;
 if section is null or section not in ('branch','sale','cash') then raise exception 'report'; end if;
 snapshot:=report_model(section);
 if section='cash' then return coalesce(nullif(snapshot->'cash','null'::jsonb),'[]'); end if;
 return (select coalesce(jsonb_agg(item order by item->>'key'),'[]')
 from jsonb_array_elements(snapshot->'metrics') item where item->>'kind'=section);
end $$;
revoke execute on function executive_report from public,anon;
grant execute on function executive_report to authenticated;
commit;
