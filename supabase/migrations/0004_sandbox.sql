begin;
create function sandbox_orders(batch jsonb) returns int language plpgsql security definer set search_path=public,pg_temp as $$
declare r jsonb; lid bigint; k text; t timestamptz; n int:=0;
begin
 for r in select * from jsonb_array_elements(batch) loop
  select lead_id into strict lid from receipts where event_id='chat:'||(r->>'event');
  k:=r->>'id'; t:=(r->>'at')::timestamptz;
  insert into enrollments values(k,lid,t) on conflict(id) do nothing;
  if not found then continue; end if;
  update leads set status='enrolled',trial=true where id=lid;
  insert into payments values(k||'-1',k,case when (r->>'parts')::boolean then 3000000 else 5000000 end,t);
  if (r->>'parts')::boolean then insert into payments values(k||'-2',k,2000000,t+interval '1 day'); end if;
  if r->>'refund' is not null then insert into payments values(k||'-R',k,-1000000,(r->>'refund')::timestamptz); end if;
  n:=n+1;
 end loop;
 update leads set trial=true,status='trial_booked' where sender like 'sandbox-%' and status='phone_captured' and id%3=0;
 insert into audit_log(action) values('sandbox/'||n);
 return n;
end $$;
revoke execute on function sandbox_orders from public,anon,authenticated;
grant execute on function sandbox_orders to service_role;
commit;
