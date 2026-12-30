import {fundName} from './f11/fund-labels.js';
import {createHmac} from 'node:crypto';
import {download} from './vouchers.js';
import {recognize} from './expense-album.js';
import {project} from './f11/ledger.js';
import {googleRpc} from './google-data.js';

const money=n=>n.toLocaleString('vi-VN')+'đ';
const command=/^\/sodu(?:@QuanVuongKhoOrderBot)?$/i;
const photo=m=>m?.photo?.at(-1)||(/^image\/(jpeg|png|webp)$/.test(m?.document?.mime_type)?m.document:null);
const parse=s=>{
 const v=s.trim().replace(/^(?:vnd|đ|₫)\s*/i,'').replace(/\s*(?:vnd|đ|₫)$/i,'').replace(/[.,]00$/,'');
 if(!/^-?(?:\d{1,15}|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)$/.test(v))return null;
 const n=Number(v.replace(/[.,]/g,''));
 return Number.isSafeInteger(n)?n:null;
};
export function balanceValue(text){
 const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const values=new Set();
 for(const [i,line] of lines.entries()){
  const label=line.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  if(!/^(?:so du(?: kha dung| hien tai| tai khoan| cuoi ky)?|available balance|current balance|balance)(?:\s|:|$)/.test(label))continue;
  const rest=line.replace(/^(?:s[oố] d[uư](?: kh[aả] d[uụ]ng| hi[eệ]n t[aạ]i| t[aà]i kho[aả]n| cu[oố]i k[yỳ])?|(?:available |current )?balance)\s*:?\s*/i,'');
  const n=parse(rest||lines[i+1]||'');
  if(n===null)return null;
  values.add(n);
 }
 return values.size===1?[...values][0]:null;
}
export async function groupBalance({m,callback,chatId,env,send,rpc=googleRpc,read=download,ocr=recognize}){
 const sign=s=>createHmac('sha256',env.TELEGRAM_WEBHOOK_SECRET).update(chatId+'|'+env.TELEGRAM_MANAGER_CHAT_ID+'|'+s).digest('base64url').slice(0,14);
 const btn=(text,cmd)=>({text,callback_data:'sb:'+cmd+':'+sign(cmd)});
 const say=(text,rows=[],target=m?.message_id)=>send('sendMessage',{chat_id:chatId,text,reply_markup:{inline_keyboard:rows},...(target?{reply_parameters:{message_id:target,allow_sending_without_reply:true}}:{})});
 const previousGuide='Chọn Trả lời trên ảnh số dư của bạn và gửi /sodu@QuanVuongKhoOrderBot. Chỉ đối chiếu, không ghi sổ.';
 const header='ĐỐI CHIẾU SỐ DƯ';
 const guide=header+'\nTrả lời trực tiếp tin này bằng ảnh số dư hoặc số tiền theo đồng. Chỉ đối chiếu, không ghi sổ.';
 const parent=m?.reply_to_message?.text;
 const manual=m?.reply_to_message?.from?.is_bot&&String(m.reply_to_message.from.id)===env.TELEGRAM_BOT_TOKEN?.split(':')[0]&&(parent===previousGuide||parent?.startsWith(header));
 const requested=command.test(m?.text?.trim())||command.test(m?.caption?.trim())||/^số dư$/i.test(m?.caption?.trim());
 let value,selected,original;
 if(callback?.data?.startsWith('sb:')){
  await send('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{});
  const [,cmd,signature]=callback.data.split(':');
  if(!cmd||signature!==sign(cmd)||Math.abs(Date.now()/1000-callback.message.date)>3600)return say(guide);
  if(cmd.startsWith('read.')){
   original=callback.message.reply_to_message;
   if(!original||cmd!=='read.'+original.message_id)return say(guide);
  }else{
   const [raw,key]=cmd.split('.');
   value=parse(raw);selected=key;
   if(value===null||!selected)return say(guide);
  }
 }else if(manual&&photo(m))original=m;
 else if(requested)original=photo(m)?m:m.reply_to_message;
 else if(manual&&m.text)value=parse(m.text);
 else if(photo(m)&&!m.media_group_id&&!m.caption){
  await say('Đã nhận ảnh. Nếu đây là ảnh số dư, chọn nút bên dưới để đọc và hiển thị trong nhóm.',[[btn('Đọc số dư','read.'+m.message_id)]]);
  return true;
 }else return false;
 if(original||requested){
  if(!photo(original)||String(original.from?.id)!==String(env.TELEGRAM_MANAGER_CHAT_ID)||String(original.chat?.id)!==chatId||original.sender_chat){
   const issue=!original?'Lệnh chưa kèm ảnh.':!photo(original)?'Tin được trả lời không có ảnh JPG, PNG hoặc WebP đọc được.':'Không xác minh được ảnh của chủ quán trong nhóm này.';
   console.log('QV_BALANCE_INPUT_REQUIRED',!original?'ABSENT':!photo(original)?'FORMAT':'SOURCE');
   await send('sendMessage',{chat_id:chatId,text:guide+'\n'+issue,reply_parameters:{message_id:m?.message_id||callback.message.message_id,allow_sending_without_reply:true},reply_markup:{force_reply:true,selective:true,input_field_placeholder:'Ảnh hoặc số tiền theo đồng'}});
   return true;
  }
  console.log('QV_BALANCE_PHOTO_RECEIVED');
  try{[value]=await ocr([await read(photo(original),send,env)],balanceValue)}catch{value=null}
 }
 if(!Number.isSafeInteger(value)){
  await say(header+'\n🟡 Chưa đọc rõ. Trả lời tin này bằng số dư theo đồng, chỉ nhập số.');return true;
 }
 console.log('QV_BALANCE_READ_LEDGER');
 const db=await rpc({op:'f11_read'});
 const banks=db.branches.filter(b=>b.active).flatMap(b=>project(db,b.id).funds.filter(f=>f.kind==='bank').map(f=>({
  name:b.name+' · '+fundName(f,env),balance:f.balance,key:sign(JSON.stringify([b.id,f.id]))
 })));
 const preview=header+'\nSố dư cần kiểm tra: '+money(value);
 if(!selected){
  await say(preview+(banks.length?'\nChọn tài khoản để xác nhận đối chiếu. Nếu sai, trả lời tin này bằng số đúng.':'\nChưa có tài khoản ngân hàng trong sổ. Chưa thể đối chiếu.'),
   banks.map(f=>[btn('Xác nhận · '+f.name.slice(0,50),value+'.'+f.key)]));
  return true;
 }
 const bank=banks.find(f=>f.key===selected);
 if(!bank){await say('Tài khoản đã thay đổi. '+guide);return true}
 const diff=BigInt(value)-BigInt(bank.balance);
 const status=diff===0n?'Khớp số dư':'🔴 Thực tế '+(diff>0n?'cao hơn':'thấp hơn')+' sổ '+money(diff>0n?diff:-diff);
 await send('editMessageText',{chat_id:chatId,message_id:callback.message.message_id,text:preview+'\n'+bank.name+'\nSổ hiện tại: '+money(bank.balance)+'\n'+status+'\nKhông thay đổi sổ.',reply_markup:{inline_keyboard:[]}});
 return true;
}
