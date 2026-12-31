import {issueWire,bankEntry,wireEnabled} from './transfer-first.js';
import {similar,warning as reviewText} from './bank-review.js';
import {manageRows,manage20} from './manage20.js';
import {createHash,createHmac} from 'node:crypto';
import {finance11} from './service.js';
import {project} from './ledger.js';
import {role,parseTopup} from './topup-core.js';
import {token20} from './photo20.js';
import {suffix,fundName} from './fund-labels.js';
import {money} from '../reports/format.js';
import {googleRpc} from '../google-data.js';

const key=(...v)=>createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,32);
const button=(text,op,id='')=>({text,callback_data:'nq:'+op+':'+id});
export const topupButton=branch=>button('Nạp tiền','branch',key(branch));
const errors={BANK_CONFLICT:'Mã chuyển khoản đã được dùng. Kiểm tra sổ, không nhập lại.',DAY_CLOSED:'Ngày đã chốt.',BALANCE_CHANGED:'Số dư đã thay đổi. Mở lại /napquy để xem số mới.',STALE_TOPUP:'Phiếu đã xử lý hoặc hết hạn. Xem /quytien trước khi nhập lại.',SECOND_REQUIRED:'Dùng nút xác nhận lần hai trong tin cảnh báo.',VERSION_CONFLICT:'Sổ đã thay đổi. Kiểm tra /quytien trước khi tiếp tục.'};
export async function topupBot({m,callback,chatId,env,send,rpc=googleRpc}){
 if(chatId!==String(env.TELEGRAM_MANAGER_CHAT_ID))return false;
 if(await manage20({m,callback,chatId,env,send,rpc}))return true;
 const start=/^\/napquy(?:@QuanVuongKhoOrderBot)?$/i.test(m?.text?.trim()||'');
 const cb=callback?.data?.match(/^nq:([a-z]+):([a-f0-9]{32})?$/);
 const parent=m?.reply_to_message;
 const prompt=parent?.from?.is_bot&&String(parent.from.id)===env.TELEGRAM_BOT_TOKEN.split(':')[0]&&parent.text?.match(/#QVN ([a-f0-9]{32}) (\d{13}) ([\w-]+)$/);
 const pic=callback?.data?.match(/^pic:([\w-]{14})(?::(\d+):(\w+))?$/);
 const form=parent?.from?.is_bot&&String(parent.from.id)===env.TELEGRAM_BOT_TOKEN.split(':')[0]&&parent.text?.match(/#QVP ([\w-]{14}):(\d+):([\w-]{14})$/);
 const purpose=parent?.from?.is_bot&&String(parent.from.id)===env.TELEGRAM_BOT_TOKEN.split(':')[0]&&parent.text?.match(/#QVLY ([\w-]{14})$/);
 if(!purpose&&!pic&&!form&&!start&&!cb&&!prompt)return false;
 const say=async(text,rows=[],force=false)=>{
  await send('sendMessage',{chat_id:chatId,text,reply_markup:force?{force_reply:true}:{inline_keyboard:rows}});
  return true;
 };
 const expired=()=>say('Lựa chọn không còn hiệu lực. Mở lại /napquy.');
 const sign=(id,t)=>createHmac('sha256',env.TELEGRAM_WEBHOOK_SECRET).update(chatId+'|'+id+'|'+t).digest('base64url').slice(0,18);
 try{
  if(cb)await send('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{});
  const db=await rpc({op:'f11_read'});
  const branches=db.branches.filter(b=>b.active);
  const op=cb?.[1],id=cb?.[2];
  const options=branches.flatMap(b=>{
   const {funds}=project(db,b.id);
   return funds.filter(f=>role(f)==='CHI').map(to=>({b,to,id:key(b.id,to.id),sources:funds.filter(f=>role(f)==='THU')}));
  });
  const label=f=>fundName(f,env);
  const pick=o=>say('■ NẠP TIỀN ■\n'+o.b.name+' · '+label(o.to)+' · '+money(o.to.balance)+'\nChọn nguồn tiền đã chuyển thủ công.',[[button('Chủ quán bổ sung quỹ','personal',o.id)],[button('Chuyển THU → CHI','bank',o.id)]]);
  if(start||op==='branch'){
   const list=options.filter(o=>start||key(o.b.id)===id);
   if(!list.length)return say('Chưa xác định được tài khoản CHI tại cơ sở này. Kiểm tra /quytien. Không ghi sổ.');
   if(list.length===1)return pick(list[0]);
   return say('Chọn quỹ CHI nhận tiền.',list.map(o=>[button(o.b.name+' · '+label(o.to),'select',o.id)]));
  }
  const selected=options.find(o=>o.id===id);
  if(op==='select')return selected?pick(selected):expired();
  const choices=options.flatMap(o=>[null,...o.sources].map(from=>({...o,from,token:key(o.id,from?.id||'')})));
  const ask=choice=>{
   const at=Date.now(),t=choice.token;
   return say(choice.b.name+' · '+(choice.from?label(choice.from):'Tiền cá nhân')+' → '+label(choice.to)+'\nTrả lời tin này theo mẫu\nSố tiền (đủ để tiếp tục) hoặc Số tiền | Mã chuyển khoản | Nội dung\nDùng số đồng, k hoặc tr. Chỉ nhập tiền đã chuyển thành công.\n#QVN '+t+' '+at+' '+sign(t,at),[],true);
  };
  if(op==='bank'||op==='personal'){
   if(!selected)return expired();
   if(op==='bank'&&!selected.sources.length)return say('Chưa có tài khoản THU cùng cơ sở. Không ghi thành tiền cá nhân. Chỉ mở quỹ THU với số dư trước khi chuyển.',[[{text:'Số dư đầu kỳ',callback_data:'book:dauky'}]]);
   if(op==='bank'&&selected.sources.length>1)return say('Chọn nguồn THU.',choices.filter(c=>c.id===id&&c.from).map(c=>[button(label(c.from),'source',c.token)]));
   return ask(choices.find(c=>c.id===id&&!!c.from===(op==='bank')));
  }
  if(op==='source'){
   const c=choices.find(c=>c.token===id&&c.from);
   return c?ask(c):expired();
  }
  const write=(branch,type,data,uid)=>finance11(rpc,{owner:true,id:'tg:'+chatId},'telegram',{branch,type,id:uid,revision:db.revision,confirmed:true,...data},true);
  const preview=(o,d,w,accepted=false)=>{
   const near=similar(db,{branch:o.b.id,amount:d.value,reference:d.reference,from:o.from?.id,to:o.to.id});
   if(near&&!w&&!accepted)return say(reviewText(near,d.value),[[button('Đã ghi rồi','cancel',d.id),button('Giao dịch khác','different',d.id)]]);

   const text=['■ NẠP TIỀN · '+o.b.name+' ■','▪ '+(o.from?'Chuyển THU → CHI':'Chủ quán bổ sung quỹ'),'▪ Số tiền · '+money(d.value)];if(d.reference)text.push('▪ Mã chuyển khoản · '+d.reference);
   if(d.photo20)text.push('▪ Giờ trên ảnh · '+(d.photo20.stamp||'Chưa xác định'),'▪ Ghi sổ theo ngày hiện tại. Xác nhận đã nhận tiền và đúng ngày.');
   if(d.memo)text.push('▪ '+d.memo);
   if(o.from)text.push('▪ '+label(o.from)+' · '+money(d.beforeFrom)+' → '+money(d.beforeFrom-d.value));
   text.push('▪ '+label(o.to)+' · '+money(d.beforeTo)+' → '+money(d.beforeTo+d.value));
   if(d.shortfall)text.push('🔴 Thiếu '+money(d.shortfall)+' ở THU. Ghi sổ sẽ làm số dư âm.');
   text.push('🟡 Chưa ghi sổ · Hiệu lực 10 phút');
   return say(text.join('\n'),[[button(w?'Xác nhận lần hai':wireEnabled(env)?'Đúng · Duyệt phiếu':d.photo20?'Đúng · Xác nhận ghi sổ':'Xác nhận ghi sổ · Đúng',w?'again':'confirm',w||d.id),button('Hủy','cancel',d.id)],...(wireEnabled(env)&&!o.from&&!d.photo20?[[button('Không có số tài khoản','plain',d.id)]]:[]),[button('Sai · Sửa','edit',d.id),button('Chọn lại nguồn','redo',d.id)]]);
  };
  if(pic||form){
   const k=(pic||form)[1],step=Number((pic||form)[2]||1);
   const state=data=>rpc({op:'tg_book_state',actor:'tg:'+chatId,key:k,...data});
   const r=await state({read:true});
   if(!r||r.step!==step||r.done||form&&token20(env,k+':'+step)!==form[3])return expired();
   const advance=patch=>state({expected:step,next:{...r,...patch,step:step+1}});
   const list=choices.filter(c=>!r.tail||suffix(c.to,env)===r.tail);
   if(!list.length)return say('Chưa có quỹ CHI phù hợp. Không ghi sổ.');
   if(pic&&!pic[3]){
    await advance({});
    return say('Chọn đúng nguồn tiền. Nếu chuyển nội bộ mà chưa có quỹ THU, không chọn tiền cá nhân.',list.map(c=>[{text:c.b.name+' · '+(c.from?label(c.from):'Chủ quán bổ sung quỹ')+' → '+label(c.to),callback_data:'pic:'+k+':'+(step+1)+':'+c.token}]));
   }
   const c=list.find(x=>x.token===(form?r.choice:pic[3]));
   if(!c)return expired();
   const input=parseTopup(form?m.text||'':(r.value||'')+' | '+(r.reference||''),true);
   if(!input||!form&&!r.tail){
    await advance({choice:c.token});
    const code=k+':'+(step+1);
    return say('Kiểm tra tài khoản nhận '+label(c.to)+'. Trả lời bằng Số tiền (đủ để tiếp tục) hoặc Số tiền | Mã chuyển khoản | Nội dung\n#QVP '+code+':'+token20(env,code),[],true);
   }
   await advance({done:true});
   const uid=key('photo20',k,step);
   const data={...input,photo20:r.photo20,destination:c.to.id,origin:c.from?.id||null};
   await write(c.b.id,'topupDraft',data,uid);
   return preview(c,{...data,id:uid,beforeTo:c.to.balance,beforeFrom:c.from?.balance,shortfall:c.from?Math.max(0,input.value-c.from.balance):0});
  }
  if(purpose){
   const state=extra=>rpc({op:'tg_book_state',actor:'tg:'+chatId,key:purpose[1],...extra});
   const s=await state({read:true}),memo=m.text?.trim();
   if(s?.step!==1||s.stage!=='purpose')return expired();
   if(!memo||memo.length>90||/[<>\r\n]|\d{8}/.test(memo))return say('Trả lời lại bằng lý do nạp quỹ ngắn, không chứa số tài khoản.');
   const choice=choices.find(c=>c.token===s.token&&!c.from);
   if(!choice)return expired();
   await state({expected:1,next:{step:2}});
   if(/^hủy$/i.test(memo))return say('Đã hủy. Chưa ghi sổ.');
   const data={...s.input,memo,origin:null,destination:choice.to.id};
   await write(choice.b.id,'topupDraft',data,s.uid);
   return preview(choice,{...data,id:s.uid,beforeTo:choice.to.balance,shortfall:0});
  }
  if(prompt){
   const [,token,at,signature]=prompt;
   const choice=choices.find(c=>c.token===token);
   if(!choice||sign(token,at)!==signature||Math.abs(Date.now()-Number(at))>600000)return expired();
   const input=parseTopup(m.text||'',true);
   if(!input)return say('Kiểm tra số tiền và mã chuyển khoản. Trả lời lại tin yêu cầu theo mẫu Số tiền | Mã chuyển khoản | Nội dung.');
   const uid=key('topup',chatId,m.message_id);
   if(wireEnabled(env)&&!choice.from&&!input.memo){
    const k=token20(env,'purpose:'+uid);
    await rpc({op:'tg_book_state',actor:'tg:'+chatId,key:k,expected:0,next:{stage:'purpose',step:1,input,uid,token}});
    return say('Nhập lý do nạp quỹ hoặc gõ Hủy.\n#QVLY '+k,[],true);
   }
   const result=await write(choice.b.id,'topupDraft',{...input,destination:choice.to.id,origin:choice.from?.id||null},uid);
   if(result.duplicate)return say('Đã tiếp nhận phiếu này. Kiểm tra /quytien trước khi thực hiện lại.');
   return preview(choice,{...input,id:uid,beforeTo:choice.to.balance,beforeFrom:choice.from?.balance,shortfall:choice.from?Math.max(0,input.value-choice.from.balance):0});
  }
  const warning=op==='again'&&db.journal.find(r=>r.type==='topupWarning'&&r.id===id);
  const d=db.journal.find(r=>r.type==='topupDraft'&&r.id===(warning?warning.topupId:id));
  if(!d||!['plain','plainyes','confirm','again','cancel','edit','redo','different'].includes(op))return expired();
  const choice=choices.find(c=>c.b.id===d.branch&&c.to.id===d.destination&&(c.from?.id||null)===d.origin);
  if(!choice)return expired();
  if(db.journal.some(x=>x.type==='wireRequest'&&x.plan.topupId===d.id))return say('Phiếu đã lập. Kiểm tra /phieucho hoặc /quytien.');
  if(op==='plain'||op==='plainyes'){
   if(!wireEnabled(env)||d.origin||d.photo20||d.actor!=='tg:'+chatId)return expired();
   if(op==='plain')return say([label(choice.to),money(d.value),d.memo,'Không có số tài khoản · QR chỉ chứa nội dung CK','Chưa ghi sổ'].filter(Boolean).join('\n'),[[button('Đúng · Duyệt phiếu','plainyes',d.id),button('Hủy','cancel',d.id)]]);
  }
  if(op==='different')return d.review?preview(choice,d,null,true):expired();
  const submit=(type,extra={})=>write(d.branch,type,{topupId:d.id,...(d.review?{review:d.review}:{}),...extra},key('post',type,d.id));
  if(op==='edit'||op==='redo'){
   await submit('topupCancel');
   if(!d.photo20)return op==='edit'?ask(choice):pick(choice);
   const k=token20(env,'change:'+d.id);
   await rpc({op:'tg_book_state',actor:'tg:'+chatId,key:k,expected:0,next:{step:1,photo20:d.photo20,choice:choice.token,tail:suffix(choice.to,env),value:d.value,reference:d.reference}});
   if(op==='redo')return say('Đã bỏ nháp cũ.',[[{text:'Chọn lại nguồn',callback_data:'pic:'+k}]]);
   return say('Trả lời bằng Số tiền (đủ để tiếp tục) hoặc Số tiền | Mã chuyển khoản | Nội dung\n#QVP '+k+':1:'+token20(env,k+':1'),[],true);
  }
  if(op==='cancel'){await submit('topupCancel');return say('Đã hủy phiếu nháp. Không thay đổi số dư.')}
  if(d.shortfall&&op==='confirm'){
   const w=await submit('topupWarning');
   return preview(choice,d,w.id);
  }
  if(op==='again'&&!warning)return expired();
  if(wireEnabled(env)){
   const type=d.origin?'transfer':'capital';
   return await issueWire({rpc,env,chatId,send,memoOnly:op==='plainyes'},{id:key('post',type,d.id),branch:d.branch,confirmed:true,type,revision:db.revision,topupId:d.id,...(d.review?{review:d.review}:{}),...(warning?{warning:warning.id}:{})});
  }
  const result=await submit(d.origin?'transfer':'capital',warning?{warning:warning.id}:{});
  return say((result.duplicate?'Đã ghi trước đó.':'Đã ghi sổ.')+'\n'+label(choice.to)+' · Số dư sau giao dịch '+money(d.beforeTo+d.value)+'\n/quytien để xem số dư hiện tại.',manageRows(key('post',d.origin?'transfer':'capital',d.id),d.photo20));
 }catch(err){return say(errors[err.message]||'Chưa xác minh được kết quả. Kiểm tra /quytien trước khi nhập lại.')}
}
