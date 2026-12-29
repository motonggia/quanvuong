export const unknown='Chưa xác định';
export const symbols=Object.freeze({section:'■',line:'▪',done:'✓',difference:'×',up:'↑',down:'↓',normal:'🔵',confirmed:'🟢',warning:'🟡',critical:'🔴',unknown:'⚪'});
export function money(n){
 if(n==null)return unknown;
 if(!Number.isSafeInteger(n))throw Error('INVALID_VND');
 const digits=String(Math.abs(n)),k=digits.length>6?6:digits.length>3?3:0;
 const decimals=k?digits.slice(-k).replace(/0+$/,''):'';
 return (n<0?'-':'')+(k?digits.slice(0,-k):digits)+(decimals?','+decimals:'')+(k===6?'tr':k?'k':'đ');
}
export function stamp(at){
 const s=new Date(at+25200000).toISOString();
 return s.slice(0,10).split('-').reverse().join('/')+' | '+s.slice(11,16);
}
export function chunks(text,max=2000){
 const parts=[];
 for(const section of text.split('\n\n')){
  const blocks=section.length>max?section.split('\n'):[section];
  for(const [i,block] of blocks.entries()){
   if(block.length>max)throw Error('LINE_TOO_LONG');
   const joined=parts.at(-1)+(i?'\n':'\n\n')+block;
   if(parts.length&&joined.length<=max)parts[parts.length-1]=joined;
   else parts.push(block);
  }
 }
 return parts;
}

const catalog={"BC14":{"code":"BC14","name":"TÀI CHÍNH","sections":[["KINH DOANH","Doanh thu ({points} điểm): {sales}","▪ Đã thu: {paid}","▪ Phải thu: {due}"],["LỢI NHUẬN","Quán Vuông: {qvProfit}","▪ Bếp trung tâm: {kProfit}","▪ Bếp đầu tư ({ownCount} điểm): {ownProfit}","▪ Đối tác ({partnerCount} điểm): {partnerProfit}","▪ Toàn hệ thống: {profit}"],["ĐỐI SOÁT","▪ Phải nhận: {expected}","▪ Đã nhận: {sent}","!short Còn phải nhận: {short}"],["CẢNH BÁO","!loss {lossCount} điểm thua lỗ: {loss}","!short {shortCount} điểm chưa chuyển đủ: {short}","!pending {pendingCount} khoản chi chờ xác nhận: {pending}","!cashGap Chênh lệch tiền mặt: {cashGap}","!bankGap Chênh lệch ngân hàng: {bankGap}"],["PHÂN TÍCH AI","@analysis"]],"approved":true}};
const missing='⚪ '+unknown;
const clean=s=>String(s).replace(/[\r\n\t]+/g,' ').trim();
export function status(value,threshold){
 if(!Number.isFinite(value))return '⚪';
 if(value===0)return '🔵';
 if(!threshold)return '⚪';
 return value>=threshold.critical?'🔴':value>=threshold.warning?'🟡':'🔵';
}
export function render(code,m,at,thresholds={}){
 const spec=catalog[code];
 if(!spec||spec.code!==code)throw Error('UNKNOWN_REPORT');
 const line=s=>{
  if(s.startsWith('@'))return m[s.slice(1)]?.map(clean).join('\n')||missing;
  const key=s.match(/^!(\w+) /)?.[1];
  let absent=false;
  const body=s.replace(/^!\w+ /,'').replace(/\{(\w+)\}/g,(_,k)=>{
   if(m[k]==null){absent=true;return k==='trend'?'⚪':unknown}
   return typeof m[k]==='number'&&!['notClosed','negative','zero','cancelled','processing','pendingStock'].includes(k)?money(m[k]):clean(m[k]);
  }).replace(/Chưa xác định( điểm| đơn|%|\/đơn|\/điểm)/g,unknown);
  if(key)return (absent?'⚪':status(m[s.match(/\{((?:own|partner)Short)\}/ )?.[1]||key],thresholds[key]))+' '+body;
  return absent?body.replace(/^(?:▪|🟢|🔴|🟡|🔵) /u,'⚪ '):body;
 };
 return ['QUÁN VUÔNG | '+spec.name+'\n'+stamp(at),...spec.sections.map(([title,...lines],i)=>
  ['■ '+String(i+1).padStart(2,'0')+' | '+title+' ■',...lines.map(line)].join('\n')),'QUANVUONG.ONLINE'].join('\n\n');
}
import {googleRpc} from '../server/google-data.js';
import {telegramCall} from '../server/telegram.js';
import {sendZaloText,zaloStockEnabled} from '../server/zalo.js';
import {financeSummary} from '../server/finance.js';

// Legacy ledger contains confirmed orders and payments, but no branch settlements.
export function report(ledger,at){
 const day=new Date(at+25200000).toISOString().slice(0,10);
 const orders=ledger.sales.filter(x=>x.day===day);
 if(new Set(orders.map(x=>x.id)).size!==orders.length)throw Error('DUPLICATE_ORDER');
 for(const x of orders)if(!x.id||![x.paid,x.amount].every(Number.isSafeInteger)||x.paid<0||x.amount<x.paid)throw Error('INVALID_ORDER');
 const {revenue:sales,profit}=financeSummary(ledger,day);
 const paid=orders.reduce((s,x)=>s+x.paid,0),due=orders.reduce((s,x)=>s+x.amount-x.paid,0);
 if(!Number.isSafeInteger(sales)||sales!==paid+due)throw Error('INVALID_TOTAL');
 return render('BC14',{sales,paid,due,profit},at);
}
export async function once(env=process.env,rpc=googleRpc,tg=telegramCall,za=sendZaloText,at=Date.now()){
 if(env.VERCEL_ENV!=='production'||env.VERCEL_GIT_COMMIT_REF!=='codex/bc14-once-20261229'||at<1798558786000||at>1798562400000)return;
 if(!zaloStockEnabled(env)||!env.TELEGRAM_BOT_TOKEN||!/^\d+$/.test(env.TELEGRAM_MANAGER_CHAT_ID))throw Error('CHANNEL_CONFIG');
 const text=report(await rpc({op:'finance'}),at);
 if(text.length>2000)throw Error('TOO_LONG');
 // HH00 never collides with stock, which emits HH or HH30.
 const slot='20261229-2200';
 const {targets}=await rpc({op:'stock_report_claim',slot,targets:['manager','zalo']});
 if(!targets.length){console.log('BC14 already claimed');return}
 const states={};
 for(const t of targets){
  if(!['manager','zalo'].includes(t))throw Error('INVALID_TARGET');
  try{
   const ok=t==='manager'?(await tg('sendMessage',{chat_id:env.TELEGRAM_MANAGER_CHAT_ID,text}))?.message_id:await za(text,{env})==='sent';
   states[t]=ok?'sent':'unknown';
  }catch{states[t]='unknown'}
  console.log('BC14',t,states[t]);
 }
 await rpc({op:'stock_report_finish',slot,states});
 if(Object.values(states).some(s=>s!=='sent'))throw Error('DELIVERY_UNCERTAIN');
}
