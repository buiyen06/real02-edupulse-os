const app=document.querySelector('#app'),nav=document.querySelector('nav'),notice=document.querySelector('[role=status]')
let data,page='home',offset=0
const esc=s=>String(s??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const display=v=>typeof v==='number'?v.toLocaleString('vi-VN'):esc(v)
const time=t=>new Date(t).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})
const button=(key,title,id='')=>`<button type="button" data-key="${key}" data-id="${id}" aria-current="${key===page}">${title}</button>`
const cards=obj=>'<div class="grid kpi">'+Object.entries(obj).map(([k,v])=>`<article><small>${esc(k)}</small><strong>${display(v)}</strong></article>`).join('')+'</div>'
function table(rows,columns){
 if(!rows?.length)return '<p>Chưa có dữ liệu</p>'
 return '<section><table><thead><tr>'+Object.values(columns).map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+
 rows.map(r=>'<tr>'+Object.entries(columns).map(([k,c])=>`<td data-label="${c}">${display(r[k])}</td>`).join('')+'</tr>').join('')+'</tbody></table></section>'
}
async function api(path,body){
 const r=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Edu-CSRF':'1'},body:JSON.stringify(body)})
 if(r.status===401){login();throw Error(path==='login'?'Kiểm tra email và mật khẩu.':'')}
 if(!r.ok)throw Error(({403:'Bạn không có quyền truy cập.',409:'Kiểm tra trạng thái và thời gian đã chọn.',503:'Dịch vụ chưa sẵn sàng.'})[r.status]||'Không thể xử lý yêu cầu. Kiểm tra dữ liệu nhập.')
 return r.json()
}
function login(){
 data=null
 nav.replaceChildren()
 app.innerHTML='<form id="login"><h1>Đăng nhập</h1><label>Email<input name="email" type="email" autocomplete="username" required></label><label>Mật khẩu<input name="password" type="password" autocomplete="current-password" required></label><button>Đăng nhập</button></form>'
}
function home(){
 const {metrics,quality,cash,role,enabled}=data
 const m=metrics.find(x=>x.kind==='total')||{}
 let html=`<small>${role} · ${data.branch||'Toàn hệ thống'} · 90 ngày đến ${data.date}</small><h1>Phễu tuyển sinh</h1>`+
 cards({'Lead':m.leads,'Có số điện thoại':m.phones,'Hẹn học thử':m.trials,'Đăng ký':m.enrolled})
 const groups={total:'Tổng quan',branch:'Cơ sở',sale:'Hiệu suất Sale',source:'Nguồn',campaign:'Chiến dịch',topic:'Tuyến bài'}
 for(const [kind,title] of Object.entries(groups)){
  const rows=metrics.filter(x=>x.kind===kind)
  if(!rows.length)continue
  html+='<h2>'+title+'</h2>'+table(rows,{key:'Nhóm',leads:'Lead',phones:'SĐT',trials:'Hẹn',enrolled:'Đăng ký',phone_rate:'SĐT %',trial_rate:'Hẹn %',trial_close:'Chốt/hẹn %',close_rate:'Chốt/SĐT %',conversion:'Chốt/Lead %'})
  html+=table(rows,{key:'Nhóm',minutes:'Phút phản hồi',week_now:'7 ngày qua',week_prior:'7 ngày trước',delta:'Chênh lệch'})
  if(rows.some(x=>x.spend!=null))html+=table(rows,{key:'Nhóm',spend:'Chi Ads ₫',cpl:'CPL ₫',cpp:'CPP ₫',cpe:'CPE ₫',roas:'ROAS'})
 }
 if(cash)html+='<h2>Dòng tiền theo tháng · ₫</h2>'+table(cash,{month:'Tháng',branch:'Cơ sở',gross:'Thu',refund:'Hoàn',net:'Thực thu'})
 if(quality)html+='<h2>Chất lượng dữ liệu</h2>'+cards({'Dòng nhận':quality.received,'Trích số':quality.extracted,'Đã gộp':quality.merged,'Cách ly':quality.errors})
 if(role==='ceo')html+='<h2>Bản tin điều hành</h2><div class="row">'+button('settings',enabled?'Tắt Telegram':'Bật Telegram')+(enabled?button('digest','Gửi báo cáo ngay'):'')+'</div>'
 return html
}
async function list(){
 const rows=await api(page+'?offset='+offset)
 let html='<h1>'+(page==='leads'?'Chăm sóc Lead':'Giao dịch học phí')+'</h1>'
 if(page==='payments')html+=table(rows.map(x=>({...x,date:time(x.at),lead:x.enrollments?.lead_id})),{id:'Mã',lead:'Lead',date:'Giờ Việt Nam',amount:'Số tiền ₫'})
 else if(data.role!=='sales')html+=table(rows,{id:'Lead',branch:'Cơ sở',assignee_id:'Sale',phone:'SĐT',status:'Trạng thái',note:'Ghi chú'})
 else for(const l of rows){
  const next={new:'phone_captured',phone_captured:'trial_booked',trial_booked:'enrolled'}
  const options=[l.status,next[l.status],next[l.status]&&'lost'].filter(Boolean)
  html+=`<form data-op="lead"><h3>#${l.id} · ${esc(l.phone)}</h3><input type="hidden" name="id" value="${l.id}">
  <label>Trạng thái<select name="status">${options.map(o=>'<option>'+o+'</option>').join('')}</select></label>
  ${l.status==='new'?'<label>Số điện thoại<input name="phone" type="tel" pattern="0[35789][0-9]{8}"></label>':''}
  <label>Ghi chú<textarea name="note" maxlength="1500">${esc(l.note)}</textarea></label><button>Lưu chăm sóc</button></form>`
 }
 return html+'<div class="row">'+(offset?button('prev','Trang trước'):'')+(rows.length===50?button('next','Trang sau'):'')+'</div>'
}
async function posts(){
 const rows=await api('posts'),rank=new Map()
 let html='<h1>Nội dung Fanpage</h1><form data-op="posts"><label>Tuyến bài<input name="topic" maxlength="80" required></label><label>Bài viết<textarea name="body" maxlength="4000" required></textarea></label><button>Lưu nháp</button></form>'
 for(const {id,topic,status,body,audit:a,publishing_outbox:jobs} of rows){
  html+=`<section><small>#${id} · ${status}</small><h2>${esc(topic)}</h2><pre>${esc(body)}</pre>`
  if(a)html+='<h3>Điểm '+a.total+'/100</h3>'+cards(a.score)+a.issues.map(i=>`<p>“${esc(i.sentence)}” · ${esc(i.reason)}. ${esc(i.fix)}</p>`).join('')+'<h3>Gợi ý</h3><p>'+esc(a.suggestion)+'</p>'
  if(status==='Draft')html+=button('audit','Kiểm định bài viết',id)
  if(status==='Audited'&&data.role==='ceo')html+=button('approve','Duyệt bài',id)
  if(status==='Approved')html+=`<form data-op="schedule"><input type="hidden" name="id" value="${id}"><label>Giờ Việt Nam<input type="datetime-local" name="at" required></label><button>Lên lịch 3 Fanpage</button></form>`
  if(jobs.length)html+=table(jobs.map(j=>({...j,date:time(j.due_at)})),{branch:'Trang',date:'Lịch Việt Nam',mock_id:'Mã đăng',h24:'24h',h72:'72h'})
  for(const j of jobs)if(j.h72!=null)rank.set(topic,(rank.get(topic)||0)+j.h72)
  html+='</section>'
 }
 return html+'<h2>Tổng tương tác sau 72 giờ</h2>'+table([...rank].sort((a,b)=>b[1]-a[1]),{0:'Tuyến',1:'Tương tác'})
}
async function render(){
 if(page==='home')data=await api('dashboard')
 const {role}=data
 nav.innerHTML=button('home','Tổng quan')+(role!=='marketing'?button('leads','Lead'):'')+
 (['ceo','branch_manager'].includes(role)?button('payments','Học phí'):'')+
 (['ceo','marketing'].includes(role)?button('posts','Nội dung'):'')+
 (role==='ceo'?button('analyze','AI Analyst'):'')+button('logout','Thoát')
 if(page==='analyze'){
  const r=await api('analyze',{})
  app.innerHTML='<h1>Chẩn đoán phễu</h1><small>'+esc(r.engine)+'</small>'+r.summary.map(s=>'<p>'+esc(s)+'</p>').join('')+
  r.alerts.map(a=>`<section><h3>${esc(a.level)}</h3><p>${esc(a.text)}</p>Ngày mai · ${esc(a.action)}</section>`).join('')
 }else app.innerHTML=page==='home'?home():page==='posts'?await posts():await list()
 window.scrollTo(0,0)
}
let busy=false
async function run(fn){
 if(busy)return
 busy=true
 notice.textContent='Đang xử lý…'
 try{notice.textContent=await fn()||''}
 catch(e){notice.textContent=e.message;window.scrollTo(0,0)}
 finally{busy=false}
}
document.addEventListener('submit',e=>{
 e.preventDefault()
 const f=e.target
 run(async()=>{
  const args=Object.fromEntries(new FormData(f))
  if(args.id)args.id=Number(args.id)
  if(args.at)args.at+=':00+07:00'
  await api(f.dataset.op||'login',args)
  if(f.id==='login')page='home'
  await render()
 })
})
document.addEventListener('click',e=>{
 const {key,id}=e.target.dataset
 if(!key)return
 run(async()=>{
  if(key==='logout'){await api(key,{});login();return}
  if(key==='digest'){
   const result=await api(key,{request_id:crypto.randomUUID()})
   window.scrollTo(0,0)
   return 'Telegram · '+result.state
  }
  if(key==='settings')await api(key,{enabled:!data.enabled})
  else if(['audit','approve'].includes(key))await api(key,{id:Number(id)})
  else if(key==='next'||key==='prev')offset+=key==='next'?50:-50
  else{page=key;offset=0}
  await render()
 })
})
run(render)
