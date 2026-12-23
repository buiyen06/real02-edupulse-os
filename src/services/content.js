const forbidden=/đỉnh cao|cam kết 100%|số một|duy nhất thị trường/giu
const audience=/phụ huynh|học viên|sinh viên|người đi làm|bé/iu
const cta=/nhắn tin|đăng ký|đặt lịch/iu
export function audit(body){
 const sentences=body.match(/[^.!?\n]+[.!?]*/gu)||[body]
 const issues=[]
 const score={'Đúng tệp':25,'Giọng tự nhiên':25,'Từ cấm':25,'CTA rõ ràng':25}
 function flag(index,key,reason,fix){
  score[key]=0
  issues.push({sentence:sentences[index].trim(),reason,fix})
 }
 const edits=sentences.map((line,i)=>{
  const bad=line.match(forbidden)
  if(bad)flag(i,'Từ cấm',bad.join(', '),'Thay bằng mô tả lộ trình cụ thể.')
  if(line.length>160||/!!|[A-ZÀ-Ỹ]{6}/u.test(line))flag(i,'Giọng tự nhiên','Câu dài hoặc nhấn mạnh quá mức','Tách ý và viết như đang tư vấn.')
  return line.replace(forbidden,'có lộ trình thực hành').replace(/!+/g,'.').trim()
 })
 if(!audience.test(body)){
  flag(0,'Đúng tệp','Thiếu người đọc cụ thể','Nêu rõ nhóm học viên ngay đầu bài.')
  edits.unshift('Bạn là học viên đang tìm lộ trình giao tiếp?')
 }
 if(body.length<80||body.length>800)flag(0,'Giọng tự nhiên','Độ dài ngoài 80–800 ký tự','Giữ một ví dụ thực tế và một lời mời.')
 if(!cta.test(body)){
  const invite='Nhắn tin để đăng ký học thử và nhận lộ trình.'
  flag(sentences.length-1,'CTA rõ ràng','Thiếu lời mời hành động',invite)
  edits.push(invite)
 }
 return {score,total:Object.values(score).reduce((a,b)=>a+b),issues,suggestion:edits.join(' ')}
}
