import {regression} from './remediation.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {database,login,facts,rows,uid} from './database.mjs'
import {audit} from '../src/services/content.js'
import {analyze} from '../src/services/analyst.js'
import {generate} from '../scripts/seed_realistic_data.mjs'
import worker from '../src/worker.js'

test('Worker login cookie and CSRF',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({access_token:'sample',expires_in:300}))
 const env={SUPABASE_URL:'https://example.test',SERVICE_KEY:'admin',ANON_KEY:'anon'}
 const post=headers=>worker.fetch(new Request('https://example.test/api/login',{method:'POST',headers,body:JSON.stringify({email:'a',password:'b'})}),env)
 assert.equal((await post({})).status,403)
 const r=await post({Origin:'https://example.test','X-Edu-CSRF':'1'})
 assert.match(r.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Lax/)
 assert.deepEqual(await r.json(),{ok:true})
})
test('Core V1 on PostgreSQL',async t=>{
 const db=await database()
 t.after(()=>db.close())
 await t.test('M2 regression',()=>regression(db))
 const query=q=>rows(db,q)
 const count=async from=>Number((await query('select count(*) n from '+from))[0].n)
 await t.test('Quality and attribution of alerts',async()=>{
  assert.ok(await count('payments where amount<0')>=30)
  const seed=generate()
  const replay=await db.query("select ingest('ad-spend',$1) r",[JSON.stringify(seed.spend.slice(0,2))])
  assert.equal(replay.rows[0].r.replayed,2)
  await login(db,0)
  const f=await facts(db),q=f.quality
  console.log(q)
  assert.equal(q.received,seed.conversations.length)
  assert.equal(f.spend_quality.received,seed.spend.length)
  assert.ok(q.extracted>0&&q.merged>0&&q.errors===45)
  assert.ok(await count('leads')>=5000&&await count('enrollments')>=1200)
  const a=await analyze(f)
  console.log(a.alerts.map(x=>x.text))
  assert.deepEqual(new Set(a.alerts.map(x=>x.level)),new Set(['P0','P1','P2']))
  assert.ok(a.alerts.some(x=>x.text.includes('#3 ')))
  assert.ok(a.alerts.some(x=>x.text.includes('HN1 ')))
  await assert.rejects(query('delete from payments'))
 })
 await t.test('RLS and sales workflow',async()=>{
  await login(db,1)
  assert.ok(await count('payments')>0)
  assert.equal(await count("leads where branch!='HCM'"),0)
  assert.ok((await facts(db)).cash.every(x=>x.branch==='HCM'))
  await login(db,2)
  assert.equal(await count("leads where assignee_id is distinct from 'HN1'"),0)
  assert.equal(await count('payments'),0)
  await assert.rejects(query('select * from spend'))
  assert.ok((await facts(db)).metrics.every(x=>x.spend===null))
  const [{id}]=await query("select id from leads where status='new' limit 1")
  await assert.rejects(query("select care("+id+",'enrolled','')"))
  for(const s of ['phone_captured','trial_booked','enrolled'])await query("select care("+id+",'"+s+"','','0901234567')")
  await login(db,3)
  for(const table of ['payments','leads','enrollments'])assert.equal(await count(table),0)
  assert.equal((await facts(db)).cash,null)
 })
 await t.test('Approval, jitter, cron and outbox',async()=>{
  await db.exec('reset role')
  const op=async(i,name,args)=>(await db.query('select operate($1,$2,$3) r',[uid(i),name,JSON.stringify(args)])).rows[0].r
  const body='Đỉnh cao!!',a=audit(body)
  assert.equal(Object.keys(a.score).length,4)
  assert.ok(a.issues.length)
  const {id}=await op(3,'posts',{body,topic:'Test'})
  const at=new Date(Date.now()+600000)
  await assert.rejects(op(3,'schedule',{id,at}))
  await op(3,'audit',{id,audit:a})
  await assert.rejects(op(3,'approve',{id}))
  await op(0,'approve',{id})
  await op(3,'schedule',{id,at})
  const times=await query('select due_at from publishing_outbox order by due_at')
  assert.equal(times.length,3)
  for(let i=1;i<3;i++){
   const gap=(times[i].due_at-times[i-1].due_at)/60000
   assert.ok(gap>=15&&gap<=60)
  }
  await db.exec("update publishing_outbox set due_at=now();select tick();update publishing_outbox set published_at=now()-interval '73 hours';select tick();select tick()")
  assert.equal(await count('publishing_outbox where mock_id is not null and h72>=h24'),3)
  await op(0,'settings',{enabled:true})
  for(let i=0;i<2;i++)await op(0,'digest',{request_id:uid(1),payload:'Demo'})
  assert.equal(await count('telegram_outbox'),1)
  const claim=()=>query("select delivery('claim','{}') job")
  assert.ok((await claim())[0].job)
  assert.equal((await claim())[0].job,null)
 })
})
