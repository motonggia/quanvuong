import {route,incomePayment} from '../income-switch.js';
import {waitUntil} from '@vercel/functions';
import {oneOff,recipient,accountTag} from './directory.js';
import {createHash,randomUUID} from 'node:crypto';
import {businessDay,command,project,check} from './ledger.js';
import {fundName,suffix} from './fund-labels.js';
import {freezeSummary} from '../slip-summary.js';
import {money,stamp} from '../reports/format.js';
import {googleRpc} from '../google-data.js';
import approved from '../../docs/finance-v1.1/approved.json' with {type:'json'};
import {similar,warning} from './bank-review.js';

const digest=x=>createHash('sha256').update(x).digest('hex').slice(0,32);
const button=(text,action,id)=>({text,callback_data:'wf:'+action+':'+id});
const say=(ctx,text,rows=[])=>ctx.send('sendMessage',{chat_id:ctx.chatId,text,reply_markup:{inline_keyboard:rows}});
const identity=ctx=>({owner:true,id:'tg:'+ctx.chatId});
const open=(db,actor)=>db.journal.filter(p=>p.type==='wireRequest'&&p.actor===actor&&!db.journal.some(e=>e.wireId===p.id&&e.type!=='wireCheck')).map(p=>{
 const amendment=db.journal.findLast(e=>e.type==='wirePurpose'&&e.ref===p.id&&e.actor===actor);
 return amendment?{...p,plan:{...p.plan,note:amendment.note}}:p;
});
export function receivingConfig(env,fund,tail){
 if(!fund||!/^\d{4}$/.test(tail))return;
 if(env.QV_RECEIVING_QR){
  const c=JSON.parse(env.QV_RECEIVING_QR);
  if(c.fund===fund){
   check(c.account.endsWith(tail),'WRONG_ACCOUNT');
   return {QV_PAYMENT_BANK_NAME:c.name,QV_PAYMENT_BANK_BIN:c.bin,QV_PAYMENT_ACCOUNT:c.account,QV_PAYMENT_ACCOUNT_NAME:c.holder};
  }
 }
 const c=route(env);
 if(c?.id===fund&&c.account.endsWith(tail))return incomePayment(c);
 if(env.QV_PAYMENT_FUND_ID===fund&&env.QV_PAYMENT_ACCOUNT?.endsWith(tail))return env;
}
const append=(rpc,db,event)=>rpc({op:'f11_append',revision:db.revision,event});
const draft=(ctx,branch,type)=>({type,...(['wireRequest','wireVoid','wirePurpose'].includes(type)?{share29:true}:{}),id:randomUUID(),actor:identity(ctx).id,source:'telegram',branch,at:Date.now()});
export const wireEnabled=env=>env.QV_TRANSFER_FIRST!=='false';
export const bankEntry=(db,x)=>db.journal.some(f=>f.type==='fund'&&f.kind==='bank'&&f.branch===x.branch&&[x.to,x.from].includes(f.id));
const actions=p=>[...(p.plan.type==='capital'?[[button('Nhập lý do nạp quỹ','purpose',p.id)]]:[]),[button('Xem lại phiếu','show',p.id),button('Hủy phiếu chờ','cancel',p.id)]];
export async function wireImage(ctx,p){
 const title=({PT:'Phiếu thu',PC:'Phiếu chi',NB:'Chuyển nội bộ'})[p.kind];
 const capital=p.plan.type==='capital';
 const reason=capital?'Lý do nạp quỹ':'Nghiệp vụ';
 const entries=[['Cơ sở',p.unit],[reason,p.plan.note],...p.accounts,['Nội dung CK',p.memo]];
 let qr;
 if(p.memoOnly&&!p.plan.photo20){
  const {memoQR}=await import('./memo-qr.js');
  qr=memoQR(p.memo);
  entries.push(['QR văn bản','Chỉ chứa nội dung CK']);
 }
 if(!p.memoOnly&&(p.once||p.plan.partner20?.contact)&&!p.plan.to&&!p.plan.photo20){
  const data=await (ctx.rpc||googleRpc)({op:'f11_read'});
  const v=p.once?oneOff(p.once,ctx.env):recipient(data,p.plan.partner20,ctx.env);
  const config={QV_PAYMENT_BANK_NAME:v.bank,QV_PAYMENT_BANK_BIN:v.bin,QV_PAYMENT_ACCOUNT:v.account,QV_PAYMENT_ACCOUNT_NAME:v.holder};
  qr=(await (await import('../invoice-payment.js')).createWirePayment(p.memo,p.plan.amount,config)).qrDataUri;
  entries.push(['Chủ tài khoản',v.holder]);
 }
 const receiving=!p.memoOnly&&!p.plan.photo20&&receivingConfig(ctx.env,p.plan.to,p.tail);
 if(receiving){
  const result=await (await import('../invoice-payment.js')).createWirePayment(p.memo,p.plan.amount,receiving);
  qr=result.qrDataUri;
  entries.push(['Chủ tài khoản',result.holder]);
 }
 const status=p.plan.photo20?'Phiếu bổ sung · Không chuyển lại':'Chờ chuyển khoản · Chưa ghi sổ';
 return {code:p.code,title,at:stamp(p.at),entries,total:p.plan.amount,status,external:true,qr};
}
export async function display(ctx,p){
 const {renderSlip}=await import('../slips.js');
 const image=await wireImage(ctx,p);
 const {title,status,qr}=image,capital=p.plan.type==='capital',reason='Lý do nạp quỹ';
 try{
  const png=await renderSlip(image);
  const send=()=>ctx.send('sendPhoto',{chat_id:ctx.chatId,png,protect_content:true,caption:p.code+' · '+status});
  try{await send()}catch(e){
   if(!/^TELEGRAM_HTTP_4(?!08)\d\d$/.test(e.message))throw e;
   await new Promise(resolve=>setTimeout(resolve,2500));await send();
  }
 }catch{await say(ctx,'Chưa gửi được ảnh phiếu. Dùng /phieucho để xem lại.')}
 await say(ctx,[p.code+' · '+title,money(p.plan.amount),capital&&reason+' · '+p.plan.note,p.memoOnly&&'QR chỉ chứa nội dung CK. Tự nhập tài khoản nhận và số tiền.',capital&&!p.plan.photo20&&!qr&&'🟡 Chưa có QR được xác minh cho quỹ nhận.',...p.accounts.map(a=>a.join(' · ')),status,p.plan.photo20?'':'Nội dung CK · '+p.memo,p.plan.photo20?'':'Chuyển xong, gửi lại ảnh thành công.'].filter(Boolean).join('\n'),p.plan.photo20?actions(p):[[{text:'Sao chép nội dung CK',copy_text:{text:p.memo}}],...actions(p)]);
}
export function publish(rpc,env,...ids){
 if(!ids.length||rpc!==googleRpc||env.VERCEL_ENV!=='production')return;
 const work=import('../slip-jobs.js').then(async j=>{for(const id of ids)await j.shareWire(rpc,env,id)}).catch(()=>console.warn('QV_WIRE_SHARE_PENDING'));
 try{waitUntil(work)}catch{console.warn('QV_WIRE_SHARE_DEFERRED')}
}
export async function issueWire(ctx,input,snapshot){
 const rpc=ctx.rpc||googleRpc,db=snapshot||await rpc({op:'f11_read'}),actor=identity(ctx);
 const id=digest('wire:'+input.id);
 const existing=db.journal.find(x=>x.id===id);
 if(existing){
  await say(ctx,'Phiếu đã lập trước đó · '+existing.code+' · /phieucho');
  return true;
 }
 check(input.revision===db.revision,'VERSION_CONFLICT');
 const plan=command(db,actor,input,'telegram',Date.now(),approved);
 check(!plan.duplicate&&bankEntry(db,plan),'INVALID_ENTRY');
 const p={...draft(ctx,input.branch,'wireRequest'),id,plan,input};
 check(!open(db,actor.id).some(x=>plan.bankRef&&x.plan.bankRef===plan.bankRef||plan.photo20&&x.plan.photo20?.hash===plan.photo20.hash),'BANK_CONFLICT');
 if(plan.partner20?.contact)recipient(db,plan.partner20,ctx.env);
 const {funds}=project(db,p.branch);
 const to=funds.find(f=>f.id===plan.to),from=funds.find(f=>f.id===plan.from);
 p.accounts=[];
 if(from)p.accounts.push(['Quỹ chi',fundName(from,ctx.env)]);
 if(to)p.accounts.push(ctx.memoOnly?['Quỹ ghi sổ',to.name]:['Quỹ nhận',fundName(to,ctx.env)]);
 if(!to&&plan.partner20)p.accounts.push(['Người nhận',plan.partner20.name+' · '+plan.partner20.bank+' • '+plan.partner20.tail]);
 p.tail=to?suffix(to,ctx.env):plan.partner20?.tail||'';
 if(ctx.once&&!p.memoOnly){
  check(from&&!to&&!plan.partner20,'INVALID_ENTRY');
  const v=oneOff(ctx.once,ctx.env);
  p.once=ctx.once;p.tail=ctx.once.tail;
  p.accounts.push(['Người nhận',v.name+' · '+v.bank+' • '+p.tail]);
 }
 p.unit=db.branches.find(b=>b.id===p.branch).name;
 p.kind=from&&to?'NB':to?'PT':'PC';
 if(p.kind==='NB')delete p.share29;
 if(ctx.memoOnly){
  check(p.kind!=='NB'&&!plan.photo20&&!plan.partner20,'INVALID_ENTRY');
  p.memoOnly=true;
  p.tail='';
 }
 const date=new Date(p.at+25200000).toISOString().slice(2,10).replaceAll('-','').match(/../g).reverse().join('');
 // Separate namespace from legacy sequential codes.
 p.code=p.kind+'-'+date+'-8'+String(db.revision).padStart(6,'0');
 p.memo='QV '+p.code.replaceAll('-','');
 check(!db.journal.some(e=>e.code===p.code),'CONFLICT');
 if(ctx.prepareOnly)return p;
 await append(rpc,db,p);
 if(ctx.batch)ctx.batch.push(p.id);
 await display(ctx,p);
 if(plan.photo20)await review(ctx,await rpc({op:'f11_read'}),p,{photo20:plan.photo20,value:plan.amount,reference:plan.bankRef},rpc);
 if(!ctx.batch)publish(rpc,ctx.env,p.id);
 return true;
}
function recipientInfo(img){
 return 'Người nhận trên ảnh · '+[img.recipient||'Chưa xác định',img.bank,img.tail&&'• '+img.tail].filter(Boolean).join(' · ');
}
async function review(ctx,db,p,img,rpc,reportMessage){
 const {plan}=p;
 const errors=[];
 if(img.value&&img.value!==plan.amount)errors.push('Xác nhận thủ công sẽ ghi đúng số trên phiếu · '+money(plan.amount));
 if(img.photo20.stamp&&!/^\d{1,2}\/\d{1,2}\/\d{4} /.test(img.photo20.stamp))errors.push('Ngày giao dịch chưa rõ');
 if(!img.success)errors.push('Chưa xác minh trạng thái chuyển thành công');
 if(img.memo!==p.memo.replace(' ',''))errors.push('Nội dung CK chưa khớp');
 if(img.value!==plan.amount)errors.push('Số tiền trên ảnh · '+(img.value?money(img.value):'chưa xác định'));
 if((p.once||plan.partner20?.contact)&&img.tail===p.tail){
  const dest=p.once?oneOff(p.once,ctx.env):recipient(db,plan.partner20,ctx.env);
  if(img.accountTag!==accountTag(dest.account,ctx.env))errors.push('Chưa khớp toàn bộ số tài khoản trong danh bạ');
 }
 const matched=img.success&&img.memo===p.memo.replace(' ','')&&img.value===plan.amount;
 const receiptMatch=matched&&p.kind==='PT'&&!plan.partner20;
 if(p.memoOnly&&!img.recipient&&!matched)errors.push('Chưa đọc được tên người nhận. Kiểm tra ảnh gốc.');
 if(!p.memoOnly&&!receiptMatch&&(!p.tail||img.tail!==p.tail))errors.push('Tài khoản nhận chưa khớp hoặc thiếu 4 số cuối');
 if(img.photo20.stamp?.includes('/')){const [d,m,y]=img.photo20.stamp.split(' ')[0].split('/');if(y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0')!==plan.day)errors.push('Ngày trên ảnh khác ngày lập phiếu')}
 if(plan.bankRef&&img.reference&&plan.bankRef!==img.reference)errors.push('Mã ngân hàng khác nhau');
 const near=similar(db,{...plan,bankRef:img.reference||plan.bankRef});
 if(near&&near.id!==plan.review)errors.push(warning(near,plan.amount));
 const {funds}=project(db,p.branch);
 const balances=funds.filter(f=>[plan.from,plan.to].includes(f.id)).map(f=>{
  const after=f.balance+(plan.from===f.id?-plan.amount:plan.amount);
  if(after<0&&plan.from===f.id)errors.push('Số dư dự kiến âm');
  return fundName(f,ctx.env)+' · '+money(f.balance)+' → '+money(after);
 });
 const proof={...draft(ctx,p.branch,'wireCheck'),reportMessage,wireId:p.id,img,errors,balances,review:near?.id};
 await append(rpc,db,proof);
 const text=[p.code+' · '+money(plan.amount),img.reread&&'Đã đọc lại nội dung CK · '+p.memo,matched&&'🟢 Khớp nội dung CK và số tiền',plan.note,...balances,
  receiptMatch&&!p.memoOnly&&(!p.tail||img.tail!==p.tail)&&('🟡 Kiểm tra người nhận trước khi ghi sổ · '+recipientInfo(img)),p.memoOnly&&recipientInfo(img),p.memoOnly&&'Kiểm tra đúng quỹ và người nhận trên ảnh.',img.photo20.stamp,...errors.map(x=>'🟡 '+x),errors.length?'Kiểm tra ảnh gốc hoặc gửi lại ảnh.':'Đã đối chiếu · Chưa ghi sổ'].filter(Boolean).join('\n');
 await say(ctx,text,[[errors.length?button('Đối chiếu thủ công','manual',proof.id):p.memoOnly?button('Đúng quỹ và người nhận','verify',proof.id):button('Đúng · Ghi sổ','post',proof.id),button('Sai · Giữ chờ','hold',proof.id)]]);
}
export async function matchWire(ctx,db,img){
 const pending=open(db,identity(ctx).id);
 const original=db.journal.find(p=>p.type==='wireRequest'&&p.memo.replace(' ','')===img.memo);
 const exact=pending.find(p=>p.id===original?.id);
 if(original&&!exact){await say(ctx,'Phiếu đã đóng. Không ghi thêm.');return true}
 if(!pending.length&&!img.memo)return false;
 if(!pending.length)return false;

 if(exact&&ctx.album){
  const key=digest('album:'+img.photo20.hash+':'+ctx.m.message_id).slice(0,14);
  try{await ctx.rpc({op:'tg_book_state',actor:identity(ctx).id,key,expected:0,next:{step:1,img,wire:exact.id}})}
  catch(e){if(e.message==='STALE_PROMPT')return true;throw e}
  await say(ctx,exact.code+' · '+(img.value?money(img.value):'Chưa rõ số tiền')+' · Chưa ghi sổ',[[button('Kiểm tra '+exact.code,'link'+key,exact.id)]]);
  return true;
 }
 if(exact){await review(ctx,db,exact,img,ctx.rpc||googleRpc);return true}
 const key=digest('img:'+img.photo20.hash+':'+ctx.m.message_id).slice(0,14);
 await (ctx.rpc||googleRpc)({op:'tg_book_state',actor:identity(ctx).id,key,expected:0,next:{step:1,img}});
 const candidates=pending.filter(p=>img.value===p.plan.amount&&(!img.memo||img.memo.startsWith('QV'+p.kind)));
 const options=candidates.length?[...candidates,...pending.filter(p=>!candidates.includes(p))]:pending;
 await say(ctx,[img.memo?'Mã đọc được · '+img.memo:'Chưa đọc được một mã phiếu duy nhất.',candidates.length===1?'Cùng số tiền · '+candidates[0].code+' · Cần kiểm tra mã.':'Chọn phiếu để kiểm tra thủ công.','Chưa ghi sổ.'].join('\n'),options.slice(0,40).map(p=>[button(p.code+' · '+money(p.plan.amount),'link'+key,p.id)]));
 return true;
}
export async function wireAction(ctx){
 const {m,callback,env,chatId,rpc=googleRpc}=ctx;
 const cb=callback?.data?.match(/^wf:(\w+):([a-f0-9-]{32,36})$/);
 const parent=m?.reply_to_message;
 const reason=parent?.from?.is_bot&&String(parent.from.id)===env.TELEGRAM_BOT_TOKEN.split(':')[0]&&parent.text?.match(/#QVDC ([a-f0-9-]{36})$/);
 const purpose=parent?.from?.is_bot&&String(parent.from.id)===env.TELEGRAM_BOT_TOKEN.split(':')[0]&&parent.text?.match(/#QVND ([a-f0-9]{32})$/);
 if(!purpose&&!cb&&!reason&&m?.text!=='/phieucho')return false;
 const actor=identity(ctx);
 if(cb)await ctx.send('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{});
 const done=async(t,rows)=>{await say(ctx,t,rows);return true};
 try{
  const db=await rpc({op:'f11_read'}),pending=open(db,actor.id);
  if(!purpose&&!cb&&!reason)return done(pending.length?'Phiếu chờ · Chưa ghi sổ':'Không có phiếu chờ.',pending.slice(-60).map(p=>[button(p.code+' · '+money(p.plan.amount),'show',p.id)]));
  const op=cb?.[1],id=cb?.[2]||purpose?.[1]||reason[1];
  const refresh=async page=>{
   const {receipts,receiptButtons}=await import('../reports/receipts.js');
   const rows=receiptButtons(receipts(db,Date.now()).pending,actor.id,page);
   const original=callback.message?.reply_markup?.inline_keyboard||[];
   const keep=original.filter(row=>row.every(b=>!b.callback_data?.startsWith('wf:')));
   await ctx.send('editMessageReplyMarkup',{chat_id:chatId,message_id:callback.message.message_id,reply_markup:{inline_keyboard:[...keep,...rows]}}).catch(()=>{});
  };
  if(op==='queue'&&/^\d{32}$/.test(id)){await refresh(Number(id));return true}
  const sourceReport=callback?.message?.reply_markup?.inline_keyboard?.flat().some(b=>b.callback_data?.startsWith('wf:inspect:'))?callback.message.message_id:undefined;
  const closeButtons=async(message,event)=>{
   if(!message)return;
   try{
    const {receipts,receiptButtons}=await import('../reports/receipts.js');
    const {stockReportMarkup}=await import('../telegram-stock.js');
    const markup=stockReportMarkup();
    markup.inline_keyboard.push(...receiptButtons(receipts({journal:[...db.journal,event]},Date.now()).pending,actor.id));
    await ctx.send('editMessageReplyMarkup',{chat_id:chatId,message_id:message,reply_markup:markup});
   }catch{console.warn('QV_RECEIPT_KEYBOARD_STALE')}
  };
  const proof=db.journal.find(x=>x.id===id&&x.type==='wireCheck'&&x.actor===actor.id);
  const p=pending.find(x=>x.id===(proof?.wireId||id));
  if(!p){
   if(cb&&callback.message?.reply_markup?.inline_keyboard?.flat().some(b=>b.callback_data?.startsWith('wf:inspect:')))await refresh(0);
   return done('Phiếu đã đóng hoặc đã ghi trước đó. Không ghi thêm.');
  }
  if(op==='inspect'){
   const latest=db.journal.findLast(x=>x.type==='wireCheck'&&x.wireId===p.id&&x.actor===actor.id);
   const img=latest?.held?null:latest?.img||(p.plan.photo20?{photo20:p.plan.photo20,value:p.plan.amount,reference:p.plan.bankRef}:null);
   if(!img){
    if(latest?.held)return done(p.code+' · Giữ chờ. Gửi lại ảnh để đối chiếu, không chuyển lại.',actions(p));
    await display(ctx,p);return true;
   }
   const doc=img.photo20.document;
   await ctx.send(doc?'sendDocument':'sendPhoto',{chat_id:chatId,[doc?'document':'photo']:img.photo20.fileId,protect_content:true,caption:p.code+' · Kiểm tra chứng từ trước khi ghi sổ'});
   await review(ctx,db,p,img,rpc,sourceReport);return true;
  }
  if(op==='purpose'||purpose){
   check(p.plan.type==='capital');
   if(op==='purpose'){
    await ctx.send('sendMessage',{chat_id:chatId,text:p.code+' · Nhập lý do nạp quỹ hoặc gõ Hủy. Giữ nguyên số tiền và nội dung CK.\n#QVND '+p.id,reply_markup:{force_reply:true}});
    return true;
   }
   const value=m.text?.trim();
   if(/^hủy$/i.test(value))return done('Giữ nguyên phiếu chờ.');
   if(!value||value.length>90||/[<>\r\n]|\d{8}/.test(value))return done('Trả lời lại bằng lý do ngắn, không chứa số tài khoản.');
   const note='Chủ quán bổ sung quỹ · '+value;
   if(p.plan.note!==note)await append(rpc,db,{...draft(ctx,p.branch,'wirePurpose'),id:digest('purpose:'+p.id+':'+m.message_id),ref:p.id,note});
   await display(ctx,{...p,plan:{...p.plan,note}});
   if(p.plan.note!==note)publish(rpc,env,digest('purpose:'+p.id+':'+m.message_id));
   return true;
  }
  if(op==='show'){
   try{await display(ctx,p)}catch{return done('Tài khoản đã đổi hoặc không tạo được QR. Kiểm tra trước khi hủy phiếu.',[[button('Hủy phiếu chờ','cancel',p.id)]])}
   if(p.plan.photo20)await review(ctx,db,p,{photo20:p.plan.photo20,value:p.plan.amount,reference:p.plan.bankRef},rpc);
   return true;
  }
  if(op==='cancel')return done('Hủy '+p.code+' · '+money(p.plan.amount)+'? Chỉ hủy khi chưa chuyển tiền.',[[button('Xác nhận hủy',sourceReport?'void_'+sourceReport:'void',p.id)]]);
  if(/^void(?:_\d{1,12})?$/.test(op)){const event={...draft(ctx,p.branch,'wireVoid'),wireId:p.id,share29:p.kind!=='NB'};await append(rpc,db,event);publish(rpc,env,event.id);await closeButtons(Number(op.split('_')[1]),event);return done('Đã hủy phiếu chờ. Số dư giữ nguyên.')}
  if(op?.startsWith('link')){
   const s=await rpc({op:'tg_book_state',actor:actor.id,key:op.slice(4),read:true});
   check(s?.img&&(!s.wire||s.wire===p.id));await review(ctx,db,p,s.img,rpc);return true;
  }
  check(proof&&db.journal.findLast(x=>x.type==='wireCheck'&&x.wireId===p.id).id===proof.id&&!proof.held);
  if(op==='hold'){await append(rpc,db,{...draft(ctx,p.branch,'wireCheck'),wireId:p.id,held:true});return done('Giữ phiếu chờ. Gửi lại ảnh khi sẵn sàng.')}
  if(op==='manual'&&proof.errors.length){
   await ctx.send('sendMessage',{chat_id:chatId,text:'Kiểm tra ảnh và trả lời lý do xác nhận thủ công cho '+p.code+'\n#QVDC '+id,reply_markup:{force_reply:true}});
   return true;
  }
  if(reason){
   check(proof.errors.length);
   check(m.text?.trim()&&m.text.length<=160&&!/[<>\r\n]/.test(m.text));
   const next={...proof,id:randomUUID(),at:Date.now(),reason:m.text.trim()};
   await append(rpc,db,next);
   return done([p.code,money(p.plan.amount),...(p.memoOnly?[recipientInfo(proof.img)]:[]),...proof.balances,...proof.errors,next.reason].join('\n'),[[p.memoOnly?button('Đúng quỹ và người nhận','verify',next.id):button('Đúng · Ghi sổ','post',next.id),button('Sai · Giữ chờ','hold',next.id)]]);
  }
  check((!proof.errors.length||proof.reason)&&Date.now()-proof.at<=600000);
  if(op==='verify'&&p.memoOnly&&!proof.recipientConfirmed){
   const next={...proof,id:randomUUID(),recipientConfirmed:Date.now()};
   await append(rpc,db,next);
   return done([p.code,money(p.plan.amount),recipientInfo(proof.img),...proof.balances,'Đã xác nhận quỹ và người nhận · Chưa ghi sổ'].join('\n'),[[button('Đúng · Ghi sổ','post',next.id),button('Sai · Giữ chờ','hold',next.id)]]);
  }
  check(op==='post'&&(!p.memoOnly||proof.recipientConfirmed));
  const {plan}=p,img=proof.img;
  const {funds}=project(db,p.branch);
  const balances=funds.filter(f=>[plan.from,plan.to].includes(f.id)).map(f=>fundName(f,env)+' · '+money(f.balance)+' → '+money(f.balance+(plan.from===f.id?-plan.amount:plan.amount)));
  check(JSON.stringify(proof.balances)===JSON.stringify(balances));
  const bankRef=img.reference||plan.bankRef;
  check(!db.journal.some(x=>x.amount&&x.photo20?.hash===img.photo20.hash),'BANK_CONFLICT');
  const input={...p.input,photo20:img.photo20,bankRef,review:proof.review||p.input.review};
  // Revalidate open day, grants, debt and duplicate keys against the revision being committed.
  const now=Date.now();
  check(!db.journal.some(e=>e.branch===p.branch&&e.type==='close'&&e.day===plan.day));

  const today=businessDay(now,approved);
  if(input.intake20)input.intake20=today;
  const view={...db,journal:db.journal.map(x=>x.id===plan.topupId&&x.type==='topupDraft'?{...x,at:now,day:today,photo20:img.photo20,reference:bankRef||'',review:input.review}:x)};
  const event=command(view,actor,input,'telegram',now,approved);
  check(!event.duplicate&&event.day===today&&event.amount===plan.amount&&event.from===plan.from&&event.to===plan.to);
  if(plan.type==='capital')event.note=plan.note;
  Object.assign(event,{...(p.input.intake20?{intake20:true}:{}),wireId:p.id,wireCode:p.code,wireProof:id,photo20:img.photo20});
  freezeSummary(db,event);
  await append(rpc,db,event);
  await closeButtons(proof.reportMessage,event);
  const {manageRows}=await import('./manage20.js');
  return done('Đã ghi sổ · '+p.code+' · '+money(event.amount),manageRows(event.id,true));
 }catch(e){return done(e.message==='BANK_CONFLICT'?'Trùng giao dịch. Không ghi thêm.':'Chưa xác minh. Kiểm tra /phieucho và /quytien trước khi tiếp tục.')}
}
