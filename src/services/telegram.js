import {digest} from './analyst.js'
export async function deliver(env,rpc,id){
 if(!env.TELEGRAM_TOKEN||!env.TEST_CHAT_ID)return 'unconfigured'
 const job=await rpc('delivery',{op:'claim',args:{id}})
 if(!job)return 'unclaimed'
 const args={id:job.id,attempts:job.attempts}
 let op='uncertain'
 try{
  const r=await fetch('https://api.telegram.org/bot'+env.TELEGRAM_TOKEN+'/sendMessage',{
   method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),
   body:JSON.stringify({chat_id:env.TEST_CHAT_ID,text:job.payload})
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
export async function cron(env,rpc){
 const daily=await rpc('tick',{})
 if(daily)await rpc('delivery',{op:'enqueue',args:{id:daily.id,payload:await digest(daily.facts,env)}})
 await deliver(env,rpc)
}
