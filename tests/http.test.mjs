import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../src/worker.js'
const origin='https://qa.test'
const env={SUPABASE_URL:'https://db.test',SERVICE_KEY:'service',ANON_KEY:'anon',INGEST_KEY:'test'.repeat(8)}
test('Unconfigured Worker keeps private endpoints unavailable',async t=>{
 t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected outbound request')})
 const call=path=>worker.fetch(new Request(origin+'/api/'+path),{})
 assert.deepEqual(await (await call('session')).json(),{ready:false})
 for(const path of ['dashboard','leads','payments','outbox']){
  const response=await call(path)
  assert.equal(response.status,503)
  assert.match(response.headers.get('Cache-Control'),/no-store/)
 }
 assert.equal(globalThis.fetch.mock.callCount(),0)
})
const post=(path,data,headers={})=>worker.fetch(new Request(origin+'/api/'+path,{method:'POST',
 headers:{Origin:origin,'X-Edu-CSRF':'1',...headers},body:data instanceof Uint8Array||typeof data==='string'?data:JSON.stringify(data)}),env)
test('Worker internal authentication, byte limits, UTF-8 and partial response',async t=>{
 const headers={Authorization:'Bearer '+env.INGEST_KEY,'Content-Type':'text/csv'}
 const path='ingest/ad-spend'
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  assert.equal(init.headers.apikey,env.SERVICE_KEY)
  assert.equal(JSON.parse(init.body).batch[0].campaign_id,'3')
  return Response.json({accepted:1,errors:1})
 })
 assert.equal((await post(path,[])).status,403)
 assert.equal((await post(path,new Uint8Array([255]),headers)).status,400)
 assert.equal((await post(path,'ắ'.repeat(350000),headers)).status,413)
 assert.equal((await post('ingest/conversations',Array(501).fill({}),{Authorization:headers.Authorization})).status,400)
 const r=await post(path,'\uFEFFcampaign_id,day,amount\r\n3,2026-01-01,5\r\ninvalid',headers)
 assert.equal(r.status,207)
 assert.deepEqual(await r.json(),{accepted:1,errors:1})
})
test('Refresh cookies, CSRF, logout and per-role payment guards',async t=>{
 const Cookie='__Host-edu=user; __Host-refresh=r'
 let role='sales'
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  assert.equal(init.headers.apikey,'anon')
  if(url.includes('refresh_token'))return Response.json({access_token:'renewed',refresh_token:'rotated',expires_in:1800})
  if(url.includes('logout'))return new Response(null,{status:204})
  if(url.includes('profiles'))return Response.json([{role}])
  if(url.endsWith('record_payment')){
   assert.equal(init.headers.Authorization,'Bearer user')
   return Response.json({replayed:false})
  }
  return new Response(null,{status:403})
 })
 assert.equal((await post('refresh',{}, {Cookie,Origin:'https://other.test'})).status,403)
 const r=await post('refresh',{},{Cookie})
 assert.equal(r.status,200)
 const cookies=r.headers.getSetCookie()
 assert.equal(cookies.length,2)
 assert.ok(cookies.every(c=>c.includes('HttpOnly; Secure; SameSite=Lax')))
 assert.ok(cookies[1].includes('rotated'))
 const pay=()=>post('payment',{tx:'p',order_id:'x',vnd:1},{Cookie})
 for(role of ['sales','marketing'])assert.equal((await pay()).status,403)
 for(role of ['ceo','branch_manager'])assert.equal((await pay()).status,200)
 const enroll=(body={order_id:'o1',lead_id:1,closer_id:'HCM1'})=>post('enroll',body,{Cookie})
 role='marketing';assert.equal((await enroll()).status,403)
 role='sales';assert.equal((await enroll()).status,403)
 role='branch_manager';assert.equal((await enroll({order_id:'o',lead_id:1,closer_id:'HCM1',closed_at:new Date().toISOString()})).status,403)
 role='ceo';assert.equal((await enroll({order_id:'o',lead_id:1,closer_id:'HCM1',closed_at:'infinity'})).status,400)
 role='ceo';assert.equal((await enroll({order_id:'o1',lead_id:'bad',closer_id:'HCM1'})).status,400)
 const logout=await post('logout',{},{Cookie})
 assert.ok(logout.headers.getSetCookie().every(c=>c.includes('Max-Age=0')))
})
