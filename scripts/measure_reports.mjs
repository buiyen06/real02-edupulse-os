// Read-only measurement. Do not print credentials, raw responses or session headers.
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const {WORKER_URL:origin,SUPABASE_URL:db,EDUPULSE_SANDBOX_REF:ref,ANON_KEY:apikey,
 CEO_EMAIL:email,CEO_PASSWORD:password}=process.env
assert.ok(origin==='https://edupulse-os.auraclinic-buiyen06.workers.dev'&&ref==='szvhkojwjrdcqoflpwkx'&&
 db==='https://'+ref+'.supabase.co'&&apikey&&email&&password,'Missing EduPulse sandbox configuration')
const call=async(url,headers,body)=>{
 const r=await fetch(url,{redirect:'error',method:body?'POST':'GET',signal:AbortSignal.timeout(25000),
  headers:{...headers,'Content-Type':'application/json'},body:body&&JSON.stringify(body)})
 if(!r.ok)throw Error('HTTP '+r.status)
 return r
}
const csrf={Origin:origin,'X-Edu-CSRF':'1'}
const session=await call(origin+'/api/login',csrf,{email,password})
const Cookie=session.headers.getSetCookie().find(s=>s.startsWith('__Host-edu=')).split(';')[0]
const auth={apikey,Authorization:'Bearer '+Cookie.slice(Cookie.indexOf('=')+1)}
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
try{
 const facts=await (await call(origin+'/api/dashboard',{Cookie})).json()
 const keys=['branch','sale','cash']
 const times={branch:[],sale:[],cash:[]}
 const expected=Object.fromEntries(keys.map(k=>[k,hash(k==='cash'?facts.cash:facts.metrics.filter(m=>m.kind===k))]))
 // One warm-up per report. Alternate report order between rounds.
 for(let i=-1;i<20;i++)for(const section of i%2?[...keys].reverse():keys){
  const start=performance.now()
  const rows=await (await call(db+'/rest/v1/rpc/executive_report',auth,{section})).json()
  const elapsed=performance.now()-start
  assert.equal(hash(rows),expected[section],section+' differs from dashboard')
  if(i>=0)times[section].push(Math.round(elapsed*10)/10)
 }
 for(const key of keys){
  const series=times[key],sorted=[...series].sort((a,b)=>a-b)
  console.log(JSON.stringify({key,day:facts.date,p50:sorted[9],p95:sorted[18],hash:expected[key],series}))
 }
}finally{await call(origin+'/api/logout',{...csrf,Cookie},{})}
