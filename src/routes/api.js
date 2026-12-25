import {repository,Failure} from '../repositories/supabase.js'
import {input,internal} from '../utils/input.js'
import {analyze,digest} from '../services/analyst.js'
import {audit} from '../services/content.js'
import {deliver} from '../services/telegram.js'
const json=(data,headers)=>Response.json(data,{headers})
const cookies=(session=null)=>{
 const headers=new Headers()
 for(const [name,value,age] of [['edu',session?.access_token,session?.expires_in],['refresh',session?.refresh_token,604800]]){
  headers.append('Set-Cookie','__Host-'+name+'='+(value||'')+'; Max-Age='+(value?age:0)+'; Path=/; HttpOnly; Secure; SameSite=Lax')
 }
 return headers
}
export async function api(req,env){
 const url=new URL(req.url),path=url.pathname.slice(5)
 const post=req.method==='POST'
 if(!post&&req.method!=='GET')throw new Failure(405)
 if(!env.SUPABASE_URL||!env.ANON_KEY||!env.SERVICE_KEY){
  if(!post&&path==='session')return json({ready:false})
  throw new Failure(503)
 }
 const admin=repository(env,env.SERVICE_KEY)
 if(post&&['ingest/conversations','ingest/ad-spend'].includes(path)){
  await internal(req,env.INGEST_KEY)
  const kind=path.split('/')[1],batch=await input(req,kind==='ad-spend')
  if(!Array.isArray(batch)||!batch.length||batch.length>500)throw new Failure(400)
  const result=await admin.rpc('ingest',{kind,batch})
  return Response.json(result,{status:result.errors?207:200})
 }
 if(post&&(req.headers.get('Origin')!==url.origin||req.headers.get('X-Edu-CSRF')!=='1'))throw new Failure(403)
 const args=post?await input(req):{}
 if(!args||typeof args!=='object'||Array.isArray(args))throw new Failure(400)
 if(post&&path==='login'){
  const {email,password}=args
  if(typeof email!=='string'||typeof password!=='string')throw new Failure(400)
  const session=await repository(env).auth('token?grant_type=password',{email,password})
  return json({ok:true},cookies(session))
 }
 const token=req.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-edu=([^;]+)/)?.[1]
 const refresh_token=req.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-refresh=([^;]+)/)?.[1]
 const renew=()=>repository(env).auth('token?grant_type=refresh_token',{refresh_token})
 if(post&&path==='refresh'){
  if(!refresh_token)throw new Failure(401)
  try{return json({ok:true},cookies(await renew()))}
  catch(e){if([400,401,403].includes(e.status))return Response.json({ok:false},{status:401,headers:cookies()});throw e}
 }
 if(post&&path==='logout'){
  try{
   let active=token
   if(refresh_token)active=(await renew()).access_token
   if(active&&active!==env.SERVICE_KEY)await repository(env,active).auth('logout?scope=local',{})
   return json({ok:true},cookies())
  }catch{return json({ok:false,revocation:'unverified'},cookies())}
 }
 if(!post&&path==='session'&&!token)return json(Boolean(refresh_token))
 if(!token||token===env.SERVICE_KEY)throw new Failure(401)
 const db=repository(env,token)
 const [profile]=await db.read('profiles?select=id,role,sale,branch')
 if(!profile)throw new Failure(403)
 if(!post&&path==='session')return json(true)
 const {id:actor_id,role,branch,sale}=profile
 const allow=(...roles)=>{if(!roles.includes(role))throw new Failure(403)}
 const q=url.searchParams
 if(branch&&q.has('branch')&&q.get('branch')!==branch||sale&&q.has('sale')&&q.get('sale')!==sale)throw new Failure(403)
 const offset=Math.max(0,parseInt(q.get('offset'))||0)
 if(!post){
  if(path==='dashboard')return json(await db.rpc('fact_snapshot'))
  if(path==='leads'){
   allow('ceo','sales','branch_manager')
   return json(await db.read('leads?select=id,branch,phone,assignee_id,status,note,at&order=id.desc&limit=50&offset='+offset))
  }
  if(path==='outbox'){allow('ceo');return json(await db.rpc('workflow',{op:path,args}))}
  if(path==='orders'){
   allow('ceo','branch_manager')
   return json(await db.read('enrollments?select=id,lead_id,at,closing_branch,closing_sale_id,lead_owner_id,phone_captured_at,split_applied&order=at.desc,id&limit=50&offset='+offset))
  }
  if(path==='payments'){
   allow('ceo','branch_manager')
   return json(await db.read('payments?select=*,enrollments(lead_id)&order=at.desc,id&limit=50&offset='+offset))
  }
  if(path==='posts'){
   allow('ceo','marketing')
   return json(await db.read('posts?select=*,publishing_outbox(*)&order=id.desc'))
  }
  throw new Failure(403)
 }
 if(path==='payment'){
  allow('ceo','branch_manager')
  const {tx,order_id,vnd}=args
  if(typeof tx!=='string'||typeof order_id!=='string'||!Number.isSafeInteger(vnd)||!vnd)throw new Failure(400)
  return json(await db.rpc('record_payment',{tx,order_id,vnd}))
 }
 if(path==='enroll'){
  allow('ceo','branch_manager','sales')
  const {order_id,lead_id,closer_id,closed_at}=args
  if(typeof order_id!=='string'||!Number.isSafeInteger(lead_id)||lead_id<1||typeof closer_id!=='string')throw new Failure(400)
  if(role!=='ceo'&&closed_at!=null||role==='sales'&&sale!==closer_id)throw new Failure(403)
  if(closed_at!=null&&(typeof closed_at!=='string'||!Number.isFinite(Date.parse(closed_at))||Date.parse(closed_at)>Date.now()))throw new Failure(400)
  return json(await db.rpc('close_enrollment',{order_id,lid:lead_id,closer_id,closed_at:closed_at||null}))
 }
 if(path==='lead'){
  allow('sales')
  await db.rpc('care',{lid:args.id,stage:args.status,memo:args.note,number_text:args.phone||null})
  return json({ok:true})
 }
 if(['analyze','digest','settings','approve','reconcile'].includes(path))allow('ceo')
 else if(['audit','schedule','posts','revise'].includes(path))allow('ceo','marketing')
 else throw new Failure(403)
 if(path==='analyze')return json(await analyze(await db.rpc('fact_snapshot'),env))
 if(path==='audit'){
  if(!Number.isSafeInteger(args.id))throw new Failure(400)
  const [item]=await db.read('posts?select=body&id=eq.'+args.id)
  if(!item)throw new Failure(400)
  args.original=item.body
  args.audit=audit(item.body)
 }
 if(path==='digest')args.payload=await digest(await db.rpc('fact_snapshot'),env)
 if(!['digest','audit'].includes(path))return json(await db.rpc('workflow',{op:path,args}))
 const result=await admin.rpc('operate',{actor_id,op:path,args})
 if(path==='digest'&&result.state==='pending')result.state=await deliver(env,admin.rpc,result.id)
 return json(result)
}
