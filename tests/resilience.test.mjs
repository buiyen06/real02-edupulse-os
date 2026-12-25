import test from 'node:test'
import assert from 'node:assert/strict'
import {database,login,facts,rows,uid} from './database.mjs'
import {analyze} from '../src/services/analyst.js'
import {deliver} from '../src/services/telegram.js'
import {input} from '../src/utils/input.js'

test('CSV costs',async()=>{
 const req=new Request('https://test',{method:'POST',headers:{'content-type':'text/csv'},body:'campaign_id,day,amount\n3,2026-01-01,100'})
 assert.deepEqual(await input(req,true),[{campaign_id:'3',day:'2026-01-01',amount:'100'}])
})
test('Cross-check, fault injection and window boundaries',async t=>{
 const db=await database()
 t.after(()=>db.close())
 const one=async q=>Object.values((await rows(db,q))[0])[0]
 const rpc=async(name,{op,args})=>(await db.query('select '+name+'($1,$2) v',[op,JSON.stringify(args)])).rows[0].v
 const refunds=await one('select count(*) from payments where amount<0')
 const later=await one("select count(*) from payments p join enrollments e on e.id=p.enrollment_id where amount<0 and date_trunc('month',p.at at time zone 'Asia/Ho_Chi_Minh')>date_trunc('month',e.at at time zone 'Asia/Ho_Chi_Minh')")
 const sum=await one('select sum(amount)::bigint from payments')
 assert.ok(refunds>=30&&later>0)
 await login(db,0)
 const f=await facts(db)
 const report=await analyze(f)
 assert.equal(f.cash.reduce((a,x)=>a+x.net,0),sum)
 assert.equal(f.metrics.filter(x=>x.kind==='branch').length,3)
 assert.equal(report.summary.length,3)
 console.log({refunds,later,sum},report)
 await assert.rejects(db.exec('delete from audit_log'))
 await db.exec('reset role')
 const row={event_id:'test',sender:'t',branch:'HN',at:'2025-01-01T00:00:00Z',text:'bé 8 tuổi Quận 3, 090 123.4567 hoặc +84-901-234-567'}
 const batch=[row,{...row,branch:'DN',event_id:'b',at:'2025-01-08T00:00:00Z'},
 {...row,branch:'DN',event_id:'c',at:'2025-01-08T00:00:01Z'},
 ...[0,86400,86401].map(s=>({...row,event_id:'no'+s,sender:'no',text:'hello',at:new Date(1700000000000+s*1000).toISOString()}))]
 const send=()=>db.query("select ingest('conversations',$1) v",[JSON.stringify(batch)])
 const a=await Promise.all([send(),send()])
 assert.equal(a.reduce((n,x)=>n+x.rows[0].v.accepted,0),6)
 assert.equal(await one("select count(*) from leads where phone='0901234567'"),2)
 assert.equal(await one("select count(*) from leads where sender='no' and assignee_id is null"),2)
 const old=globalThis.fetch,env={TELEGRAM_TOKEN:'test',TEST_CHAT_ID:'test'}
 const enqueue=id=>rpc('delivery',{op:'enqueue',args:{id,payload:'test'}})
 try{
  for(const body of ['{"choices":["A","B","A"],"fake":9999999}','{}','bad']){
   globalThis.fetch=async()=>Response.json({candidates:[{content:{parts:[{text:body}]}}]})
   assert.deepEqual(await analyze(f,{GEMINI_KEY:'test'}),report)
  }
  for(const fn of [async()=>new Response('',{status:429}),async()=>{throw Error('timeout')}]){
   globalThis.fetch=fn
   assert.deepEqual(await analyze(f,{GEMINI_KEY:'test'}),report)
  }
  await db.query("select operate($1,'settings',$2)",[uid(0),'{"enabled":true}'])
  await enqueue('a')
  globalThis.fetch=async()=>Response.json({parameters:{retry_after:40}},{status:429})
  assert.equal(await deliver(env,rpc,'a'),'pending')
  assert.equal(await deliver(env,rpc,'a'),'unclaimed')
  await db.exec("update telegram_outbox set available=now()")
  globalThis.fetch=async()=>{throw Error('timeout')}
  assert.equal(await deliver(env,rpc,'a'),'uncertain')
  await enqueue('b')
  await rpc('delivery',{op:'claim',args:{id:'b'}})
  await db.exec("update telegram_outbox set available=now()-interval '1 hour';select tick()")
  assert.equal(await one("select state from telegram_outbox where id='b'"),'uncertain')
  const scheduled='2026-12-25T13:00:00Z'
  await rpc('delivery',{op:'enqueue',args:{id:'c',payload:'test',scheduled_at:scheduled}})
  globalThis.fetch=async()=>Response.json({ok:true,result:{message_id:12}})
  assert.equal(await deliver(env,rpc,'c'),'sent')
  assert.equal(await deliver(env,rpc,'c'),'unclaimed')
  assert.ok(await one("select confirmed_at>=queued_at and scheduled_at='2026-12-25T13:00:00Z' from telegram_outbox where id='c'"))
 }finally{globalThis.fetch=old}
})
