import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {database,roles,login,facts} from './database.mjs'
import {analyze} from '../src/services/analyst.js'
const {chromium}=await import('playwright-core').catch(()=>import('../.local/playwright/package/index.mjs'))
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})
try{
 const db=await database()
 const snapshots=[]
 for(const i of roles.keys()){
  await login(db,i)
  snapshots.push(await facts(db))
 }
 await db.close()
 const errors=[]
 for(const [width,height] of [[390,844],[768,1024],[1440,900]]){
  const page=await browser.newPage({viewport:{width,height}})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  let current
  await page.route('https://edu.test/**',async route=>{
   const path=new URL(route.request().url()).pathname
   if(path==='/api/logout')return route.fulfill({json:{ok:true}})
   if(path==='/api/dashboard')return route.fulfill({json:current})
   if(path==='/api/analyze')return route.fulfill({json:await analyze(current)})
   if(path==='/api/leads')return route.fulfill({json:[{id:1,status:'phone_captured',phone:'0990000001',branch:'HN',note:'',assignee_id:'HN1'}]})
   if(path==='/api/enroll'){
    const data=route.request().postDataJSON()
    assert.equal(data.lead_id,1)
    assert.equal(data.closer_id,'HCM1')
    return route.fulfill({json:{id:data.order_id,lead_owner_id:'HN1',closing_sale_id:'HCM1',split_applied:true}})
   }
   if(path.startsWith('/api/'))return route.fulfill({json:[]})
   const file=path==='/'?'/index.html':path
   const type={html:'text/html',css:'text/css',js:'text/javascript',svg:'image/svg+xml'}[file.split('.').pop()]
   return route.fulfill({body:readFileSync('public'+file),contentType:type+'; charset=utf-8'})
  })
  async function check(){
   await page.locator('h1').waitFor()
   assert.deepEqual(await page.evaluate(()=>[
    document.documentElement.scrollWidth-innerWidth,
    [...document.images].filter(i=>!i.naturalWidth).length,
    [...document.querySelectorAll('input,textarea,select')].filter(i=>parseFloat(getComputedStyle(i).fontSize)<16).length,
    [...document.querySelectorAll('button')].filter(i=>i.offsetHeight<40).length
   ]),[0,0,0,0],width+' '+current.role+' '+await page.locator('h1').innerText())
  }
  for(current of snapshots){
   await page.goto('https://edu.test/')
   await check()
   for(const key of ['leads','payments','posts','analyze','home','outbox','logout']){
    if(key==='home'&&current.role!=='ceo')continue
    const link=page.locator('[data-key="'+key+'"]')
    if(!await link.count())continue
    await link.click()
    await page.waitForFunction(k=>k==='outbox'?document.querySelector('h1')?.textContent.includes('Telegram'):k==='logout'?document.querySelector('#login'):document.querySelector('[aria-current=true]')?.dataset.key===k,key)
    await page.waitForFunction(()=>!document.querySelector('[role=status]').textContent)
    await check()
    if(key==='leads'&&current.role==='ceo'){
     await page.selectOption('[name=lead_id]','1')
     await page.selectOption('[name=closer_id]','HCM1')
     const order=await page.inputValue('[name=order_id]')
     await page.click('[data-op=enroll] button')
     await page.waitForSelector('[data-op=payment]')
     assert.equal(await page.inputValue('[name=order_id]'),order)
     await check()
     await page.click('[data-key=home]')
     await page.waitForFunction(()=>!document.querySelector('[role=status]').textContent)
    }
   }
  }
  console.log(width,roles)
  await page.close()
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}
