import test from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync,readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {roles,uid,login,facts} from './database.mjs'

test('Closing scope, transfer and financial integrity',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;grant usage on schema auth to authenticated;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;`)
 const migrations=readdirSync('supabase/migrations').sort()
 for(const f of migrations.filter(x=>x<'0015'))await db.exec(readFileSync('supabase/migrations/'+f,'utf8'))
 const one=async(sql,...args)=>Object.values((await db.query(sql,args)).rows[0])[0]
 for(const [i,role] of roles.entries()){
  await db.query('insert into auth.users values ($1)',[uid(i)])
  await db.query('insert into profiles values ($1,$2,$3,$4)',[uid(i),role,[null,'HCM','HN',null][i],i===2?'HN1':null])
 }
 const now=Date.now()-5000,day=86400000
 const iso=ms=>new Date(ms).toISOString()
 async function lead(sender,branch,phone,age){
  const row={sender,branch,phone,at:iso(now-age),event_id:sender,assignee_id:branch+'1'}
  await one("select ingest('conversations',$1)",JSON.stringify([row]))
  return one('select id from leads where sender=$1',sender)
 }
 const hn=await lead('owner','HN','0991110001',14*day-1000)
 const hc=await lead('next','HCM','0991110001',day)
 const dn=await lead('other','DN','0991110002',day)
 const past=await lead('past','HN','0991110003',130*day)
 const close=(id,lid,s,at=null)=>one('select close_enrollment($1,$2,$3,$4)',id,lid,s,at)
 const pay=(tx,id,n)=>one('select record_payment($1,$2,$3)',tx,id,n)
 await t.test('Reject same closer on invisible lead, forged times and wrong roles',async()=>{
  for(const [role,sale] of [[2,'HN1'],[1,'HCM1'],[3,'DN1']]){
   await login(db,role)
   await assert.rejects(close('denied',dn,sale),{code:'42501'})
  }
  await login(db,2)
  await assert.rejects(close('forged',hn,'HN1',iso(now)),{code:'42501'})
  await login(db,0)
  for(const at of [iso(now-20*day),iso(now+day),'infinity'])await assert.rejects(close('bad',hn,'HN1',at),/invalid close time/)
  assert.equal(await one('select count(*) from enrollments'),0)
 })
 await t.test('Same phone on separate leads at 14 days minus one second',async()=>{
  assert.notEqual(hn,hc)
  const r=await close('window',hc,'HCM1',iso(now))
  assert.equal(r.lead_owner_id,'HN1')
  assert.equal(r.split_applied,true)
 })
 await t.test('CEO handoff, manager sees order and cash but no foreign lead or PII',async()=>{
  const r=await close('transfer',dn,'HCM1',iso(now))
  assert.equal(r.lead_owner_id,'DN1')
  await login(db,1)
  assert.equal(await one("select count(*) from enrollments where id='transfer'"),1)
  assert.equal(await one("select count(*) from leads where branch='DN'"),0)
  await pay('part1','transfer',101)
  await pay('part2','transfer',102)
  await pay('partial','transfer',-100)
  assert.equal(await one("select count(*) from payments where enrollment_id='transfer'"),3)
  const f=await facts(db)
  assert.equal(f.cash.length,1)
  assert.equal(f.cash[0].branch,'HCM')
  assert.equal(f.cash[0].net,103)
  assert.equal(f.metrics.find(x=>x.key==='HCM1').split_credit,62)
  await pay('all','transfer',-103)
  assert.equal((await facts(db)).cash[0].net,0)
 })
 await t.test('Lifetime rounding carries across the window, sale without cohort still counted',async()=>{
  await login(db,0)
  await close('carry',past,'DN2',iso(now-129*day))
  await db.exec("reset role;insert into payments values('initial','carry',102,now()-interval '100 days')")
  await login(db,0)
  await pay('refund','carry',-1)
  const f=await facts(db),sales=f.metrics.filter(m=>m.kind==='sale')
  assert.equal(sales.length,9)
  assert.equal(sales.find(x=>x.key==='DN2').leads,0)
  assert.equal(sales.find(x=>x.key==='DN2').split_credit,-1)
  assert.equal(sales.reduce((s,x)=>s+x.total_credit,0),-1)
  assert.equal(f.cash.reduce((s,x)=>s+x.net,0),-1)
 })
 await t.test('Report projections match the original and enforce RPC permissions',async()=>{
  const before=await facts(db)
  const report=key=>one('select executive_report($1)',key)
  const keys=['branch','sale','cash']
  const expected=await Promise.all(keys.map(report))
  await db.exec('reset role')
  for(const f of migrations.filter(x=>x>='0015'))await db.exec(readFileSync('supabase/migrations/'+f,'utf8'))
  await login(db,0)
  assert.deepEqual(await facts(db),before)
  assert.deepEqual(await Promise.all(keys.map(report)),expected)
  for(const i of [1,2,3]){
   await login(db,i)
   await assert.rejects(report('sale'),{code:'42501'})
   await assert.rejects(one("select report_model('all')"),{code:'42501'})
  }
 })
})
