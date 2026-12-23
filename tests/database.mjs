import {readdirSync,readFileSync} from 'node:fs'
import {seed} from '../scripts/seed_realistic_data.mjs'
const {PGlite}=await import('@electric-sql/pglite').catch(()=>import('../.local/pglite/package/dist/index.js'))
export const roles=['ceo','branch_manager','sales','marketing']
export const uid=i=>'00000000-0000-0000-0000-00000000000'+i
export async function database(){
 const db=new PGlite()
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;grant usage on schema auth to authenticated;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;`)
 for(const file of readdirSync('supabase/migrations').sort())await db.exec(readFileSync('supabase/migrations/'+file,'utf8'))
 for(const [i,role] of roles.entries()){
  await db.query('insert into auth.users values ($1)',[uid(i)])
  await db.query('insert into profiles values ($1,$2,$3,$4)',[uid(i),role,[null,'HCM','HN',null][i],i===2?'HN1':null])
 }
 await seed((name,args)=>db.query(name==='ingest'?'select ingest($1,$2::jsonb)':'select sandbox_orders($1::jsonb)',
 [...(args.kind?[args.kind]:[]),JSON.stringify(args.batch)]))
 return db
}
export const login=(db,i)=>db.exec("reset role;set role authenticated;set app.uid='"+uid(i)+"'")
export const rows=async(db,q)=>(await db.query(q)).rows
export const facts=async db=>(await rows(db,'select fact_snapshot() f'))[0].f
