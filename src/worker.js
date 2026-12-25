import {api} from './routes/api.js'
import {repository,Failure} from './repositories/supabase.js'
import {cron} from './services/telegram.js'
export default {
 async fetch(req,env){
  let response
  try{
   response=new URL(req.url).pathname.startsWith('/api/')?await api(req,env):await env.ASSETS.fetch(req)
  }catch(error){
   response=Response.json({error:'Không thể xử lý yêu cầu'},{status:error instanceof Failure?error.status:503})
  }
  const safe=new Response(response.body,response)
  safe.headers.set('Cache-Control','private, no-store')
  safe.headers.set('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'")
  safe.headers.set('X-Content-Type-Options','nosniff')
  safe.headers.set('Referrer-Policy','no-referrer')
  return safe
 },
 async scheduled(event,env){
  if(env.SERVICE_KEY&&env.SUPABASE_URL)await cron(env,repository(env,env.SERVICE_KEY).rpc,event.scheduledTime)
 }
}
