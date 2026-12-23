import test from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync,readFileSync} from 'node:fs'
import {seed} from '../scripts/seed_realistic_data.mjs'
import {uid,roles,login,facts,rows} from './database.mjs'
const {PGlite}=await import('@electric-sql/pglite').catch(()=>import('../.local/pglite/package/dist/index.js'))

test('CR-01 incremental migration preserves V1 data and splits 40/60 accurately',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
  create schema auth;grant usage on schema auth to authenticated;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;`)
 const files=readdirSync('supabase/migrations').sort()
 for(const f of files.filter(x=>x<'0010'))await db.exec(readFileSync('supabase/migrations/'+f,'utf8'))
 for(const [i,role] of roles.entries()){
  await db.query('insert into auth.users values ($1)',[uid(i)])
  await db.query('insert into profiles values ($1,$2,$3,$4)',[uid(i),role,[null,'HCM','HN',null][i],i===2?'HN1':null])
 }
 await seed((name,args)=>db.query(name==='ingest'?'select ingest($1,$2::jsonb)':'select sandbox_orders($1::jsonb)',
  [...(args.kind?[args.kind]:[]),JSON.stringify(args.batch)]))
 const one=async(q,v)=>Object.values((await db.query(q,v)).rows[0])[0]
 const before=[await one('select count(*)::int from leads'),await one('select count(*)::int from enrollments'),
  await one('select count(*)::int from payments'),await one('select sum(amount)::bigint from payments')]
 assert.deepEqual(before,[6300,1517,2080,7528000000])

 // Apply CR-01 and CR-02 incrementally on live data (NO reset, NO drop!)
 for(const f of files.filter(x=>x>='0010'))await db.exec(readFileSync('supabase/migrations/'+f,'utf8'))
 const after=[await one('select count(*)::int from leads'),await one('select count(*)::int from enrollments'),
  await one('select count(*)::int from payments'),await one('select sum(amount)::bigint from payments')]
 assert.deepEqual(after,before)

 // Verify V1 backfill totals match exact net revenue (7,528,000,000 VND)
 await login(db,0)
 const f0=await facts(db)
 const saleRows=f0.metrics.filter(m=>m.kind==='sale')
 assert.equal(saleRows.length,9)
 assert.equal(saleRows.reduce((s,m)=>s+m.self_closed+m.split_credit,0),7528000000)
 assert.equal(saleRows.reduce((s,m)=>s+m.split_credit,0),0)
 const baseHn1=saleRows.find(m=>m.key==='HN1').self_closed
 const baseHcm1=saleRows.find(m=>m.key==='HCM1').self_closed

 // Test all CR-01 scenarios in a rollbackable block
 await db.exec('reset role')
 const now=Date.now(),day=86400000
 const iso=ms=>new Date(ms).toISOString()
 const makeLead=async(id,branch,assignee,phone,atMs)=>{
  await db.query("select ingest('conversations',$1)",[JSON.stringify([{
   event_id:'cr01-'+id,branch,sender:'cr01-'+id,assignee_id:assignee,phone,at:iso(atMs),text:'hi'
  }])])
  return one('select id from leads where sender=$1',['cr01-'+id])
 }
 // 1. Same Sale (HN1 owns & HN1 closes) -> 100% self_closed
 const lSame=await makeLead('same','HN','HN1','0911000001',now-5*day)
 // 2. Cross-branch HN -> HCM Day 6 (within 14d) -> 40% HN1 / 60% HCM1 split_credit
 const lCross=await makeLead('cross','HN','HN1','0911000002',now-6*day)
 // 3. Exact 14 days (336h 0s) -> 40/60 split_credit
 const lExact=await makeLead('exact','HN','HN1','0911000003',now-14*day)
 // 4. 14 days + 1 second -> 0% owner / 100% self_closed for closer
 const lOver=await makeLead('over','HN','HN1','0911000004',now-14*day-1000)
 // 5. Unassigned lead (no lead_owner_id) -> 100% self_closed for closer
 const lNoOwner=await makeLead('noowner','HN',null,'0911000005',now-2*day)

 await login(db,0)
 const close=(oid,lid,closer,atMs)=>one('select close_enrollment($1,$2,$3,$4)',[oid,lid,closer,iso(atMs)])
 const pay=(tx,oid,vnd)=>one('select record_payment($1,$2,$3)',[tx,oid,vnd])
 const rSame=await close('CR-SAME',lSame,'HN1',now-4*day)
 assert.equal(rSame.split_applied,false)
 await pay('cr-same-1','CR-SAME',1000000)

 const rCross=await close('CR-CROSS',lCross,'HCM1',now)
 assert.equal(rCross.split_applied,true)
 assert.equal(rCross.lead_owner_id,'HN1')
 assert.equal(rCross.closing_sale_id,'HCM1')
 // Odd VND + partial refund check: +5000101 then -101 -> net 5000000 (40% = 2000000, 60% = 3000000)
 // First test odd net 101 -> +40 / +61
 await pay('cr-cross-1','CR-CROSS',101)

 const rExact=await close('CR-EXACT',lExact,'HCM1',now)
 assert.equal(rExact.split_applied,true)
 await pay('cr-exact-1','CR-EXACT',5000000)

 const rOver=await close('CR-OVER',lOver,'HCM1',now)
 assert.equal(rOver.split_applied,false)
 await pay('cr-over-1','CR-OVER',3000000)

 const rNoOwner=await close('CR-NOOWNER',lNoOwner,'HCM1',now)
 assert.equal(rNoOwner.split_applied,false)
 await pay('cr-noowner-1','CR-NOOWNER',2000000)

 const f1=await facts(db)
 const hn1=f1.metrics.find(m=>m.kind==='sale'&&m.key==='HN1')
 const hcm1=f1.metrics.find(m=>m.kind==='sale'&&m.key==='HCM1')
 // HN1: +1,000,000 self_closed (CR-SAME), +40 + 2,000,000 = 2,000,040 split_credit
 assert.equal(hn1.self_closed-baseHn1,1000000)
 assert.equal(hn1.split_credit,2000040)
 // HCM1: +3,000,000 (CR-OVER) + 2,000,000 (CR-NOOWNER) = 5,000,000 self_closed; +61 + 3,000,000 = 3,000,061 split_credit
 assert.equal(hcm1.self_closed-baseHcm1,5000000)
 assert.equal(hcm1.split_credit,3000061)
 // Exact global conservation of money:
 const expectedNet=7528000000+1000000+101+5000000+3000000+2000000
 assert.equal(f1.metrics.filter(m=>m.kind==='sale').reduce((s,m)=>s+m.self_closed+m.split_credit,0),expectedNet)

 // Verify branch_manager (HCM) sees HCM1's cross-branch credit but 0 HN leads!
 await login(db,1)
 const fHcm=await facts(db)
 const hcm1View=fHcm.metrics.find(m=>m.kind==='sale'&&m.key==='HCM1')
 assert.equal(hcm1View.split_credit,3000061)
 assert.equal(Number((await rows(db,"select count(*) n from leads where branch='HN'"))[0].n),0)

 // Verify sales (HN1) sees only own credit and still 0 spend
 await login(db,2)
 const fSale=await facts(db)
 assert.equal(fSale.metrics.filter(m=>m.kind==='sale').length,1)
 assert.equal(fSale.metrics.find(m=>m.kind==='sale').split_credit,2000040)
 assert.ok(fSale.metrics.every(m=>m.spend===null))

 // Security & negative refund split checks
 await login(db,3)
 await assert.rejects(one('select close_enrollment($1,$2,$3,$4)',['BAD-MKT',lSame,'HN1',iso(now)]),/permission|insufficient/i)
 await login(db,2)
 await assert.rejects(one('select close_enrollment($1,$2,$3,$4)',['BAD-SALE',lSame,'HCM1',iso(now)]),/permission|insufficient/i)
 await login(db,1)
 await assert.rejects(one('select close_enrollment($1,$2,$3,$4)',['BAD-BM',lSame,'HN1',iso(now)]),/permission|insufficient/i)
 // HCM branch_manager can record payment (and partial refund) on cross-branch HN -> HCM order CR-EXACT
 await one('select record_payment($1,$2,$3)',['cr-exact-ref','CR-EXACT',-1000001])
 await login(db,0)
 const f2=await facts(db)
 const hn1After=f2.metrics.find(m=>m.kind==='sale'&&m.key==='HN1')
 const hcm1After=f2.metrics.find(m=>m.kind==='sale'&&m.key==='HCM1')
 // CR-EXACT net changed from 5,000,000 -> 3,999,999 (owner trunc(3999999*0.4)=1599999, closer=2400000)
 assert.equal(hn1After.split_credit,2000040-(2000000-1599999))
 assert.equal(hcm1After.split_credit,3000061-(3000000-2400000))
 assert.equal(f2.metrics.filter(m=>m.kind==='sale').reduce((s,m)=>s+m.self_closed+m.split_credit,0),expectedNet-1000001)
})
