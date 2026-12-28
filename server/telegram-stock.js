import {getEnvironment} from './db.js';
import {googleEnabled,googleRpc,getStock} from './google-data.js';

export async function loadCurrentStock(){
 if(googleEnabled())return getStock(await googleRpc({op:'snapshot'}));
 const env=await getEnvironment();
 if(!env)throw Error('STOCK_UNAVAILABLE');
 const rows=(await env.DB.prepare('SELECT sku,name,unit,warehouse,opening,movement,opening+movement AS current FROM qv_private.qv_inventory ORDER BY warehouse,sku').bind().run()).rows;
 return rows.map(r=>({...r,current:r.current===null?null:Number(r.current)}));
}
const num=n=>Number(n).toLocaleString('vi-VN',{maximumFractionDigits:3});
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const timestamp=now=>{
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));
 return parts.day+'/'+parts.month+'/'+parts.year+' · '+parts.hour+':'+parts.minute+':'+parts.second;
};
const shortName=s=>s.sku==='QV02'&&s.name==='Thịt kho (miếng 50g chín)'?'Thịt kho (50g)':s.sku==='QV05'&&s.name==='Nước thịt (túi 1kg)'?'Nước thịt':s.name;
const alertName=s=>s.sku==='QV01'&&s.name==='Xôi chín (gạo nếp cái)'?'Xôi chín':shortName(s);
export function stockReportMarkup(){return {inline_keyboard:[[{text:'📥 NHẬP KHO',callback_data:'nk:menu'}]]};}
export function formatStockReport(stock,now=new Date(),{slot,plain=false}={}){
 const escape=plain?String:esc,bold=s=>plain?String(s):'<b>'+esc(s)+'</b>';
 if(!Array.isArray(stock)||!stock.length)throw Error('STOCK_UNAVAILABLE');
 let positive=0,missing=0,negative=0,zero=0;
 const buckets=[['KHO_THANH_PHAM','THÀNH PHẨM'],['KHO_NGUYEN_LIEU','NGUYÊN LIỆU']];
 const seen=new Set(), alerts=[], sections=[];
 for(const [key,label] of buckets){
  const items=stock.filter(s=>s.warehouse===key);
  if(!items.length)continue;
  const section=[bold(label)];
  for(const s of items){
   if(seen.has(s.sku)||typeof s.name!=='string'||typeof s.unit!=='string')throw Error('STOCK_UNAVAILABLE');
   seen.add(s.sku);
   const v=s.current,name=escape(shortName(s)),warningName=escape(alertName(s));
   if(v===null||v===undefined||v===''){
    missing++;alerts.push('• '+warningName+': Chưa xác định tồn');
    section.push(name+': '+bold('Chưa xác định'));continue;
   }
   if(typeof v!=='number'||!Number.isFinite(v))throw Error('STOCK_UNAVAILABLE');
   if(v<0){negative++;alerts.push('• '+warningName+': Thiếu '+num(-v)+' '+escape(s.unit));}
   else if(v===0){zero++;alerts.push('• '+warningName+': Hết hàng');}
   else positive++;
   section.push(name+': '+bold(num(v)+' '+s.unit));
  }
  sections.push(section.join('\n'));
 }
 if(seen.size!==stock.length)throw Error('STOCK_UNAVAILABLE');
 const lines=[bold('📦 QUÁN VUÔNG | TỒN KHO'),timestamp(now),'',bold(positive)+' Còn hàng · '+bold(negative)+' Tồn âm · '+bold(missing)+' Chưa kiểm kê'];
 if(slot){if(!['06:00','14:00','22:00'].includes(slot))throw Error('INVALID_REPORT_SLOT');lines.splice(2,0,'Báo cáo tự động · Khung '+slot);}
 if(alerts.length)lines.push('',bold('⚠️ CẦN XỬ LÝ'),...alerts);
 for(const section of sections)lines.push('',section);
 lines.push('','Tổng: '+stock.length+' mặt hàng · Hết hàng: '+zero);
 const report=lines.join('\n');
 if(report.length>(plain?2000:4096))throw Error('STOCK_REPORT_TOO_LONG');
 return report;
}
