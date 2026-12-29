import {scheduled} from '../reports/delivery.js';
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
 const owner=String(env.TELEGRAM_MANAGER_CHAT_ID||'');
 const heading=job.rule?.startsWith('TB.')?job.rule+' · '+catalog[job.rule]+'\n':'';
 if(job.channel==='zalo'){
  if(job.recipient!=='stock-group'||!zaloStockEnabled(env)||env.QV_FINANCE11_ZALO!=='true')return 'failed';
  const detail=job.summary?'Tồn đọng · '+job.summary.length:job.code+' · '+catalog[job.code];
  return zalo('QUÁN VUÔNG · '+job.issue.branch+'\n'+heading+detail,{env});
 }
 if(job.recipient!=='owner'||!/^\d+$/.test(owner))return 'failed';
 try{
  const response=await send('sendMessage',{chat_id:owner,text:job.summary?('Tồn đọng · '+job.summary.length+'\n'+job.summary.join('\n')).slice(0,4000):heading+card(job.issue),reply_markup:job.summary||job.issue.status==='closed'?undefined:buttons(job.issue)},{token:env.TELEGRAM_BOT_TOKEN});
  return response?.message_id?'sent':'unknown';
 }catch(e){return e.message==='TELEGRAM_HTTP_429'?'retry':'unknown'}
}
export async function runFinanceJobs(rpc,env,at=Date.now(),now=Date.now(),send,zalo){
 const db=await rpc({op:'f11_read'});
 for(const b of db.branches.filter(b=>b.active)){
  const today=calendar(db,b.id,Date.now());
  if(!today)continue;
  const previous=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
  await tick(rpc,b.id,j=>deliver(j,env),Date.now,previous);
 }
 if(db.journal?.some(x=>x.type==='reportConfig'))await scheduled(rpc,env,at,now,send,zalo);
}
