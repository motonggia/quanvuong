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
export function formatStockReport(stock,now=new Date()){
 if(!Array.isArray(stock)||!stock.length)throw Error('STOCK_UNAVAILABLE');
 const lines=['📦 QUÁN VUÔNG — BÁO CÁO TỒN KHO','Cập nhật: '+now.toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour12:false})];
 let missing=0,negative=0,zero=0;
 const buckets=[['KHO_THANH_PHAM','THÀNH PHẨM'],['KHO_NGUYEN_LIEU','NGUYÊN LIỆU']];
 const seen=new Set();
 for(const [key,label] of buckets){
  const items=stock.filter(s=>s.warehouse===key);
  if(!items.length)continue;
  lines.push('',label);
  for(const s of items){
   if(seen.has(s.sku)||typeof s.name!=='string'||typeof s.unit!=='string')throw Error('STOCK_UNAVAILABLE');
   seen.add(s.sku);
   const v=s.current;
   if(v===null||v===undefined||v===''){missing++;lines.push('❔ '+s.name+': Chưa xác định');continue;}
   if(typeof v!=='number'||!Number.isFinite(v))throw Error('STOCK_UNAVAILABLE');
   if(v<0)negative++;else if(v===0)zero++;
   lines.push((v<0?'⚠️ ':v===0?'⛔ ':'• ')+s.name+': '+num(v)+' '+s.unit);
  }
 }
 if(seen.size!==stock.length)throw Error('STOCK_UNAVAILABLE');
 lines.push('','Tổng: '+stock.length+' mặt hàng','Tồn âm: '+negative+' | Hết hàng: '+zero+' | Chưa xác định: '+missing);
 const report=lines.join('\n');
 if(report.length>4096)throw Error('STOCK_REPORT_TOO_LONG');
 return report;
}
