// Render the SQL inside the two RPC versions, with CEO constants. No customer data.
import {readFileSync} from 'node:fs'
const [, ,version,section]=process.argv
const sources={before:'0014_credit_reporting',after:'0015_report_projection'}
if(!Object.hasOwn(sources,version)||!['branch','sale','cash'].includes(section))throw Error('version / section')
const source=readFileSync('supabase/migrations/'+sources[version]+'.sql','utf8')
const day="(now() at time zone 'Asia/Ho_Chi_Minh')::date"
const sql=source.slice(source.indexOf('with cohort_leads'),source.indexOf(" 'enabled',")).trimEnd().replace(/,$/,')')
 .replaceAll('p.role',"'ceo'::text").replaceAll('p.branch','null::text').replaceAll('p.sale','null::text')
 .replace(/\bd\b/g,day)
 .replaceAll('start_ts',"(("+day+"-89)::timestamp at time zone 'Asia/Ho_Chi_Minh')")
 .replaceAll('end_ts',"(("+day+"+1)::timestamp at time zone 'Asia/Ho_Chi_Minh')")
 .replaceAll('section',"'"+section+"'")
const select=section==='cash'?"select f->'cash' from snapshot":
 "select jsonb_agg(item order by item->>'key') from snapshot,jsonb_array_elements(f->'metrics') item where item->>'kind'='"+section+"'"
console.log('explain (analyze,buffers) with snapshot(f) as materialized ('+sql+') '+select)
