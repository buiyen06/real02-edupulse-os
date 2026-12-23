import assert from 'node:assert/strict'
import {uid} from './database.mjs'
export async function regression(db){
 const query=(q,v)=>db.query(q,v)
 const one=async(q,v)=>Object.values((await query(q,v)).rows[0])[0]
 const as=async i=>{
  await query('reset role')
  await query("set app.uid='"+uid(i)+"'")
  await query('set role authenticated')
 }
 const denied=async(fn,re)=>{
  await query('savepoint check_denied')
  await assert.rejects(fn,re)
  await query('rollback to check_denied')
 }
 const fact=()=>one('select fact_snapshot()')
 const ingest=rows=>one("select ingest('conversations',$1)",[JSON.stringify(rows)])
 const lead={event_id:'probe',sender:'probe',branch:'HN',assignee_id:'HN1',ad_id:'unknown',at:new Date().toISOString()}
 await query('begin')
 try{
  for(const [value,expected] of [
   ['8 tuổi, 090 123.4567 hoặc +84-901-234-568','0901234567'],
   ['(+84) 901.234.567','0901234567'],['(090) 123-4567','0901234567'],
   ['0123456789',null],['09012345678',null],['bé 8 tuổi',null],[null,null]
  ])assert.equal(await one('select clean_phone($1)',[value]),expected)
  await as(0)
  const f=await fact()
  const all=f.metrics.find(x=>x.kind==='total')
  for(const k of ['campaign','branch','source'])for(const field of ['spend','ads_net','ads_leads','ads_phones','ads_enrolled']){
   assert.equal(f.metrics.filter(x=>x.kind===k).reduce((s,x)=>s+(x[field]||0),0),all[field],k+field)
  }
  assert.equal(all.roas,Number((all.ads_net/all.spend).toFixed(3)))
  assert.equal(f.quality.received,f.quality.created+f.quality.merged+f.quality.errors)
  assert.equal(f.quality.attempts,f.quality.received+f.quality.replayed)
  assert.equal(f.spend_quality.received,540)
  await query('reset role')
  const mixed=await ingest([lead,{...lead,event_id:'invalid',branch:'ZZ'},lead])
  assert.equal(mixed.errors,1)
  assert.equal(mixed.created,1)
  assert.equal(mixed.replayed,1)
  const id=await one("select id from leads where sender='probe'")
  const early={...lead,event_id:'before',at:new Date(Date.now()-60000).toISOString()}
  await ingest([early])
  assert.equal(await one('select first_event from leads where id=$1',[id]),'chat:before')
  await as(2)
  await one("select care($1,'phone_captured','','+84(98) 777-1111')",[id])
  await one("select care($1,'enrolled','')",[id])
  assert.equal(await one('select trial from leads where id=$1',[id]),false)
  await query('reset role')
  await ingest([{...early,event_id:'earlier',at:new Date(Date.now()-120000).toISOString()}])
  assert.equal(await one('select first_event from leads where id=$1',[id]),'chat:before')
  const pay=(tx,v)=>one('select record_payment($1,$2,$3)',[tx,'care-'+id,v])
  for(const i of [1,2,3]){
   await as(i)
   await denied(()=>pay('wrong',100),/permission|insufficient/i)
   await denied(()=>one("select workflow('outbox','{}')"),/permission|insufficient/i)
  }
  await as(0)
  await pay('part1',300)
  await pay('part2',200)
  assert.equal((await pay('part2',200)).replayed,true)
  await denied(()=>pay('part2',201),/conflicting/)
  await denied(()=>pay('too',-501),/refund/)
  await pay('refund',-100)
  const u=(await fact()).metrics.find(x=>x.key==='UNATTRIBUTED_ADS')
  assert.equal(u.ads_net,400)
  assert.equal(u.roas,null)
  assert.equal(u.direct_enrollments,1)
  await query('reset role')
  await denied(()=>query('delete from enrollments'),/immutable/)
  await denied(()=>query('update payments set amount=1'),/immutable/)
  await query("insert into campaigns values ('qa_zero','HN'),('qa_empty','HN'),('qa_old','HN')")
  await query("insert into spend select id,(now() at time zone 'Asia/Ho_Chi_Minh')::date,case when id='qa_zero' then 0 else 100 end from campaigns where id like 'qa_%'")
  await query("insert into leads(branch,sender,at,source,campaign_id) values ('HN','old',now()-interval '140 days','Ads','qa_old')")
  await query("insert into enrollments select 'old',id,at from leads where sender='old'")
  await query("insert into payments values ('old+','old',500,now()-interval '130 days'),('old-','old',-200,now())")
  await as(0)
  const m=(await fact()).metrics
  const get=k=>m.find(x=>x.key===k)
  assert.equal(get('qa_old').leads,0)
  assert.equal(get('qa_old').roas,-2)
  assert.equal(get('qa_zero').roas,null)
  assert.equal(get('qa_empty').roas,0)
  await query('reset role')
  const op=(name,args)=>one('select operate($1,$2,$3)',[uid(0),name,JSON.stringify(args)])
  const at=new Date(Date.now()+7200000)
  for(let n=0;n<2;n++){
   const {id}=await op('posts',{body:'test',topic:'topic'})
   await op('audit',{id,audit:{}})
   await op('revise',{id,body:'new'})
   await denied(()=>op('approve',{id}),/conflict/)
   await op('audit',{id,audit:{},original:'new'})
   await op('approve',{id})
   if(n)await denied(()=>op('schedule',{id,at}),/schedule conflict/)
   else await op('schedule',{id,at})
  }
  await query("insert into telegram_outbox(id,payload,state) values ('probe','payload','uncertain')")
  await as(0)
  await one("select workflow('reconcile',$1)",[JSON.stringify({job:'probe',message_id:42})])
  assert.equal((await one("select workflow('outbox','{}')")).find(r=>r.id==='probe').state,'sent')
  console.log('Phone, quality, first touch, ledger, funnel, cash, workflow and reconciliation verified')
 }finally{await query('rollback')}
}
