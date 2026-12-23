import {pathToFileURL} from 'node:url'
const day=86400000
export function generate(now=Date.now()){
 const start=Math.floor((now+7*3600000)/day)*day-7*3600000-89*day
 const iso=t=>new Date(t).toISOString()
 const conversations=[],spend=[],orders=[]
 for(let i=0;i<6300;i++){
  const j=i%9, cycle=Math.floor(i/9)
  const branch=['HN','HCM','DN'][j<6?Math.floor(j/2):cycle%3]
  const sale=branch+((Math.floor(cycle/3)+j)%3+1)
  const time=start+(i%90)*day+Math.min(now-(start+89*day),((i*337)%600+480)*60000)
  const phone='090'+String(7000000+i)
  const has=(cycle*37+j*17)%100<(j===2?11:60)
  const dirty=has&&i%7===0
  const row={event_id:'v1-'+i,branch,sender:'sandbox-'+i,at:iso(time),
   assignee_id:i%101===0?null:sale,minutes:sale==='HN1'?50+i%17:4+i%23,
   campaign_id:j<6?String(j+1):null,topic:j<6?null:j===8?'Trực diện':'Lộ trình thực tế',
   phone:has&&!dirty?phone:null,text:dirty?'Bé 8 tuổi ở Quận 3, gọi '+[phone.slice(0,3)+' '+phone.slice(3,6)+'.'+phone.slice(6),
   '+84.'+phone.slice(1,3)+'.'+phone.slice(3,6)+'.'+phone.slice(6),phone.slice(0,3)+'-'+phone.slice(3,6)+'-'+phone.slice(6)][i%3]:'Cho mình hỏi lớp giao tiếp'}
  conversations.push(row)
  if(has&&i%11===0) conversations.push({...row,event_id:'dup-'+i,sender:'second-'+i,branch:branch==='HN'?'DN':'HN',campaign_id:null,assignee_id:null})
  if(has&&row.assignee_id&&time<=now-3*day&&(cycle*13+j*29)%100<(sale==='HN1'?5:53)){
   const at=time+day
   const parts=orders.length%3===0
   orders.push({event:row.event_id,id:'E'+i,at:iso(at),parts,refund:orders.length%27===0?iso(Math.min(now,at+32*day)):null})
  }
 }
 for(let i=0;i<45;i++) conversations.push({event_id:'bad-'+i,branch:'?',at:'invalid'})
 for(let i=1;i<=6;i++)for(let j=0;j<90;j++) spend.push({campaign_id:String(i),day:iso(start+j*day+7*3600000).slice(0,10),amount:(i===3?950000:220000)+j*100})
 return {conversations,spend,orders}
}
export async function seed(call,data=generate()){
 for(const [key,kind] of [['conversations','conversations'],['spend','ad-spend'],['orders','orders']]){
  for(let i=0;i<data[key].length;i+=250){
   const batch=data[key].slice(i,i+250)
   await call(kind==='orders'?'sandbox_orders':'ingest',kind==='orders'?{batch}:{kind,batch})
  }
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {SUPABASE_URL:url,SERVICE_KEY:key,EDUPULSE_SANDBOX_REF:ref}=process.env
 if(!ref||url!=='https://'+ref+'.supabase.co'||!key)throw Error('Sandbox configuration required')
 await seed(async(name,args)=>{
  const r=await fetch(url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(args)})
  if(!r.ok)throw Error(name+' '+r.status)
  console.log(name,await r.text())
 })
}
