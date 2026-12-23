const esc=s=>String(s??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const display=v=>typeof v==='number'?v.toLocaleString('vi-VN'):esc(v)
const time=t=>new Date(t).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})
const cards=obj=>'<div class="grid kpi">'+Object.entries(obj).map(([k,v])=>`<article><small>${esc(k)}</small><strong>${display(v)}</strong></article>`).join('')+'</div>'
function table(rows,columns){
 if(!rows?.length)return '<p>Chưa có dữ liệu</p>'
 return '<section><table><thead><tr>'+Object.values(columns).map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+
 rows.map(r=>'<tr>'+Object.entries(columns).map(([k,c])=>`<td data-label="${c}">${display(r[k])}</td>`).join('')+'</tr>').join('')+'</tbody></table></section>'
}
export {esc,time,cards,table}
