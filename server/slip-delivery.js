import {externalSlip} from './slip-summary.js';
import {telegramCall} from './telegram.js';

const changesFund=new Set(['fund','capital','income','expense','purchase','payment','remit','accept','transfer','adjust','orderEdit','orderCancel']);
export function markSlip(event){
 return {...event,slipVersion:1,...(changesFund.has(event.type)?{dispatchVersion:18}:{})};
}
export function groupCopy(original,event){
 if(original.kind==='CB'&&event.compensation)return {...original,external:true,caption:original.title+' · '+original.code+' · 0đ'};
 if(['PT','PC'].includes(original.kind))return externalSlip(original,event);
 const {code,kind,title,at,status}=original;
 if(['DCT','HDH','DC'].includes(kind)){
  const originalCode=event.originalCode||event.orderCode||event.wireCode;
  const label=({cancel:'Đã hủy',reverse:'Đã hoàn',edit:'Đã sửa'})[event.operation]||status;
  const entries=original.entries.filter(([k])=>k==='Cơ sở');
  return {code,kind,title,at,status:label,entries,external:true,caption:[title,code,originalCode,label].filter(Boolean).join(' · ')};
 }
 const branch=original.entries.find(([key])=>key==='Cơ sở')?.[1]||'Chưa xác định';
 return {code,kind,title,at,status,external:true,entries:[['Cơ sở',branch]],
  caption:['QUÁN VUÔNG','■ '+title.toUpperCase()+' ■','▪ '+code,'▪ '+branch,'▪ '+at,'🟢 '+status,'','QUANVUONG.ONLINE'].join('\n')};
}
export async function attempt(send,wait){
 const history=[];
 for(let n=0;n<2;n++){
  let state;
  try{state=await send()}catch{state='unknown'}
  history.push(state);
  if(n||!['retry','failed'].includes(state))break;
  await wait(2500);
 }
 return history;
}
const names={owner:'Telegram riêng',group:'Nhóm Telegram',zalo:'Nhóm Zalo'};
export async function warnOwner(code,states,env,request){
 const bad=Object.entries(states).filter(([,v])=>v!=='sent');
 if(!bad.length)return;
 const text=['🔴 QUÁN VUÔNG · '+code,...bad.map(([k,v])=>names[k]+' · '+(v==='unknown'?'Chưa xác minh được kết quả gửi':'Gửi ảnh chưa thành công')),'Kiểm tra tin đã nhận trước khi gửi lại. Không ghi sổ lần nữa.'].join('\n');
 try{
  const result=await telegramCall('sendMessage',{chat_id:env.TELEGRAM_MANAGER_CHAT_ID,text},{token:env.TELEGRAM_BOT_TOKEN,request});
  return result?.message_id?'sent':'unknown';
 }catch{return 'unknown'}
}
