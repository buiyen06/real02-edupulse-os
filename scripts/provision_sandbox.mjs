// Run after migrations with SUPABASE_URL, EDUPULSE_SANDBOX_REF and SERVICE_KEY.
// Each role needs <ROLE>_EMAIL and <ROLE>_PASSWORD, e.g. BRANCH_MANAGER_EMAIL.
const {SUPABASE_URL:url,EDUPULSE_SANDBOX_REF:ref,SERVICE_KEY:key}=process.env
if(!ref||!key||url!=='https://'+ref+'.supabase.co')throw Error('Sandbox configuration required')
const accounts=[
 ['ceo',null,null],['branch_manager','HCM',null],['sales','HN','HN1'],['marketing',null,null]
].map(([role,branch,sale])=>{
 const prefix=role.toUpperCase()
 const email=process.env[prefix+'_EMAIL']?.trim().toLowerCase()
 const password=process.env[prefix+'_PASSWORD']
 if(!email?.includes('@')||!password||password.length<16)throw Error('Missing email or short password for '+role)
 return {email,password,role,branch,sale}
})
if(new Set(accounts.map(a=>a.email)).size!==4)throw Error('Use separate accounts')
async function request(path,data){
 const res=await fetch(url+path,{method:data?'POST':'GET',redirect:'error',
  headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
  body:JSON.stringify(data)})
 if(!res.ok)throw Error(path.split('?')[0]+' '+res.status)
 return res.status===201&&path.startsWith('/rest/')?null:res.json()
}
for(const {email,password,role,branch,sale} of accounts){
 let id
 for(let page=1;!id;page++){
  const {users}=await request('/auth/v1/admin/users?page='+page+'&per_page=50')
  const existing=users.find(u=>u.email?.toLowerCase()===email)
  if(existing){
   if(existing.app_metadata?.edupulse_sandbox_role!==role)throw Error('Unmanaged account for '+role)
   id=existing.id
   break
  }
  if(users.length<50){
   const user=await request('/auth/v1/admin/users',{email,password,email_confirm:true,app_metadata:{edupulse_sandbox_role:role}})
   id=user.id
  }
 }
 if(!id)throw Error('Missing user id')
 const [profile]=await request('/rest/v1/profiles?select=role,branch,sale&id=eq.'+encodeURIComponent(id))
 if(!profile)await request('/rest/v1/profiles',{id,role,branch,sale})
 else if(profile.role!==role||profile.branch!==branch||profile.sale!==sale)throw Error('Profile conflict for '+role)
 console.log(role,'profile ready')
}
