import {digest} from './analyst.js'
export async function deliver(env,rpc,id){
 const rawToken=env.TELEGRAM_TOKEN?.trim()||''
 const token=rawToken.match(/\b\d{8,12}:[A-Za-z0-9_-]{30,50}\b/)?.[0]||rawToken.replace(/^[\s"'`\uFEFF]+|[\s"'`\uFEFF]+$/g,'').replace(/^bot/i,'')
 const chatId=env.TEST_CHAT_ID?.replace(/^[\s"'`\uFEFF]+|[\s"'`\uFEFF]+$/g,'')
 if(!token||!chatId)return 'unconfigured'
 const job=await rpc('delivery',{op:'claim',args:{id}})
 if(!job)return 'unclaimed'
 const args={id:job.id,attempts:job.attempts}
 let op='uncertain'
 try{
  const r=await fetch('https://api.telegram.org/bot'+token+'/sendMessage',{
   method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),
   body:JSON.stringify({chat_id:chatId,text:job.payload})
  })
  const body=await r.json()
  if(r.ok&&body.ok&&body.result?.message_id){
   args.message_id=body.result.message_id
   op='sent'
  }else if(r.status===429){
   args.delay=body.parameters?.retry_after||60
   op='pending'
  }else if(r.status>=400&&r.status<500)op='failed'
 }catch{}
 return rpc('delivery',{op,args})
}
export async function cron(env,rpc,scheduledTime){
 const daily=await rpc('tick',{})
 if(daily)await rpc('delivery',{op:'enqueue',args:{id:daily.id,scheduled_at:scheduledTime?new Date(scheduledTime).toISOString():null,payload:await digest(daily.facts,env)}})
 await deliver(env,rpc)
}
