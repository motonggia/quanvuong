import {createHash} from 'node:crypto';
import {token20} from './photo20.js';
import {money} from '../reports/format.js';
import {project} from './ledger.js';
import {fundName} from './fund-labels.js';
import {parseTopup} from './topup-core.js';
import {finance11} from './service.js';
import {googleRpc} from '../google-data.js';

const names={edit:'Sửa số tiền',reverse:'Hoàn sổ',cancel:'Hủy phiếu'};
const btn=(text,op,id)=>({text,callback_data:'mg:'+op+':'+id});
export const manageRows=(id,photo=false)=>[[btn('Xem phiếu','view',id),btn('Gửi lại ảnh phiếu','resend',id),...(photo?[btn('Xem chứng từ','proof',id)]:[])],[...Object.entries(names).map(([op,name])=>btn(name,op,id))]];
export async function manage20({m,callback,chatId,env,send,rpc=googleRpc}){
 const cb=callback?.data?.match(/^mg:([a-z]+):([\w-]{14,36})$/);
 const parent=m?.reply_to_message;
 const form=parent?.from?.is_bot&&String(parent.from.id)===env.TELEGRAM_BOT_TOKEN.split(':')[0]&&parent.text?.match(/#QVM ([\w-]{14})$/);
 if(!(cb||form)||chatId!==String(env.TELEGRAM_MANAGER_CHAT_ID))return false;
 const actor='tg:'+chatId;
 const say=async(text,rows=[],force=false)=>{
  await send('sendMessage',{chat_id:chatId,text,reply_markup:force?{force_reply:true}:{inline_keyboard:rows}});
  return true;
 };
 const stale=()=>say('Phiếu đã đổi hoặc hết hạn. Kiểm tra /quytien trước khi thao tác lại.');
 try{
  if(cb)await send('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{});
  const op=cb?.[1],key=form?form[1]:['yes','no'].includes(op)?cb[2]:token20(env,'manage:'+callback.id);
  const state=data=>rpc({op:'tg_book_state',actor,key,...data});
  const s=await state({read:true});
  if(form&&s?.step!==1||['yes','no'].includes(op)&&s?.step!==2)return stale();
  const db=await rpc({op:'f11_read'});
  const e=db.journal.find(x=>x.id===(s?.ref||cb?.[2])&&(['capital','transfer','income','expense','purchase'].includes(x.type)||x.type==='payment'&&x.intake20&&!x.operation));
  if(!e)return stale();
  const last=db.journal.findLast(x=>x.type==='adjust'&&x.ref===e.id||x.type==='payment'&&x.adjustRef===e.id);
  const old=last?last.newAmount||0:e.amount;
  const version=last?.id||e.id;
  const title=(e.note||e.type)+' · '+money(old)+'\n'+(e.bankRef||'')+' · '+e.day;
  if(op==='proof'&&e.photo20){
   const method=e.photo20.document?'sendDocument':'sendPhoto';
   await send(method,{chat_id:chatId,[e.photo20.document?'document':'photo']:e.photo20.fileId});
   return true;
  }
  if(op==='view')return say(title+(last?'\n'+last.note:'')+(old?'':'\nĐã hoàn hoặc hủy.'),old?manageRows(e.id,e.photo20):[]);
  if(op==='resend'){
   const claim=db.journal.find(x=>x.type==='slipClaim'&&x.slip===e.id);
   if(!claim)return say('Chưa có ảnh phiếu lưu trữ.');
   const {resendSlip}=await import('../slip-jobs.js');
   return say(await resendSlip(rpc,claim.fileId,env)==='sent'?'Đã gửi lại ảnh phiếu gốc.':'Chưa xác minh gửi lại ảnh.');
  }
  if(!old||s&&s.version!==version)return stale();
  if(Object.hasOwn(names,op)){
   await state({expected:0,next:{ref:e.id,version,op,step:1}});
   return say(title+'\n'+names[op]+' · Trả lời bằng '+(op==='edit'?'Số tiền mới | Lý do':'lý do')+'\n#QVM '+key,[],true);
  }
  if(form){
   const [raw,...rest]=(m.text||'').split('|');
   const edit=s.op==='edit',value=edit?parseTopup(raw+' | OK')?.value:0;
   const reason=(edit?rest.join('|'):m.text||'').trim();
   if(value==null||value===old||!reason||reason.length>180||/[<>\r\n]/.test(reason))return say('Kiểm tra số tiền và lý do rồi trả lời lại yêu cầu.');
   const delta=old-value;
   const lines=project(db,e.branch).funds.filter(f=>[e.from,e.to].includes(f.id)).map(f=>{
    const after=f.balance+(e.from===f.id?delta:-delta);
    return (after<0?'🔴 ':'▪ ')+fundName(f,env)+' · '+money(f.balance)+' → '+money(after);
   });
   await state({expected:1,next:{...s,step:2,value,reason,revision:db.revision}});
   return say([title,names[s.op]+' → '+money(value),reason,...lines,'Chỉ điều chỉnh sổ. Không chuyển tiền ngân hàng.'].join('\n'),[[btn('Đúng · Xác nhận','yes',key),btn('Sai · Bỏ thay đổi','no',key)]]);
  }
  if(!['yes','no'].includes(op))return stale();
  await state({expected:2,next:{step:3}});
  if(op==='no')return say('Đã bỏ thay đổi.',manageRows(e.id,e.photo20));
  const id=createHash('sha256').update(key).digest('hex').slice(0,32);
  await finance11(rpc,{owner:true,id:actor},'telegram',{id,...(e.type==='payment'?{type:'payment',adjustRef:e.id}:{type:'adjust'}),operation:s.op,branch:e.branch,ref:e.id,version,amount:old,newAmount:s.value,note:names[s.op]+' · '+s.reason,confirmed:true,revision:s.revision},true);
  return say('Đã điều chỉnh sổ · '+money(old)+' → '+money(s.value),s.value?manageRows(e.id,e.photo20):[]);
 }catch(err){return err.message==='DAY_CLOSED'?say('Ngày đã chốt. Không điều chỉnh.'):stale()}
}
