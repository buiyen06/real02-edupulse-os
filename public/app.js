import {esc,time,cards,table} from './components.js'
const app=document.querySelector('#app'),nav=document.querySelector('nav'),notice=document.querySelector('[role=status]')
let data,page='home',offset=0,pendingOrder=''
const button=(key,title,id='')=>`<button type="button" data-key="${key}" data-id="${id}" aria-current="${key===page}">${title}</button>`
async function api(path,body=undefined,retry=true){
 const r=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Edu-CSRF':'1'},body:JSON.stringify(body)})
 if(r.status===401&&retry&&!['login','refresh','logout'].includes(path)){
  await api('refresh',{},false)
  return api(path,body,false)
 }
 if(r.status===401){login();throw Error(path==='login'?'Kiểm tra email và mật khẩu.':'')}
 if(!r.ok)throw Error(({403:'Bạn không có quyền truy cập.',409:'Kiểm tra trạng thái và thời gian đã chọn.',503:'Dịch vụ chưa sẵn sàng.'})[r.status]||'Không thể xử lý yêu cầu. Kiểm tra dữ liệu nhập.')
 return r.json()
}
function login(){
 pendingOrder=''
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
  if(kind==='sale')html+=table(rows,{key:'Sale',self_closed:'Doanh số Tự chốt ₫',split_credit:'Đồng khai thác ₫',total_credit:'Tổng ghi nhận ₫',minutes:'Phút phản hồi',week_now:'7 ngày qua',week_prior:'7 ngày trước',delta:'Chênh lệch'})
  else html+=table(rows,{key:'Nhóm',minutes:'Phút phản hồi',week_now:'7 ngày qua',week_prior:'7 ngày trước',delta:'Chênh lệch',delta_pct:'Thay đổi %',direct_enrollments:'Trực tiếp'})
  if(rows.some(x=>x.spend!=null||x.ads_net))html+=table(rows,{key:'Nhóm',ads_leads:'Lead Ads',ads_phones:'SĐT Ads',ads_enrolled:'Đăng ký Ads',ads_net:'Thực thu Ads ₫'})+table(rows,{key:'Nhóm',spend:'Chi Ads ₫',cpl:'CPL ₫',cpp:'CPP ₫',cpe:'CPE ₫',roas:'ROAS'})
 }
 if(cash)html+='<h2>Dòng tiền theo tháng · ₫</h2>'+table(cash,{month:'Tháng',branch:'Cơ sở',gross:'Thu',refund:'Hoàn',net:'Thực thu'})
 if(quality)html+='<h2>Chất lượng dữ liệu</h2>'+table([{name:'Hội thoại',...quality},{name:'Ads',...data.spend_quality}],{name:'Luồng',attempts:'Gửi',received:'Duy nhất',created:'Tạo',extracted:'Trích số',merged:'Gộp',errors:'Lỗi',replayed:'Lặp'})
 if(role==='ceo')html+='<h2>Bản tin điều hành</h2><div class="row">'+button('settings',enabled?'Tắt Telegram':'Bật Telegram')+button('outbox','Đối soát')+(enabled?button('digest','Gửi báo cáo ngay'):'')+'</div>'
 return html
}
async function list(){
 const rows=await api(page+'?offset='+offset)
 let html='<h1>'+(page==='leads'?'Chăm sóc Lead':'Giao dịch học phí')+'</h1>'
 if(page==='outbox')return '<h1>Đối soát Telegram</h1>'+table(rows.map(r=>({...r,cron:r.scheduled_at?time(r.scheduled_at):'—',confirmed:r.confirmed_at?time(r.confirmed_at):'—'})),{cron:'Lịch Cron (VN)',confirmed:'Xác nhận (VN)',id:'Mã gửi',state:'Trạng thái',attempts:'Lần thử',message_id:'Mã tin'})+
 rows.filter(r=>r.state==='uncertain').map(r=>'<form data-op="reconcile"><label>Mã gửi<input name="job" readonly value="'+esc(r.id)+'"></label><label>Mã tin đã xác minh<input name="message_id" pattern="[1-9][0-9]*" required></label><button>Xác nhận đã gửi</button></form>').join('')
 if(page==='leads'&&data.role==='ceo'){
  const eligible=rows.filter(l=>l.phone&&['phone_captured','trial_booked'].includes(l.status))
  const sales=data.metrics.filter(m=>m.kind==='sale')
  if(eligible.length)html+='<form data-op="enroll"><h2>Xác nhận chốt đơn</h2><p>Chỉ CEO được chốt liên cơ sở. Hồ sơ liên hệ vẫn thuộc cơ sở ban đầu.</p>'+
   '<label>Lead trên trang này<select required name="lead_id"><option value="">Chọn mã Lead</option>'+
   eligible.map(l=>'<option value="'+l.id+'">#'+l.id+' · '+esc(l.branch)+' · '+esc(l.assignee_id)+'</option>').join('')+'</select></label>'+
   '<label>Sale chốt<select required name="closer_id"><option value="">Chọn Sale</option>'+
   sales.map(m=>'<option>'+esc(m.key)+'</option>').join('')+'</select></label>'+
   '<label>Mã đăng ký<input name="order_id" required maxlength="100" value="EDU-'+crypto.randomUUID()+'"></label>'+
   '<button>Xác nhận đăng ký</button></form>'
 }
 if(page==='payments'){
  const orders=await api('orders')
  html+='<form data-op="payment"><label>Mã đăng ký<input required name="order_id" value="'+esc(pendingOrder)+'"></label><label>Số tiền VND (âm để hoàn)<input type="number" required name="vnd"></label><input type="hidden" name="tx" value="'+crypto.randomUUID()+'"><button>Ghi giao dịch</button></form><h2>Đăng ký</h2>'+table(orders.map(o=>({...o,closed:time(o.at),capture:o.phone_captured_at?time(o.phone_captured_at):'—',credit:o.split_applied?'40% / 60%':'100%'})),{id:'Mã đơn',lead_id:'Lead',closing_branch:'Cơ sở chốt',lead_owner_id:'Khai thác',closing_sale_id:'Sale chốt',capture:'Lấy số',closed:'Chốt',credit:'Ghi nhận'})+'<h2>Thu và hoàn</h2>'
 }
 if(page==='payments')html+=table(rows.map(x=>({...x,date:time(x.at),lead:x.enrollments?.lead_id})),{id:'Mã',enrollment_id:'Đơn',lead:'Lead',date:'Giờ Việt Nam',amount:'Số tiền ₫'})
 else if(data.role!=='sales')html+=table(rows,{id:'Lead',branch:'Cơ sở',assignee_id:'Sale',phone:'SĐT',status:'Trạng thái',note:'Ghi chú'})
 else for(const l of rows){
  const next={new:'phone_captured',phone_captured:'trial_booked',trial_booked:'enrolled'}
  const options=[l.status,next[l.status],l.status==='phone_captured'&&'enrolled',next[l.status]&&'lost'].filter(Boolean)
  html+=`<form data-op="lead"><h3>#${l.id} · ${esc(l.phone)}</h3><input type="hidden" name="id" value="${l.id}">
  <label>Trạng thái<select name="status">${options.map(o=>'<option>'+o+'</option>').join('')}</select></label>
  ${l.status==='new'?'<label>Số điện thoại<input name="phone" type="tel" placeholder="+84 901 234 567"></label>':''}
  <label>Ghi chú<textarea name="note" maxlength="1500">${esc(l.note)}</textarea></label><button>Lưu chăm sóc</button></form>`
 }
 return html+'<div class="row">'+(offset?button('prev','Trang trước'):'')+(rows.length===50?button('next','Trang sau'):'')+'</div>'
}
async function posts(){
 const rows=await api('posts'),rank=new Map()
 let html='<h1>Nội dung Fanpage</h1><section><h3>Brand Playbook</h3>Viết 80–800 ký tự cho phụ huynh hoặc học viên. Ưu tiên “lộ trình”, “học thử”. Tránh “đỉnh cao”, “cam kết 100%”, “số một”, “duy nhất thị trường”. Mời nhắn tin, đặt lịch hoặc đăng ký.</section><form data-op="posts"><label>Tuyến bài<input name="topic" maxlength="80" required></label><label>Bài viết<textarea name="body" maxlength="4000" required></textarea></label><button>Lưu nháp</button></form>'
 for(const {id,topic,status,body,audit:a,publishing_outbox:jobs} of rows){
  html+=`<section><small>#${id} · ${status}</small><h2>${esc(topic)}</h2><pre>${esc(body)}</pre>`
  if(a)html+='<h3>Điểm '+a.total+'/100</h3>'+cards(a.score)+a.issues.map(i=>`<p>“${esc(i.sentence)}” · ${esc(i.reason)}. ${esc(i.fix)}</p>`).join('')+'<h3>Gợi ý</h3><p>'+esc(a.suggestion)+'</p>'
  if(['Draft','Audited'].includes(status))html+='<form data-op="revise"><input type="hidden" name="id" value="'+id+'"><label>Chỉnh sửa<textarea name="body" required maxlength="4000">'+esc(body)+'</textarea></label><button>Lưu và quay về nháp</button></form>'
  if(status==='Draft')html+=button('audit','Kiểm định bài viết',id)
  if(status==='Audited'&&data.role==='ceo')html+=button('approve','Duyệt bài',id)
  if(status==='Approved')html+=`<form data-op="schedule"><input type="hidden" name="id" value="${id}"><label>Giờ Việt Nam<input type="datetime-local" name="at" required></label><button>Lên lịch 3 Fanpage</button></form>`
  if(jobs.length)html+=table(jobs.map(j=>({...j,date:time(j.due_at)})),{branch:'Trang',date:'Lịch Việt Nam',mock_id:'Mã đăng',h24:'24h',h72:'72h'})
  for(const j of jobs){
   const item=rank.get(topic)||{topic,h24:0,h72:0}
   item.h24+=j.h24||0
   item.h72+=j.h72||0
   if(j.h24!=null)rank.set(topic,item)
  }
  html+='</section>'
 }
 return html+'<h2>Tương tác theo tuyến</h2>'+['h24','h72'].map(k=>table([...rank.values()].sort((a,b)=>b[k]-a[k]),{topic:'Tuyến',[k]:k.slice(1)+' giờ'})).join('')
}
async function render(){
 if(page==='home')data=await api('dashboard')
 if(!data)return login()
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
 if(!(f instanceof HTMLFormElement))return
 run(async()=>{
  /** @type {Record<string,any>} */
  const args=Object.fromEntries(new FormData(f))
  if(args.lead_id)args.lead_id=Number(args.lead_id)
  if(args.vnd)args.vnd=Number(args.vnd)
  if(args.id)args.id=Number(args.id)
  if(args.at)args.at+=':00+07:00'
  const result=await api(f.dataset.op||'login',args)
  if(f.dataset.op==='enroll'){
   pendingOrder=result.id
   page='payments'
   offset=0
   await render()
   return 'Đã chốt '+result.id+' · '+(result.split_applied?'40% '+result.lead_owner_id+' / 60% ':'100% ')+result.closing_sale_id
  }
  if(f.dataset.op==='payment')pendingOrder=''
  if(f.id==='login')page='home'
  await render()
 })
})
document.addEventListener('click',e=>{
 if(!(e.target instanceof HTMLElement))return
 const dataset=e.target.dataset
 const {key,id}=dataset
 if(!key)return
 run(async()=>{
  if(key==='logout'){const r=await api(key,{});login();return r.ok?'':'Đã xóa cookie. Chưa xác nhận thu hồi phiên trên máy chủ.'}
  if(key==='digest'){
   const result=await api(key,{request_id:dataset.job||=crypto.randomUUID()})
   if(result.state==='sent')delete dataset.job
   window.scrollTo(0,0)
   return 'Telegram · '+result.state
  }
  if(key==='settings')await api(key,{enabled:!data.enabled})
  else if(['audit','approve'].includes(key))await api(key,{id:Number(id)})
  else if(key==='next'||key==='prev')offset+=key==='next'?50:-50
  else{page=key;offset=0;pendingOrder=''}
  await render()
 })
})
run(async()=>{
 const session=await api('session')
 if(session?.ready===false){
  app.innerHTML='<section><h1>EduPulse OS</h1><p>Môi trường thử nghiệm đang chờ kết nối cơ sở dữ liệu. Đăng nhập và nhập liệu tạm khóa.</p></section>'
  return
 }
 if(session)await render()
 else login()
})
