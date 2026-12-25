import {readdirSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {seed} from './seed_realistic_data.mjs'
import {uid,roles,login} from '../tests/database.mjs'
const {PGlite}=await import('@electric-sql/pglite').catch(()=>import('../.local/pglite/package/dist/index.js'))

const QUERIES=Object.fromEntries(['branch','sale','cash'].map(k=>[k,"select executive_report('"+k+"') as report"]))
const pct=(arr,p)=>{const s=[...arr].sort((a,b)=>a-b);return Number(s[Math.min(s.length-1,Math.ceil(p*s.length)-1)].toFixed(2))}
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,12)

async function measure(db,label){
 const out={}
 await db.exec('reset role')
 await login(db,0)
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
 for(const f of files.filter(x=>x<'0010'))await db.exec(readFileSync('supabase/migrations/'+f,'utf8'))
 for(const [i,role] of roles.entries()){
  await db.query('insert into auth.users values ($1)',[uid(i)])
  await db.query('insert into profiles values ($1,$2,$3,$4)',[uid(i),role,[null,'HCM','HN',null][i],i===2?'HN1':null])
 }
 await seed((name,args)=>db.query(name==='ingest'?'select ingest($1,$2::jsonb)':'select sandbox_orders($1::jsonb)',
  [...(args.kind?[args.kind]:[]),JSON.stringify(args.batch)]))
 for(const f of files.filter(x=>x>='0010'&&x<'0015'))await db.exec(readFileSync('supabase/migrations/'+f,'utf8'))
 await db.exec('analyze')
 const before=await measure(db,'Before projection (0014)')
 await db.exec('reset role')
 await db.exec(readFileSync('supabase/migrations/0015_report_projection.sql','utf8'))
 const after=await measure(db,'After projection (0015)')
 for(const k of Object.keys(before))assert.equal(after[k].hash,before[k].hash,'Result mismatch on '+k)
 console.log('ALL HASHES IDENTICAL - DATA 100% PRESERVED')
}finally{await db.close()}
