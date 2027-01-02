import {receipts,receiptButtons} from '../server/reports/receipts.js';
import {scheduleChat} from '../server/assistant-cache.js';
import {advice} from '../server/reports/advice.js';
import {configOf,daily} from '../server/reports/config.js';
import {preview} from '../server/reports/service.js';
import {deliverReport} from '../server/reports/delivery.js';
import {runFinanceJobs} from '../server/f11/worker.js';
import {alertZalo} from '../server/zalo-delivery.js';
import {timingSafeEqual} from 'node:crypto';
import {googleRpc} from '../server/google-data.js';
import {zaloStockEnabled,sendZaloText} from '../server/zalo.js';
import {telegramCall} from '../server/telegram.js';
import {stockReportMarkup} from '../server/telegram-stock.js';

const json=(v,status=200)=>Response.json(v,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
const auth=(given,secret)=>{
 if(typeof secret!=='string'||secret.length<16||typeof given!=='string')return false;
 const a=Buffer.from(given),b=Buffer.from('Bearer '+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
};
function slotOf(request,now){
 const name=request.headers.get('ce-vssschedulename'),date=new Date(request.headers.get('ce-vssscheduledat')||'');
 if(name!=='qv-stock'||!Number.isFinite(+date)||date.getUTCSeconds()!==0||date.getUTCMilliseconds()!==0)return null;
 const delta=+now-+date;
 if(delta<0||delta>60*60000)return null;
 // Asia/Ho_Chi_Minh has UTC+07:00 and no daylight-saving adjustment.
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));
 if(!['00','30'].includes(parts.minute))return null;
 return {id:parts.year+parts.month+parts.day+'-'+parts.hour+(parts.minute==='00'?'':parts.minute),label:parts.hour+':'+parts.minute};
}
export async function handleStockReportSchedule(request,{env=process.env,now=new Date(),send=telegramCall,sendZalo=sendZaloText,alert=alertZalo,rpc=googleRpc}={}){
 if(request.method!=='GET')return json({status:'method_not_allowed'},405);
 if(!auth(request.headers.get('authorization'),env.CRON_SECRET))return json({status:'unauthorized'},401);
 if(request.headers.get('ce-vssschedulename')==='qv-finance11'){
  if(env.QV_FINANCE11!=='true')return json({status:'disabled'});
  const at=Date.parse(request.headers.get('ce-vssscheduledat'));
  if(!Number.isFinite(at)||at>+now||+now-at>3600000)return json({status:'invalid'},400);
  try{await runFinanceJobs(rpc,env,at,+now,send,sendZalo);
   if(env.VERCEL_ENV==='production'&&rpc===googleRpc){
    try{await (await import('../server/paid-kitchen.js')).dispatchKitchen(rpc,env)}catch{console.warn('QV_KITCHEN_RETRY')}
    const {processSlips}=await import('../server/slip-jobs.js');
    await processSlips(rpc,env);
   }
   return json({status:'ok'})}
  catch{return json({status:'failed'},503)}
 }
 const slot=slotOf(request,now);
 if(!slot)return json({status:'skipped'});
 if(rpc===googleRpc)scheduleChat(rpc,env);
 const ids={manager:String(env.TELEGRAM_MANAGER_CHAT_ID||''),group:String(env.TELEGRAM_GROUP_CHAT_ID||'')};
 if(!/^[1-9]\d{0,18}$/.test(ids.manager)||!/^-[1-9]\d{0,18}$/.test(ids.group)||!env.TELEGRAM_BOT_TOKEN)return json({status:'not_configured'},503);
 try{
  const {slots,targets}=await rpc({op:'schedule'});
  if(!slots.includes(slot.label))return json({status:'skipped'});
  const code=daily[slot.label];
  if(!code)return json({status:'skipped'});
  const db=await rpc({op:'f11_read'});
  const rule=configOf(db).reports[code];
  const weekday=new Date(+now+25200000).getUTCDay()||7;
  if(!rule.enabled||!rule.weekdays.includes(weekday))return json({status:'skipped'});
  if(zaloStockEnabled(env))ids.zalo=env.ZALO_REPORT_CHAT_ID;
  const keys={manager:'owner',group:'group',zalo:'stock-group'};
  for(const key of Object.keys(ids))if(!targets.includes(key)||!rule.targets.includes(keys[key]))delete ids[key];
  const settings=db.journal.findLast(e=>e.type==='reportConfig');
  const analyze=rule.ai&&settings?m=>advice(rpc,db,{id:code+'-'+slot.id,branch:settings.branch},env,m,configOf(db).thresholds).catch(()=>undefined):undefined;
  const {text}=await preview(rpc,db,{owner:true},code,+now,analyze);
  if(!Object.keys(ids).length)return json({status:'skipped'});
  const claim=await rpc({op:'stock_report_claim',slot:slot.id,targets:Object.keys(ids)});
  if(!Array.isArray(claim?.targets)||new Set(claim.targets).size!==claim.targets.length||claim.targets.some(t=>!Object.hasOwn(ids,t)))throw Error('REPORT_CLAIM');
  if(!claim.targets.length)return json({status:'duplicate',delivered:0});
  const states={};
  await Promise.all(claim.targets.map(async target=>{
   const markup=stockReportMarkup();
   if(target==='manager')markup.inline_keyboard.push(...receiptButtons(receipts(db,+now).pending,'tg:'+ids.manager));
   states[target]=await deliverReport(text,target,ids[target],env,send,sendZalo,markup);
  }));
  await rpc({op:'stock_report_finish',slot:slot.id,states});
  if(states.zalo&&states.zalo!=='sent')await alert(code+' '+slot.label,states.zalo,{env,send});
  const delivered=Object.values(states).filter(s=>s==='sent').length,failed=Object.values(states).filter(s=>s!=='sent').length;
  if(failed)console.warn('QV_STOCK_REPORT_DELIVERY_INCOMPLETE '+slot.id+' sent='+delivered+' failed='+failed);
  else console.log('QV_STOCK_REPORT_SENT '+slot.id+' count='+delivered+' report='+code);
  return json({status:failed?'partial_or_failed':'ok',delivered,failed},Object.values(states).includes('retry')?503:200);
 }catch{console.warn('QV_STOCK_REPORT_SCHEDULE_FAILED');return json({status:'failed'},503);}
}
export async function GET(request){return handleStockReportSchedule(request);}
