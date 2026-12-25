import {readdirSync,readFileSync} from 'node:fs'
import {regression} from './remediation.mjs'
// Local QA only. Clone the migrated fixture once per concurrency run.
import assert from 'node:assert/strict'
import {uid} from './database.mjs'
const {default:pg}=await import('pg').catch(()=>import('../.local/node_modules/pg/lib/index.js'))
const connect=async database=>{
 const c=new pg.Client({host:'127.0.0.1',port:55483,user:'qa',password:process.env.QA_PASSWORD,database})
 await c.connect()
 return c
}
const name='m2_'+Date.now()
const setup=await connect('template1')
try{
 await setup.query('create database '+name+' template postgres')
}finally{await setup.end()}
const a=await connect(name),b=await connect(name)
const one=async(c,q,v)=>(await c.query(q,v)).rows[0]
const login=(c,i)=>c.query("reset role;set role authenticated;set app.uid='"+uid(i)+"'")
const sample={sender:'qa',branch:'HN',assignee_id:'HN1',event_id:'qa',text:'(098) 999-1234',at:new Date().toISOString()}
const send=(c,r)=>one(c,"select ingest('conversations',$1) result",[JSON.stringify([r])])
try{
 console.log(name,await one(a,'select version()'))
 // Only upgrade the private clone of the M2 fixture. Never touch the source.
 const v=await one(a,"select to_regprocedure('public.close_enrollment(text,bigint,text,timestamptz)') as fn")
 if(!v.fn){
  for(const file of readdirSync('supabase/migrations').sort().filter(f=>f>='0010')){
   await a.query(readFileSync('supabase/migrations/'+file,'utf8'))
  }
 }
 assert.ok((await one(a,"select to_regprocedure('public.report_model(text)') as fn")).fn)
 await a.query("set role anon")
 await assert.rejects(a.query('select fact_snapshot()'),{code:'42501'})
 await a.query('reset role')
 assert.equal((await one(a,"select has_table_privilege('service_role','enrollments','DELETE') allowed")).allowed,false)
 await a.query("set app.uid='"+uid(0)+"'")
 await regression(a)
 await a.query('begin')
 assert.equal((await send(a,sample)).result.created,1)
 const pending=send(b,{...sample,event_id:'qa2',branch:'HCM',assignee_id:'HCM1'})
 await a.query('select pg_sleep(0.15)')
 assert.ok((await one(a,'select $1=any(pg_blocking_pids($2)) blocked',[a.processID,b.processID])).blocked)
 await a.query('commit')
 assert.equal((await pending).result.merged,1)
 assert.equal((await send(b,sample)).result.replayed,1)
 assert.equal((await one(a,"select count(*) n from leads where sender='qa'")).n,'1')
 const order=(await one(a,"select id from enrollments order by id limit 1")).id
 const balance=Number((await one(a,'select sum(amount) n from payments where enrollment_id=$1',[order])).n)
 await login(b,1)
 assert.equal((await one(b,"select count(*) n from leads where sender='qa'")).n,'0')
 await login(a,0)
 await login(b,0)
 const refund=(c,id)=>one(c,'select record_payment($1,$2,$3) result',[id,order,-balance])
 await a.query('begin')
 await refund(a,'r1')
 const second=refund(b,'r2').catch(e=>e)
 await a.query('select pg_sleep(0.15)')
 assert.ok((await one(a,'select $1=any(pg_blocking_pids($2)) blocked',[a.processID,b.processID])).blocked)
 await a.query('commit')
 assert.match((await second).message,/refund exceeds/)
 assert.equal((await refund(b,'r1')).result.replayed,true)
 for(let i=0;i<4;i++){
  await login(b,i)
  await assert.rejects(b.query("select operate($1,'settings','{}')",[uid(0)]),{code:'42501'})
  const f=(await one(b,'select fact_snapshot() f')).f
  if(i===1)assert.ok(f.cash.every(x=>x.branch==='HCM'))
  if(i>=2){
   assert.equal(f.cash,null)
   assert.equal((await one(b,'select count(*) n from payments')).n,'0')
  }
  if(i===2)assert.equal((await one(b,"select count(*) n from leads where assignee_id is distinct from 'HN1'")).n,'0')
  if(i===0){
   const total=f.metrics.find(x=>x.kind==='total')
   assert.equal(total.delta,total.week_now-total.week_prior)
   assert.equal(total.delta_pct,Number((100*total.delta/total.week_prior).toFixed(2)))
  }
  if(i===3)assert.equal((await one(b,'select count(*) n from leads')).n,'0')
  console.log(f.role,f.metrics.length)
 }
 console.log('Concurrent dedup, refund and branch isolation verified')
}finally{await a.end();await b.end()}
