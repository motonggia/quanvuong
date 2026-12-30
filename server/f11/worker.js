import {describe} from './internal.js';
import {tick} from './alerts.js';
import {calendar} from './service.js';
import {telegramCall} from '../telegram.js';
import {sendZaloText,zaloStockEnabled} from '../zalo.js';
import {catalog} from './catalog.js';

const localTime=t=>Number.isSafeInteger(t)&&Math.abs(t)<=8640000000000000
 ?new Date(t).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'—';
export function card(v){
 const money=n=>Number.isSafeInteger(n)?n.toLocaleString('vi-VN')+'đ':'—';
 return [v.code+' · '+catalog[v.code],v.branch+' · '+v.sourceId,
  'Phải thanh toán '+money(v.amount)+' · Đã nhận '+money(v.paid),
  'Còn '+money(v.due)+' · Thừa '+money(v.excess),
  'Hạn '+localTime(v.deadline),
  (v.status==='closed'?'Đã đóng':'Đang xử lý')+' · '+v.assignee+' · Đã gửi '+v.sent,
  'Lần tiếp '+localTime(v.next)].join('\n');
}
export function buttons(v){
 return {inline_keyboard:[[['Xem chi tiết','info'],['Gửi chứng từ','evidence']],[['Giải trình','explain'],['Xin gia hạn','requestExtension']],[['Xác nhận thanh toán','payment'],['Duyệt đóng','resolve']]].map(row=>row.map(([text,action])=>({text,callback_data:'q:'+action+':'+v.id})))};
}
export async function deliver(job,env,send=telegramCall,zalo=sendZaloText){
 const receipt=job.code==='internal'?describe(job.issue):null;
 const owner=String(env.TELEGRAM_MANAGER_CHAT_ID||'');
 const heading=job.rule?.startsWith('TB.')?job.rule+' · '+catalog[job.rule]+'\n':'';
 if(job.channel==='zalo'){
  if(job.recipient!=='stock-group'||!zaloStockEnabled(env)||env.QV_FINANCE11_ZALO!=='true')return 'failed';
  if(receipt)return zalo(receipt,{env});
  const detail=job.summary?'Tồn đọng · '+job.summary.length:job.code+' · '+catalog[job.code];
  return zalo('QUÁN VUÔNG · '+job.issue.branch+'\n'+heading+detail,{env});
 }
 const target=job.recipient==='owner'?owner:receipt&&/^tg:[1-9]\d*$/.test(job.recipient)?job.recipient.slice(3):'';
 if(!/^\d+$/.test(target))return 'failed';
 try{
  const response=await send('sendMessage',{chat_id:target,text:receipt||(job.summary?('Tồn đọng · '+job.summary.length+'\n'+job.summary.join('\n')).slice(0,4000):heading+card(job.issue)),reply_markup:receipt||job.summary||job.issue.status==='closed'?undefined:buttons(job.issue)},{token:env.TELEGRAM_BOT_TOKEN});
  return response?.message_id?'sent':'unknown';
 }catch(e){return e.message==='TELEGRAM_HTTP_429'?'retry':'unknown'}
}
export async function runFinanceJobs(rpc,env,at=Date.now(),now=Date.now(),send,zalo){
 const db=await rpc({op:'f11_read'});
 for(const b of db.branches.filter(b=>b.active)){
  const today=calendar(db,b.id,Date.now());
  if(!today&&!db.journal.some(e=>e.branch===b.id&&e.type==='internal'&&e.op==='posted'))continue;
  const previous=today?new Date(Date.parse(today)-86400000).toISOString().slice(0,10):undefined;
  await tick(rpc,b.id,j=>deliver(j,env,send,zalo),Date.now,previous);
 }
}
