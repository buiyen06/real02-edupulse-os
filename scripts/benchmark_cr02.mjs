import {readdirSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {seed} from './seed_realistic_data.mjs'
import {uid,roles,login} from '../tests/database.mjs'
const {PGlite}=await import('@electric-sql/pglite').catch(()=>import('../.local/pglite/package/dist/index.js'))

const QUERIES={
 funnel_90d_branch:`select l.branch,count(*) leads,count(l.phone) phones,count(*) filter(where l.trial) trials,count(e.id) enrolled
  from leads l left join enrollments e on e.lead_id=l.id
  where l.at>=(((now() at time zone 'Asia/Ho_Chi_Minh')::date - 89)::timestamp at time zone 'Asia/Ho_Chi_Minh')
  group by l.branch order by l.branch`,
 sale_ranking_9:`select s.id,count(l.id) leads,count(l.phone) phones,count(e.id) enrolled,round(avg(l.minutes),2) avg_min
  from sales s left join leads l on l.assignee_id=s.id and l.at>=(((now() at time zone 'Asia/Ho_Chi_Minh')::date - 89)::timestamp at time zone 'Asia/Ho_Chi_Minh')
  left join enrollments e on e.lead_id=l.id group by s.id order by s.id`,
 cash_monthly:`select l.branch,to_char((x.at at time zone 'Asia/Ho_Chi_Minh')::date,'YYYY-MM') as month_key,
  sum(greatest(x.amount,0)) gross,-sum(least(x.amount,0)) refund,sum(x.amount) net
  from payments x join enrollments e on e.id=x.enrollment_id join leads l on l.id=e.lead_id
  where x.at>=(((now() at time zone 'Asia/Ho_Chi_Minh')::date - 89)::timestamp at time zone 'Asia/Ho_Chi_Minh')
  group by 1,2 order by 2,1`
}
const pct=(arr,p)=>{const s=[...arr].sort((a,b)=>a-b);return Number(s[Math.min(s.length-1,Math.ceil(p*s.length)-1)].toFixed(2))}
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,12)

async function measure(db,label){
 const out={}
 await db.exec('reset role')
 for(const [name,sql] of Object.entries(QUERIES)){
  const plan=(await db.query('explain (analyze, buffers) '+sql)).rows.map(r=>r['QUERY PLAN'])
  const times=[]
  let res
  for(let i=0;i<20;i++){
   const t0=performance.now()
   res=(await db.query(sql)).rows
   times.push(performance.now()-t0)
  }
  out[name]={p50:pct(times,0.5),p95:pct(times,0.95),hash:hash(res),execLine:plan.find(l=>l.includes('Execution Time')),plan}
 }
 await login(db,0)
 const rpcTimes=[]
 let snap
 for(let i=0;i<20;i++){
  const t0=performance.now()
  snap=(await db.query('select fact_snapshot() f')).rows[0].f
  rpcTimes.push(performance.now()-t0)
 }
 out.fact_snapshot={p50:pct(rpcTimes,0.5),p95:pct(rpcTimes,0.95),hash:hash(snap)}
 console.log('=== '+label+' ===')
 for(const [k,v] of Object.entries(out))console.log(k,{p50:v.p50,p95:v.p95,hash:v.hash,execLine:v.execLine})
 return out
}

const db=new PGlite()
try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
  create schema auth;grant usage on schema auth to authenticated;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;`)
 const files=readdirSync('supabase/migrations').sort()
 for(const f of files.filter(x=>x<'0011'))await db.exec(readFileSync('supabase/migrations/'+f,'utf8'))
 for(const [i,role] of roles.entries()){
  await db.query('insert into auth.users values ($1)',[uid(i)])
  await db.query('insert into profiles values ($1,$2,$3,$4)',[uid(i),role,[null,'HCM','HN',null][i],i===2?'HN1':null])
 }
 await seed((name,args)=>db.query(name==='ingest'?'select ingest($1,$2::jsonb)':'select sandbox_orders($1::jsonb)',
  [...(args.kind?[args.kind]:[]),JSON.stringify(args.batch)]))
 const before=await measure(db,'BEFORE CR-02 (0001-0010)')
 await db.exec('reset role')
 await db.exec(readFileSync('supabase/migrations/0011_cr02_perf.sql','utf8'))
 const after=await measure(db,'AFTER CR-02 (0011_cr02_perf)')
 for(const k of Object.keys(before))assert.equal(after[k].hash,before[k].hash,'Result mismatch on '+k)
 console.log('ALL HASHES IDENTICAL - DATA 100% PRESERVED')
}finally{await db.close()}
