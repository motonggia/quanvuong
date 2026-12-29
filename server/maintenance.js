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
 const {due,payable}=env.QV_FINANCE11==='true'?{due:0,payable:0}:financeSummary(await rpc({op:'finance'}));
 const {reports}=await rpc({op:'ops_status'});
 const {slots,targets}=await rpc({op:'schedule'});
 const day=new Date(Date.parse(copy.day)-86400000).toISOString().slice(0,10).replaceAll('-','');
 const issues=[];
 for(const slot of slots){
  const key=day+'-'+(slot.endsWith(':00')?slot.slice(0,2):slot.replace(':',''));
  const r=reports.find(r=>r.slot===key);
  for(const t of targets)if(r?.states?.[t]!=='sent')issues.push(slot+' '+t);
 }
 if((due||payable||issues.length)&&!copy.duplicate){
  const lines=[];
  if(due||payable)lines.push('Phải thu '+due.toLocaleString('vi-VN')+'đ · Phải trả '+payable.toLocaleString('vi-VN')+'đ','Mở /congno để kiểm tra.');
  if(issues.length)lines.push('Báo cáo hôm qua chưa xác nhận gửi: '+issues.join(', '));
  await notify(lines.join('\n'));
 }
 return {verified:true,issues:issues.length};
}
