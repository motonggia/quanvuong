import {createHash} from 'node:crypto';
import {finance11} from './service.js';
import {current,internalView,describe,parseAmount,configOf,access} from './internal.js';
import {money,stamp} from '../reports/format.js';
import {googleRpc} from '../google-data.js';
import {download} from '../vouchers.js';
import {recognize,amount} from '../expense-album.js';

const key=s=>createHash('sha256').update(s).digest('hex').slice(0,32);
const button=(text,op,id='')=>({text,callback_data:'it:'+op+':'+id});
const commands=/^\/chuyen(?:@\w+)?(?:\s+|$)/i;
const natural=/^chuyển(?: khoản)?\s+[\d.,]+\s*(?:tr|k|đ|vnd)?\s+từ\s+thu\s+sang\s+chi\b/iu;
export function transferInput(s){
 const clean=s.trim().replace(commands,'').replace(/^chuyển(?: khoản)?\s+/i,'').replace(/\s+từ\s+thu\s+sang\s+chi\b[.!]?/i,'').trim();
 if(/(?:từ|sang|->|→)\s*(?:thu|chi)\b/i.test(clean))return null;
 const m=clean.match(/^([\d.,]+(?:\s*(?:tr|k|đ|vnd))?)(?:\s*\|\s*|\s+|$)(.*)$/iu);
 if(!m||!parseAmount(m[1]))return null;
 const [note,ref,reason,...rest]=m[2].split('|').map(v=>v.trim());
 if(rest.length)return null;
 return {amount:parseAmount(m[1]),note,bankRef:ref,reason};
}
const errors={FORBIDDEN:'Bạn chưa được cấp quyền.',DIRECTION:'Chỉ ghi nhận THU sang CHI.',INVALID_AMOUNT:'Kiểm tra số tiền dương theo đơn vị đồng.',BANK_CONFLICT:'Mã ngân hàng đã được ghi.',BANK_REF:'Kiểm tra mã ngân hàng.',DUPLICATE_VOUCHER:'Ảnh này đã dùng cho giao dịch khác.',SECOND_CONFIRM_REQUIRED:'Cần dùng nút xác nhận lần hai.',REASON_REQUIRED:'Cần nhập lý do.',STALE_TRANSFER:'Phiếu đã thay đổi hoặc hết hạn. Mở /chuyen để kiểm tra.',BALANCE_CHANGED:'Số dư đã thay đổi. Lập lại phiếu để xem số dư mới.',DAY_CLOSED:'Ngày đã chốt.',VERSION_CONFLICT:'Sổ đã thay đổi. Mở /chuyen để kiểm tra.'};
export async function internalBot({m,callback,chatId,env,send,rpc=googleRpc,read=download,ocr=recognize}){
 const text=(m?.caption||m?.text||'').trim();
 const reply=m?.reply_to_message;
 const prompt=reply?.from?.is_bot&&String(reply.from.id)===env.TELEGRAM_BOT_TOKEN?.split(':')[0]&&reply.text?.match(/#QVNB (new|edit|cancel|replace) ([a-f0-9]{32,36})$/);
 const cb=callback?.data?.match(/^it:(\w+):([a-f0-9-]{0,36})$/);
 if(!cb&&!prompt&&!commands.test(text)&&!natural.test(text))return false;
 if(/^\/chuyen@/i.test(text)&&env.TELEGRAM_BOT_USERNAME&&text.split(/\s/)[0].split('@')[1].toLowerCase()!==env.TELEGRAM_BOT_USERNAME.toLowerCase())return false;
 const user={id:'tg:'+chatId,owner:chatId===String(env.TELEGRAM_MANAGER_CHAT_ID)};
 const say=async(text,rows=[],force=false)=>{
  await send('sendMessage',{chat_id:chatId,text,reply_markup:force?{force_reply:true}:{inline_keyboard:rows}});
  return true;
 };
 try{
  if(cb)await send('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{});
  const db=await rpc({op:'f11_read'});
  const options=db.branches.filter(b=>b.active).map(b=>{
   const rows=db.journal.filter(r=>r.branch===b.id);
   return {b,rows,cfg:configOf(rows),permissions:access(rows,user),code:key(b.id)};
  }).filter(t=>t.cfg&&t.permissions.length);
  if(!options.length)return user.owner?say('Chưa cấu hình cặp tài khoản THU và CHI. Mở Tài chính V1.1 trên website.'):true;
  const op=cb?.[1]||prompt?.[1],ref=cb?.[2]||prompt?.[2];
  const selected=ref?options.find(t=>t.code===ref||t.rows.some(r=>r.type==='internal'&&r.id===ref)):options.length===1?options[0]:null;
  if(!selected)return say('Chọn cơ sở để mở chuyển tiền nội bộ.',options.map(o=>[button(o.b.name,'home',o.code)]));
  const {rows,b,code,permissions}=selected;
  const can=p=>permissions.includes(p);
  const view=internalView(rows,user);
  const item=rows.find(e=>e.type==='internal'&&e.id===ref);
  const back=[button('Lịch sử / đối soát','home',code)];
  const write=async data=>{
   const id=key(JSON.stringify([chatId,m?.message_id||callback.id,data.op]));
   const result=await finance11(rpc,user,'telegram',{...data,type:'internal',id,branch:b.id,confirmed:true,revision:db.revision},true);
   if(result.duplicate)return say('Yêu cầu đã được lưu trước đó.',[back]);
   const saved=(await rpc({op:'f11_read'})).journal.find(e=>e.id===id);
   if(!saved)throw Error('UNKNOWN');
   if(saved.op==='warning')return preview(rows.find(e=>e.id===saved.draftId),saved.id);
   if(saved.op==='draft')return preview(saved);
   if(saved.op==='discard')return say('Đã hủy phiếu nháp. Số dư giữ nguyên.',[back]);
   return say('Đã lưu · '+saved.tx,[[button('Xem / đối soát','show',saved.id)],back]);
  };
  function preview(d,warning){
   const list=[];
   if(can('confirm'))list.push([warning?button('XÁC NHẬN LẦN HAI','again',warning):button('XÁC NHẬN','confirm',d.id)]);
   if(d.actor===user.id&&can(d.mode)&&d.mode!=='cancel')list.push([button('CHỈNH SỬA','replace',d.id)]);
   if(d.actor===user.id||can('cancel'))list.push([button('HỦY PHIẾU','discard',d.id)]);
   return say(describe(d),list);
  }
  function show(t){
   const list=[];
   if(t.status!=='cancelled'){
    if(can('reconcile'))list.push([...(t.status!=='matched'?[button('Đã nhận đủ','matched',t.id)]:[]),...(t.status!=='missing'?[button('CHI chưa nhận','missing',t.id)]:[])]);
    if(can('edit'))list.push([button('Chỉnh sửa','edit',t.id)]);
    if(can('cancel'))list.push([button('Hủy giao dịch','cancel',t.id)]);
   }
   if(can('history')&&t.image)list.push([button('Ảnh giao dịch','image',t.id)]);
   list.push(back);
   return say(describe(t),list);
  }
  if(op==='home'||!op&&commands.test(text)&&!text.replace(commands,'')&&!m?.photo&&!m?.document){
   const list=can('create')?[[button('Nhập số tiền hoặc ảnh','new',code)]]:[];
   for(const d of view.drafts.slice(-12).reverse())list.push([button('Chờ xác nhận · '+money(d.value)+' · '+stamp(d.at),'review',d.id)]);
   for(const t of view.transactions.slice(-20).reverse())list.push([button((t.status==='matched'?'🟢':t.status==='cancelled'?'⚪':t.status==='missing'?'🔴':'🟡')+' '+stamp(t.occurredAt)+' · '+money(t.value),'show',t.id)]);
   return say('■ CHUYỂN TIỀN NỘI BỘ ■\n'+b.name+' · THU → CHI\nChỉ ghi nhận khoản đã chuyển thủ công.\n🟡 Chờ đối soát · 🔴 Chưa nhận · 🟢 Đã nhận · ⚪ Đã hủy',list);
  }
  if(cb){
   if(op==='new'&&can('create'))return say('Trả lời bằng số tiền, số tiền kèm nội dung hoặc ảnh giao dịch. Có thể thêm | mã ngân hàng.\n#QVNB new '+code,[],true);
   if(!item)return true;
   if(op==='review'){
    const d=view.drafts.find(v=>v.id===ref);
    return d?preview(d,d.warning):say('Phiếu đã được xử lý.',[back]);
   }
   if(op==='image'&&item.image&&can('history')){
    await send(item.image.document?'sendDocument':'sendPhoto',{chat_id:chatId,[item.image.document?'document':'photo']:item.image.fileId});return true;
   }
   if(op==='show'&&view.transactions.some(v=>v.id===ref))return show(item);
   if(op==='edit'&&can('edit')||op==='replace'&&can(item.mode))return say('Trả lời theo mẫu Số tiền | nội dung | mã ngân hàng | lý do. Có thể để trống mã, bắt buộc lý do khi sửa giao dịch đã ghi.\n#QVNB '+op+' '+ref,[],true);
   if(op==='cancel'&&can('cancel'))return say('Trả lời lý do hủy giao dịch. Chỉ điều chỉnh sổ, không chuyển tiền ngược.\n#QVNB cancel '+ref,[],true);
   if(['matched','missing'].includes(op))return await write({op:'reconcile',tx:item.tx,version:ref,status:op});
   if(op==='again'&&item.op==='warning')return await write({op,draftId:item.draftId,warning:ref});
   if(['confirm','discard'].includes(op))return await write({op,draftId:ref});
   return true;
  }
  if(op==='cancel')return await write({op:'draft',mode:'cancel',tx:item.tx,version:item.id,reason:text});
  const mode=op==='replace'?item.mode:op==='edit'?'edit':'create';
  if(!can(mode))throw Error('FORBIDDEN');
  const file=m.photo?.at(-1)||(/^image\/(jpeg|png|webp)$/.test(m.document?.mime_type)?m.document:null);
  let data;
  if(file){
   if(text.replace(commands,'').trim())return say('Gửi ảnh riêng khi trả lời hoặc chỉ ghi /chuyen trên ảnh. Chưa ghi sổ.');
   const bytes=await read(file,send,env);
   const [n]=await ocr([bytes],s=>amount(s,true)).catch(()=>[null]);
   if(!n)return say('Chưa đọc rõ số tiền. Gửi lại ảnh rõ hơn hoặc nhập số tiền. Chưa ghi sổ.\n#QVNB '+(op||'new')+' '+(ref||code),[],true);
   data={amount:n,image:{hash:createHash('sha256').update(bytes).digest('hex'),fileId:file.file_id,document:!!m.document}};
  }else data=transferInput(text);
  if(!data)return say('Số tiền chưa hợp lệ. Dùng số đồng, k hoặc tr. Chỉ ghi THU sang CHI.',[back]);
  if(op==='replace')Object.assign(data,{replaces:ref,image:data.image||item.image,version:item.version,tx:item.tx});
  if(op==='edit')Object.assign(data,{tx:item.tx,version:item.id});
  return await write({...data,op:'draft',mode,occurredAt:m.date?m.date*1000:undefined});
 }catch(e){return say(errors[e.message]||'Chưa xác minh được kết quả. Kiểm tra /chuyen trước khi thao tác lại.')}
}
