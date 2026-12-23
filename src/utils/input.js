import {Failure} from '../repositories/supabase.js'
export async function input(req,csv=false){
 const bytes=await req.arrayBuffer()
 if(bytes.byteLength>1000000)throw new Failure(413)
 let text
 try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{throw new Failure(400)}
 if(csv&&req.headers.get('content-type')?.startsWith('text/csv')){
  const [head,...lines]=text.trim().split(/\r?\n/)
  if(head!=='campaign_id,day,amount')throw new Failure(400)
  return lines.map(line=>{
   const [campaign_id,day,amount,...extra]=line.split(',').map(s=>s.trim().replace(/^"([^"]*)"$/,'$1'))
   return extra.length?{}:{campaign_id,day,amount}
  })
 }
 try{return JSON.parse(text)}catch{throw new Failure(400)}
}
export async function internal(req,key){
 if(!key||key.length<24)throw new Failure(403)
 const hash=x=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(x))
 const a=new Uint8Array(await hash(req.headers.get('authorization')||''))
 const b=new Uint8Array(await hash('Bearer '+key))
 if(a.reduce((v,x,i)=>v|(x^b[i]),0))throw new Failure(403)
}
