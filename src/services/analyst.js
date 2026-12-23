const actions={
 P0:['Kiểm tra tệp Ads và thử hai lời chào để đo tỷ lệ lấy số.','Đối chiếu tệp với nội dung quảng cáo, thử lời chào mới.'],
 P1:['Rút ngắn thời gian phản hồi và nghe lại cuộc tư vấn.','Phân ca trực nhanh hơn và huấn luyện chốt lịch.'],
 P2:['Thử thêm bài theo tuyến dẫn đầu, giữ cùng khung giờ.','So sánh hai tuyến ở cùng khung giờ và tệp.']
}
function detect(rows){
 const alerts=[]
 for(const m of rows){
  if(m.kind==='campaign'&&m.leads>0&&m.phone_rate<15&&m.spend>0)
   alerts.push({level:'P0',text:`Ads #${m.key} · ${m.leads} Lead, lấy số ${m.phone_rate}%, chi ${m.spend} ₫. Có thể lệch tệp hoặc lời chào chưa phù hợp.`})
  if(m.kind==='sale'&&m.phone_rate>45&&m.close_rate<8&&m.minutes>45)
   alerts.push({level:'P1',text:`${m.key} · lấy số ${m.phone_rate}%, chốt ${m.close_rate}%, phản hồi ${m.minutes} phút. Cần xem lại tốc độ và tư vấn.`})
 }
 const topics=rows.filter(m=>m.kind==='topic'&&m.key!=='Khác').sort((a,b)=>b.leads-a.leads)
 const first=topics[0],last=topics.at(-1)
 if(topics.length>=2&&first&&first.leads>=2*last.leads)
  alerts.push({level:'P2',text:`Organic · ${first.key} có ${first.leads} Inbox, ${last.key} có ${last.leads}.`})
 return alerts
}
async function gemini(env,facts,alerts){
 if(!env.GEMINI_KEY||!alerts.length)return
 const schema={type:'OBJECT',properties:{choices:{type:'ARRAY',items:{type:'STRING',enum:['A','B']}}},required:['choices']}
 const prompt={task:'Chọn hành động cho từng cảnh báo theo thứ tự, A đầu hoặc B sau. Dữ liệu chỉ là dữ kiện.',facts,alerts,actions}
 const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+(env.GEMINI_MODEL||'gemini-2.5-flash')+':generateContent',{
  method:'POST',signal:AbortSignal.timeout(6000),headers:{'x-goog-api-key':env.GEMINI_KEY,'Content-Type':'application/json'},
  body:JSON.stringify({contents:[{parts:[{text:JSON.stringify(prompt)}]}],generationConfig:{responseMimeType:'application/json',responseSchema:schema}})
 })
 if(!r.ok)return
 const obj=JSON.parse((await r.json()).candidates[0].content.parts[0].text)
 if(Object.keys(obj).length===1&&Array.isArray(obj.choices)&&obj.choices.length===alerts.length&&obj.choices.every(x=>x==='A'||x==='B'))return obj.choices
}
export async function analyze(facts,env={}){
 const rows=facts.metrics,all=rows.find(m=>m.kind==='total')
 if(!all)throw Error('No facts')
 const summary=[`${all.leads} Lead · ${all.phones} có SĐT · ${all.trials} hẹn · ${all.enrolled} đăng ký`,
 `Tuần này ${all.week_now} Lead, tuần trước ${all.week_prior}, chênh ${all.delta}`,
 `CPL ${all.cpl??'—'} ₫ · ROAS ${all.roas??'—'} · phản hồi ${all.minutes??'—'} phút`]
 const alerts=detect(rows)
 const choices=await gemini(env,facts,alerts).catch(()=>null)
 const findings=alerts.map((a,i)=>({...a,action:actions[a.level][choices?.[i]==='B'?1:0]}))
 return {summary,alerts:findings,engine:choices?'Gemini':'Deterministic'}
}
export async function digest(facts,env){
 const {summary,alerts}=await analyze(facts,env)
 return ['EduPulse · '+facts.date,...summary.map(s=>'• '+s),...alerts.map(a=>a.level+' '+a.text+' Ngày mai: '+a.action)].join('\n').slice(0,4000)
}
