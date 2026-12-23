import {readdirSync,readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join,resolve,dirname} from 'node:path'
import assert from 'node:assert/strict'
const graph=new Map()
for(const dir of ['src','scripts','tests','public','supabase']){
 for(const name of readdirSync(dir,{recursive:true}).filter(n=>/\.(?:[cm]?[jt]sx?|sql|css|html|svg)$/.test(n))){
  const file=dir+'/'+name
  const text=readFileSync(file,'utf8'),lines=text.trimEnd().split('\n').length
  console.log('| '+join(dir,name).replaceAll('\\','/')+' | '+lines+' |')
  assert.ok(lines<=450,file)
  if(/\.m?js$/.test(file))execFileSync(process.execPath,['--check',file])
  if(dir==='public'||dir==='src'){
   assert.doesNotMatch(text,/localStorage|sessionStorage|AIza[\w-]{30}|eyJ[\w-]{30}\./)
   graph.set(resolve(file),[...text.matchAll(/from ['"](\.[^'"]+)['"]/g)].map(m=>resolve(dirname(file),m[1])))
  }
 }
}
function visit(path,stack=[]){
 assert.ok(!stack.includes(path),'Circular dependency '+path)
 for(const next of graph.get(path)||[])visit(next,[...stack,path])
}
for(const path of graph.keys())visit(path)
assert.match(readFileSync('src/routes/api.js','utf8'),/HttpOnly; Secure; SameSite=Lax/)
