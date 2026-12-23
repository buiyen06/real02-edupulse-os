import test from 'node:test'
import assert from 'node:assert/strict'
import {analyze} from '../src/services/analyst.js'
const {WORKER_URL:origin,SUPABASE_URL:db,EDUPULSE_SANDBOX_REF:ref,ANON_KEY:apikey}=process.env
const roles=['ceo','branch_manager','sales','marketing']
const call=(url,headers={},data)=>fetch(url,{method:data?'POST':'GET',redirect:'error',
 signal:AbortSignal.timeout(20000),headers:{...headers,'content-type':'application/json'},body:JSON.stringify(data)})
async function denied(r){
 if(r.status===403)return
 assert.equal(r.status,200)
 assert.deepEqual(await r.json(),[])
}
test('Live sandbox Worker and Supabase REST boundaries',async t=>{
 assert.ok(ref&&db==='https://'+ref+'.supabase.co'&&/^https:\/\/real02-edupulse-os\.[a-z0-9-]+\.workers\.dev$/.test(origin)&&apikey,
 'BLOCKED: provide dedicated sandbox environment')
 for(const role of roles)await t.test(role,async()=>{
  const prefix=role.toUpperCase()
  const credentials={email:process.env[prefix+'_EMAIL'],password:process.env[prefix+'_PASSWORD']}
  assert.ok(credentials.email&&credentials.password)
  const csrf={Origin:origin,'X-Edu-CSRF':'1'}
  const session=await call(origin+'/api/login',csrf,credentials)
  assert.equal(session.status,200)
  const raw=session.headers.get('set-cookie')
  for(const flag of ['HttpOnly','Secure','SameSite=Lax'])assert.ok(raw.includes(flag))
  assert.deepEqual(await session.json(),{ok:true})
  const Cookie=raw.split(';')[0]
  const token=Cookie.slice(Cookie.indexOf('=')+1)
  const rest=(path,data)=>call(db+'/rest/v1/'+path,{apikey,Authorization:'Bearer '+token},data)
  const api=(path,data)=>call(origin+'/api/'+path,{...csrf,Cookie},data)
  try{
   assert.equal((await call(origin+'/api/logout',{Cookie},{})).status,403)
   const dashboard=await api('dashboard'),direct=await rest('rpc/fact_snapshot',{})
   assert.equal(dashboard.status,200)
   assert.equal(direct.status,200)
   const f=await dashboard.json()
   assert.equal(f.role,role)
   assert.deepEqual(f,await direct.json())
   if(role==='ceo'){
    assert.deepEqual(f.metrics.filter(m=>m.kind==='branch').map(m=>m.key).sort(),['DN','HCM','HN'])
    const report=await (await api('analyze',{})).json(),expected=await analyze(f)
    assert.deepEqual(report.summary,expected.summary)
    assert.deepEqual(report.alerts.map(a=>a.text),expected.alerts.map(a=>a.text))
    assert.ok(report.alerts.length>=2)
   }
   if(role==='branch_manager'){
    for(const b of ['HN','DN']){
     await denied(await api('leads?branch='+b))
     await denied(await rest('leads?select=id&branch=eq.'+b))
    }
    assert.ok(f.cash.every(m=>m.branch==='HCM'))
   }
   if(role==='sales'){
    await denied(await api('leads?sale=HN2'))
    await denied(await api('spend'))
    await denied(await rest('leads?select=id&assignee_id=neq.HN1'))
    await denied(await rest('spend?select=amount'))
    assert.ok(f.metrics.every(m=>m.spend===null))
   }
   if(role==='marketing'){
    await denied(await api('leads'))
    await denied(await rest('leads?select=phone'))
   }
   if(['sales','marketing'].includes(role)){
    await denied(await api('payments'))
    await denied(await rest('payments?select=id'))
   }
  }finally{await api('logout',{})}
 })
})
test.todo('CR-01 awaits V1 sandbox acceptance and incremental migration')
test.todo('CR-02 awaits measured baseline and equivalent after-run')
