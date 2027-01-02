import {keyboard} from './kitchen-status.js';
import {createHash} from 'node:crypto';
import {record} from './slip-jobs.js';
import {telegramCall} from './telegram.js';
import {sendZaloText} from './zalo.js';
import {invoiceLabel} from './invoice-number.js';
import {project} from './f11/ledger.js';
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,32);
export async function warnOwner(env,message){
 try{await telegramCall('sendMessage',{chat_id:env.TELEGRAM_MANAGER_CHAT_ID,text:'🟡 '+message},{token:env.TELEGRAM_BOT_TOKEN})}
 catch{console.warn('QV_KITCHEN_OWNER_UNCONFIRMED')}
}
export async function dispatchKitchen(rpc,env,{telegram=telegramCall,zalo=sendZaloText,warn=warnOwner,only}={}){
 const db=await rpc({op:'f11_read'});
 const done=new Set(db.journal.filter(e=>e.type==='kitchenClaim').map(e=>e.id));
 for(const sale of db.ledger.sales.filter(o=>o.kitchen==='released'&&(!only||o.id===only))){
  const jobs=['telegram','zalo'].map(channel=>({channel,id:hash('kitchen:'+sale.id+':'+channel)})).filter(j=>!done.has(j.id));
  if(!jobs.length)continue;
  const order=project(db,sale.branch).obligations.find(o=>o.type==='sale'&&o.id===sale.id);
  if(!order||order.due!==0||order.excess||!db.journal.some(e=>e.type==='payment'&&e.ref===sale.id))continue;
  const bill=await rpc({op:'invoice_get',id:sale.id,customer:null});
  if(!bill?.waitQR||bill.code!==sale.code||bill.total!==sale.amount||!bill.lines?.length)throw Error('KITCHEN_MISMATCH');
  const label=invoiceLabel(bill.code,bill.invoicePrefix),d=bill.delivery;
  const day=d.day||bill.day,advance=day>bill.day;
  const text=['🟢 ĐÃ THANH TOÁN – BẾP SẢN XUẤT',label+' · '+Number(bill.total).toLocaleString('vi-VN')+'đ',
   (advance?'ĐẶT TRƯỚC · Làm theo lịch giao ':'Giao nhận ')+day.split('-').reverse().join('/')+' '+d.time,
   sale.pos?.service||d.name,...bill.lines.map(l=>'▪ '+l.name+' × '+l.qty+' '+l.unit),
   (d.note||bill.note)?'Ghi chú · '+(d.note||bill.note):''].filter(Boolean).join('\n');
  for(const {channel,id} of jobs){
   const meta={actor:'system',source:'bank',branch:sale.branch,channel,order:sale.id};
   if(!await record(rpc,{...meta,id,type:'kitchenClaim',at:Date.now()}))continue;
   let state='unknown';
   for(let i=0;i<2;i++){
    try{
     if(channel==='telegram'){
      const chat=env.TELEGRAM_KITCHEN_CHAT_ID;
      const payload=chat?{chat_id:chat,text:['🟢 ĐÃ THANH TOÁN – BẾP SẢN XUẤT',label,
       'Giờ nhận đơn · '+new Date().toLocaleTimeString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}),
       (advance?'ĐẶT TRƯỚC · Làm theo lịch giao ':'Giao nhận ')+day.split('-').reverse().join('/')+' '+d.time,
       sale.pos?.service||'Đơn website',...bill.lines.map(l=>'▪ '+l.name+' × '+l.qty+' '+l.unit),
       d.note||bill.note||''].filter(Boolean).join('\n'),reply_markup:keyboard(id)}:{chat_id:env.TELEGRAM_GROUP_CHAT_ID,text};
      const result=await telegram('sendMessage',payload,{token:env.TELEGRAM_BOT_TOKEN});
      state=result?.message_id?'sent':'unknown';
      if(chat&&state==='sent')Object.assign(meta,{chat,messageId:result.message_id,ticket:id});
     }
     else state=await zalo(text,{env});
    }catch(e){state=e.message==='TELEGRAM_HTTP_429'?'retry':'unknown'}
    if(state!=='retry'||i)break;
    await new Promise(r=>setTimeout(r,2500));
   }
   if(state!=='sent')await warn(env,label+' · Kiểm tra lệnh bếp trên '+channel+' trước khi gửi lại.');
   await record(rpc,{...meta,id:hash('result:'+id),type:'kitchenResult',state,at:Date.now()});
   console.log('QV_KITCHEN',channel,state);
  }
 }
}
