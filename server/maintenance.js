import {project} from './f11/ledger.js';
import {telegramCall} from './telegram.js';
import {financeSummary} from './finance.js';

// Daily private summary runs after a verified copy. Never post finances to either group.
export async function maintenance(rpc,env=process.env,send=telegramCall){
 const owner=String(env.TELEGRAM_MANAGER_CHAT_ID||'');
 const notify=async text=>{
  if(!/^[1-9]\d{0,18}$/.test(owner))return;
  await send('sendMessage',{chat_id:owner,text});
 };
 let copy;
 try{
  copy=await rpc({op:'backup'});
  if(copy?.verified!==true||!/^\d{4}-\d{2}-\d{2}$/.test(copy.day)||!Number.isFinite(Date.parse(copy.day)))throw Error('BACKUP_UNVERIFIED');
 }catch{
  await notify('⚠️ Chưa xác minh được bản sao dữ liệu. Kiểm tra Nhật ký.').catch(()=>{});
  throw Error('BACKUP_UNVERIFIED');
 }
 const db=env.QV_FINANCE11==='true'?await rpc({op:'f11_read'}):null;
 const ledger=db?.ledger||await rpc({op:'finance'});
 const {due,payable}=financeSummary(ledger);
 let outstanding=due,owed=payable;
 if(db){
  const list=db.branches.flatMap(b=>project(db,b.id).obligations);
  outstanding=list.filter(o=>['sale','receivable'].includes(o.type)).reduce((a,o)=>a+o.due,0)
   +ledger.sales.filter(o=>!db.branches.some(b=>b.id===o.branch)).reduce((a,o)=>a+Math.max(0,o.amount-o.paid),0);
  owed+=list.filter(o=>o.type==='bill').reduce((a,o)=>a+o.due,0);
 }
 const {reports}=await rpc({op:'ops_status'});
 const {slots,targets}=await rpc({op:'schedule'});
 const day=new Date(Date.parse(copy.day)-86400000).toISOString().slice(0,10).replaceAll('-','');
 const issues=[];
 for(const slot of slots){
  const key=day+'-'+(slot.endsWith(':00')?slot.slice(0,2):slot.replace(':',''));
  const r=reports.find(r=>r.slot===key);
  for(const t of targets)if(r?.states?.[t]!=='sent')issues.push(slot+' '+t);
 }
 if((outstanding||owed||issues.length)&&!copy.duplicate){
  const lines=[];
  if(outstanding||owed)lines.push('Phải thu '+outstanding.toLocaleString('vi-VN')+'đ · Phải trả '+owed.toLocaleString('vi-VN')+'đ','Mở /congno để kiểm tra.');
  if(issues.length)lines.push('Báo cáo hôm qua chưa xác nhận gửi: '+issues.join(', '));
  await notify(lines.join('\n'));
 }
 return {verified:true,issues:issues.length};
}
