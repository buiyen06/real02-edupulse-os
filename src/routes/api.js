import {repository,Failure} from '../repositories/supabase.js'
import {input,internal} from '../utils/input.js'
import {analyze,digest} from '../services/analyst.js'
import {audit} from '../services/content.js'
import {deliver} from '../services/telegram.js'
const json=(data,headers)=>Response.json(data,{headers})
const cookie=(token,age)=>({'Set-Cookie':'__Host-edu='+token+'; Max-Age='+age+'; Path=/; HttpOnly; Secure; SameSite=Lax'})
export async function api(req,env){
 const url=new URL(req.url),path=url.pathname.slice(5)
 const post=req.method==='POST'
 if(!post&&req.method!=='GET')throw new Failure(405)
 if(!env.SUPABASE_URL||!env.ANON_KEY||!env.SERVICE_KEY)throw new Failure(503)
 const admin=repository(env,env.SERVICE_KEY)
 if(post&&['ingest/conversations','ingest/ad-spend'].includes(path)){
  await internal(req,env.INGEST_KEY)
  const kind=path.split('/')[1],batch=await input(req,kind==='ad-spend')
  if(!Array.isArray(batch)||!batch.length||batch.length>500)throw new Failure(400)
  return json(await admin.rpc('ingest',{kind,batch}))
 }
 if(post&&(req.headers.get('Origin')!==url.origin||req.headers.get('X-Edu-CSRF')!=='1'))throw new Failure(403)
 const args=post?await input(req):{}
 if(!args||typeof args!=='object'||Array.isArray(args))throw new Failure(400)
 if(post&&path==='login'){
  const {email,password}=args
  if(typeof email!=='string'||typeof password!=='string')throw new Failure(400)
  const session=await repository(env).auth('token?grant_type=password',{email,password})
  return json({ok:true},cookie(session.access_token,session.expires_in))
 }
 const token=req.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-edu=([^;]+)/)?.[1]
 if(!token||token===env.SERVICE_KEY)throw new Failure(401)
 const db=repository(env,token)
 if(post&&path==='logout'){
  await db.auth('logout?scope=local',{}).catch(()=>{})
  return json({ok:true},cookie('',0))
 }
 const [profile]=await db.read('profiles?select=id,role,sale,branch')
 if(!profile)throw new Failure(403)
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
 if(path==='lead'){
  allow('sales')
  await db.rpc('care',{lid:args.id,stage:args.status,memo:args.note,number_text:args.phone||null})
  return json({ok:true})
 }
 if(['analyze','digest','settings','approve'].includes(path))allow('ceo')
 else if(['audit','schedule','posts'].includes(path))allow('ceo','marketing')
 else throw new Failure(403)
 if(path==='analyze')return json(await analyze(await db.rpc('fact_snapshot'),env))
 if(path==='audit'){
  if(!Number.isSafeInteger(args.id))throw new Failure(400)
  const [item]=await db.read('posts?select=body&id=eq.'+args.id)
  if(!item)throw new Failure(400)
  args.audit=audit(item.body)
 }
 if(path==='digest')args.payload=await digest(await db.rpc('fact_snapshot'),env)
 const result=await admin.rpc('operate',{actor_id,op:path,args})
 if(path==='digest'&&result.state==='pending')result.state=await deliver(env,admin.rpc,result.id)
 return json(result)
}
