export class Failure extends Error{
 constructor(status){super('Request failed');this.status=status}
}
export function repository(env,token){
 const key=token===env.SERVICE_KEY?env.SERVICE_KEY:env.ANON_KEY
 async function request(path,data){
  const headers={apikey:key,'Content-Type':'application/json'}
  if(token)headers.Authorization='Bearer '+token
  const r=await fetch(env.SUPABASE_URL+path,{method:data===undefined?'GET':'POST',headers,
   body:JSON.stringify(data),signal:AbortSignal.timeout(15000)})
  if(!r.ok){
   const error=await r.json().catch(()=>({}))
   if(error.code==='42501'||error.code==='P0002')throw new Failure(403)
   if(error.code==='P0001')throw new Failure(409)
   throw new Failure([400,401,403,409,429].includes(r.status)?r.status:502)
  }
  const text=await r.text()
  return text?JSON.parse(text):null
 }
 return {auth:(path,data)=>request('/auth/v1/'+path,data),read:path=>request('/rest/v1/'+path),
 rpc:(name,args={})=>request('/rest/v1/rpc/'+name,args)}
}
