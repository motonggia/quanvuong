import {runFinanceJobs} from '../server/f11/worker.js';
import {alertZalo,retryZalo} from '../server/zalo-delivery.js';
import {timingSafeEqual} from 'node:crypto';
import {googleRpc} from '../server/google-data.js';
import {zaloStockEnabled,sendZaloText} from '../server/zalo.js';
import {telegramCall} from '../server/telegram.js';
import {loadCurrentStock,formatStockReport,stockReportMarkup} from '../server/telegram-stock.js';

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
export async function handleStockReportSchedule(request,{env=process.env,now=new Date(),loadStock=loadCurrentStock,send=telegramCall,sendZalo=sendZaloText,alert=alertZalo,rpc=googleRpc}={}){
 if(request.method!=='GET')return json({status:'method_not_allowed'},405);
 if(!auth(request.headers.get('authorization'),env.CRON_SECRET))return json({status:'unauthorized'},401);
 if(request.headers.get('ce-vssschedulename')==='qv-finance11'){
  if(env.QV_FINANCE11!=='true')return json({status:'disabled'});
  const at=Date.parse(request.headers.get('ce-vssscheduledat'));
  if(!Number.isFinite(at)||at>+now||+now-at>3600000)return json({status:'invalid'},400);
  try{await runFinanceJobs(rpc,env,at,+now,send,sendZalo);return json({status:'ok'})}
  catch{return json({status:'failed'},503)}
 }
 const slot=slotOf(request,now);
 if(!slot)return json({status:'skipped'});
 const ids={manager:String(env.TELEGRAM_MANAGER_CHAT_ID||''),group:String(env.TELEGRAM_GROUP_CHAT_ID||'')};
 if(!/^[1-9]\d{0,18}$/.test(ids.manager)||!/^-[1-9]\d{0,18}$/.test(ids.group)||!env.TELEGRAM_BOT_TOKEN)return json({status:'not_configured'},503);
 try{
  const {slots,targets}=await rpc({op:'schedule'});
  if(!slots.includes(slot.label))return json({status:'skipped'});
  // Fetch current stock before reserving either delivery. No stock mutations here.
  const stock=await loadStock();
  if(Array.isArray(stock)&&!stock.length)return json({status:'skipped',reason:'empty_stock'});
  const text=formatStockReport(stock,now,{slot:slot.label});
  const zalo=zaloStockEnabled(env);
  let zaloText=null;
  if(zalo){try{zaloText=formatStockReport(stock,now,{slot:slot.label,plain:true})}catch{console.warn('QV_ZALO_REPORT_FORMAT_FAILED')}}
  if(zalo)ids.zalo=env.ZALO_REPORT_CHAT_ID;
  for(const key of Object.keys(ids))if(!targets.includes(key))delete ids[key];
  if(!Object.keys(ids).length)return json({status:'skipped'});
  const claim=await rpc({op:'stock_report_claim',slot:slot.id,targets:Object.keys(ids)});
  if(!Array.isArray(claim?.targets)||new Set(claim.targets).size!==claim.targets.length||claim.targets.some(t=>!Object.hasOwn(ids,t)))throw Error('REPORT_CLAIM');
  if(!claim.targets.length)return json({status:'duplicate',delivered:0});
  const states={};
  await Promise.all(claim.targets.map(async target=>{
   try{
    if(target==='zalo'){states[target]=zaloText?await retryZalo(()=>sendZalo(zaloText,{env})):'failed';return;}
    const r=await send('sendMessage',{chat_id:ids[target],text,parse_mode:'HTML',reply_markup:stockReportMarkup()});
    states[target]=r?.message_id?'sent':'unknown';
   }catch(e){
    // An explicit HTTP 429 or server rejection can be retried; ambiguous network errors
    // may already have delivered a message, so never resend automatically in that case.
    const code=String(e?.message||'');
    states[target]=code==='TELEGRAM_HTTP_429'?'retry':/^TELEGRAM_HTTP_4\d\d$/.test(code)?'failed':'unknown';
   }
  }));
  await rpc({op:'stock_report_finish',slot:slot.id,states});
  if(states.zalo&&states.zalo!=='sent')await alert('Tồn kho '+slot.label,states.zalo,{env,send});
  const delivered=Object.values(states).filter(s=>s==='sent').length,failed=Object.values(states).filter(s=>s!=='sent').length;
  if(failed)console.warn('QV_STOCK_REPORT_DELIVERY_INCOMPLETE '+slot.id+' sent='+delivered+' failed='+failed);
  else console.log('QV_STOCK_REPORT_SENT '+slot.id+' count='+delivered);
  return json({status:failed?'partial_or_failed':'ok',delivered,failed},Object.values(states).includes('retry')?503:200);
 }catch{console.warn('QV_STOCK_REPORT_SCHEDULE_FAILED');return json({status:'failed'},503);}
}
export async function GET(request){return handleStockReportSchedule(request);}
