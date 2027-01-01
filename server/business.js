import {retryZalo,alertZalo} from './zalo-delivery.js';
import {zaloStockEnabled,sendZaloText} from './zalo.js';

export async function batch(rpc,actor,source,input,{env=process.env,send=sendZaloText,alert=alertZalo}={}){
 const {id,sku,qty,revision,confirmed}=input;
 if(!actor||!['portal','telegram'].includes(source)||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)||!Number.isFinite(qty)||qty<=0||!sku)throw Error('INVALID_BATCH');
 const commit=confirmed===true;
 if(commit&&!/^[a-f0-9]{64}$/.test(revision))throw Error('INVALID_BATCH');
 const r=await rpc({op:commit?'batch_commit':'batch_preview',actor,source,id,sku,qty,...(input.lots!==undefined?{lots:input.lots}:{}),revision,confirmed:commit});
 if(commit&&!r.duplicate&&zaloStockEnabled(env)){
  const text=['Đã sản xuất · '+r.id,...r.changes.map(v=>v.name+' '+v.before+' → '+v.after+' '+v.unit)].join('\n');
  try{r.zalo=await retryZalo(()=>send(text,{env}))}catch{r.zalo='unknown'}
  if(r.zalo!=='sent')await alert(r.id,r.zalo,{env}).catch(()=>{});
 }
 return r;
}
export function statusText({backup,reports}){
 const state={sent:'Đã gửi',failed:'Lỗi',unknown:'Chưa rõ',retry:'Chờ thử lại',claimed:'Đang xử lý'};
 return [backup?.verified?'Sao lưu, thử khôi phục thành công '+backup.at+' · '+backup.tabs+' bảng':'Chưa có bản sao tự động đã kiểm tra',
 ...reports.slice(0,18).map(r=>r.slot+' · '+Object.entries(r.states).map(([k,v])=>({manager:'Chủ',group:'Nhóm',zalo:'Zalo'})[k]+' '+(state[v]||'?')).join(', '))].join('\n');
}
