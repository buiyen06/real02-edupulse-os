import {readFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
const {build}=await import('esbuild').catch(()=>import('../.local/node_modules/esbuild/lib/main.js'))
// Resolve the local ES modules without scanning ancestor folders outside the workspace.
await build({
 entryPoints:['src/worker.js','public/app.js'],bundle:true,format:'esm',outdir:'.local/build',
 plugins:[{name:'project-files',setup(context){
  context.onResolve({filter:/.*/},args=>({
   path:resolve(dirname(args.importer),args.path),namespace:'source'
  }))
  context.onLoad({filter:/.*/,namespace:'source'},args=>({contents:readFileSync(args.path,'utf8'),loader:'js'}))
 }}]
})
