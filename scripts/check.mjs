import {readdirSync,readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
for(const dir of ['src','scripts','tests','public']){
 for(const name of readdirSync(dir,{recursive:true}).filter(n=>/\.m?js$/.test(n))){
  const file=dir+'/'+name
  execFileSync(process.execPath,['--check',file])
  if(readFileSync(file,'utf8').trimEnd().split('\n').length>450)throw Error(file)
 }
}
