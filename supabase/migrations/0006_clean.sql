begin;
create function clean_phone(raw text) returns text immutable strict language sql as $$
 select regexp_replace(regexp_replace(substring(raw from
 '(?<![0-9])(?:0|[+]?84)[ ().-]*[35789](?:[ ().-]*[0-9]){8}(?![0-9])'),
 '[^0-9]','','g'),'^84','0')
$$;
alter table receipts add column channel text, add column replays bigint not null default 0,
 add column event_at timestamptz, add column event_branch text references branches,
 add column captured_by text references sales, add column got_phone boolean;
update receipts set channel=case when event_id like 'chat:%' then 'conversations'
 when event_id like 'spend:%' then 'ad-spend' else 'legacy' end;
alter table receipts alter column channel set not null;
create index receipt_lead on receipts(lead_id,event_at);
alter table leads add column first_event text;
update leads l set first_event=r.event_id from receipts r where r.lead_id=l.id and not r.merged;
create or replace function ingest(kind text, batch jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare r jsonb; k text; v text; t timestamptz; b text; c text; s text; lid bigint; ext boolean; dup boolean;
 n int:=0; bad int:=0; cnt int; made int:=0; joined int:=0;
begin
 if kind not in ('conversations','ad-spend') or jsonb_array_length(batch)>500 then raise exception 'batch'; end if;
 perform pg_advisory_xact_lock(20702);
 for r in select * from jsonb_array_elements(batch) loop
  k:=case when kind='conversations' then 'chat:'||nullif(trim(r->>'event_id'),'') else 'spend:'||(r->>'campaign_id')||':'||(r->>'day') end;
  k:=coalesce(k,'invalid:'||kind||':'||md5(r::text));
  if length(k)>200 then k:='invalid:'||kind||':'||md5(k); end if;
  update receipts set replays=replays+1 where event_id=k;
   if found then continue; end if;
  begin
   if k like 'invalid:%' then raise exception 'key'; end if;
   c:=nullif(trim(r->>'campaign_id'),'');
   if kind='ad-spend' then
    if (r->>'day') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'date'; end if;
    insert into spend values(c,(r->>'day')::date,(r->>'amount')::bigint) on conflict do nothing;
    get diagnostics cnt=row_count;
    insert into receipts(event_id,channel) values(k,kind);
    n:=n+cnt;
    continue;
   end if;
   b:=r->>'branch'; s:=nullif(trim(r->>'assignee_id'),'');
   t:=(r->>'at')::timestamptz;
   if t is null or (r->>'at') !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' or nullif(trim(r->>'sender'),'') is null
     or not exists(select from branches where id=b)
     or s is not null and not exists(select from sales where id=s and branch=b)
     or c is not null and not exists(select from campaigns where id=c and branch=b)
     or coalesce(r->>'minutes','0') !~ '^[0-9]+([.][0-9]+)?$' then raise exception 'fields'; end if;
   v:=clean_phone(r->>'phone'); ext:=false;
   if v is null then v:=clean_phone(r->>'text'); ext:=v is not null; end if;
   select id into lid from leads where
    (phone=v and at between t-interval '168 hours' and t+interval '168 hours')
    or (branch=b and sender=r->>'sender' and (phone is null or v is null or phone=v)
      and at between t-interval '24 hours' and t+interval '24 hours')
    order by (phone=v) desc nulls last,abs(extract(epoch from at-t)),id limit 1;
   dup:=found;
   if dup then
    joined:=joined+1;
    -- Earlier touch can only correct an open lead in the same branch.
    update leads set at=t,first_event=k,campaign_id=c,topic=r->>'topic',minutes=(r->>'minutes')::numeric,
     source=case when c is not null or nullif(trim(r->>'ad_id'),'') is not null then 'Ads' else 'Organic' end
     where id=lid and branch=b and (t,k)<(at,first_event) and status in ('new','phone_captured')
     and not exists(select from audit_log where action like 'care/'||lid||'/%')
     and not exists(select from enrollments where lead_id=lid);
    update leads set phone=v,captured_at=t,status=case when status='new' then 'phone_captured' else status end
     where id=lid and phone is null and v is not null;
   else
    insert into leads(first_event,branch,sender,at,phone,captured_at,assignee_id,campaign_id,source,topic,minutes,status)
    values(k,b,r->>'sender',t,v,case when v is not null then t end,s,c,
     case when c is not null or nullif(trim(r->>'ad_id'),'') is not null then 'Ads' else 'Organic' end,
     r->>'topic',(r->>'minutes')::numeric,case when v is null then 'new' else 'phone_captured' end) returning id into lid;
   end if;
   insert into receipts(event_id,lead_id,extracted,merged,channel,event_at,event_branch,captured_by,got_phone)
    values(k,lid,ext,dup,kind,t,b,case when v is not null then s end,v is not null);
   if not dup then made:=made+1; end if;
   n:=n+1;
  exception when data_exception or integrity_constraint_violation or raise_exception then
   insert into receipts(event_id,channel) values(k,kind);
   insert into ingestion_dead_letters values(k,sqlstate);
   bad:=bad+1;
  end;
 end loop;
 insert into audit_log(action) values('ingest/'||kind||'/'||n||'/'||bad);
 return jsonb_build_object('received',jsonb_array_length(batch),'created',case when kind='ad-spend' then n else made end,'merged',joined,'accepted',n,'errors',bad,'replayed',jsonb_array_length(batch)-n-bad);
end $$;
revoke execute on function ingest from public,anon,authenticated;
grant execute on function ingest to service_role;
commit;
