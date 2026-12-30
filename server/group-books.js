import {similar,warning} from './f11/bank-review.js';
import {freezeSummary} from './slip-summary.js';
import {fundName} from './f11/fund-labels.js';
import {createHmac,createHash} from 'node:crypto';
import approved from '../docs/finance-v1.1/approved.json' with {type:'json'};
import {command,project,last} from './f11/ledger.js';
import {finance11} from './f11/service.js';
import {googleRpc} from './google-data.js';
import {balanceValue} from './group-balance.js';
import {recognize} from './expense-album.js';
import {download,optimize} from './vouchers.js';

const hash=x=>createHash('sha256').update(x).digest('hex');
const fmt=n=>n.toLocaleString('vi-VN')+'đ';
const file=m=>m?.photo?.at(-1)||(/^image\/(jpeg|png|webp)$/.test(m?.document?.mime_type)?m.document:null);
const valid=s=>typeof s==='string'&&s.length>0&&s.length<=120&&!/[<>\r\n]/.test(s);
const positive=s=>/^[1-9]\d{0,13}$/.test(s);
const categories=(db,branch)=>(last(db.journal.filter(e=>e.branch===branch),'categories')?.categories||db.categories||approved.categories).filter(c=>c.active!==false&&!['sale','income'].includes(c.id));
function prepare(db,user,entry){
 const event=command(db,user,entry,'telegram',Date.now(),approved);
 if(!event.duplicate&&entry.type==='expense'&&entry.category){
  const cat=categories(db,entry.branch).find(x=>x.id===entry.category);
  if(!cat)throw Error('VERSION_CONFLICT');
  event.category={id:cat.id,name:cat.name};
 }
 return event;
}
const errors={BANK_CONFLICT:'Mã chuyển khoản đã được dùng.',BANK_REF:'Mã chuyển khoản không hợp lệ.',DUPLICATE_DOCUMENT:'Mã chứng từ đã được dùng.',DUPLICATE_VOUCHER:'Ảnh trùng chứng từ đã lưu.',DAY_CLOSED:'Ngày đã chốt.',NEEDS_CONFIG:'Cơ sở chưa có cấu hình ngày kinh doanh.',VERSION_CONFLICT:'Sổ đã thay đổi. Mở lại phiếu để kiểm tra.',STALE_PROMPT:'Đã có bước mới. Dùng tin mới nhất.',SIZE:'Ảnh quá lớn để lưu.',DUPLICATE_FUND:'Tên tài khoản đã tồn tại. Không ghi đè số dư.'};
export async function groupBooks({m,callback,launchId,env,chatId,send,rpc=googleRpc,read=download,ocr=recognize}){
 const actor='tg:'+env.TELEGRAM_MANAGER_CHAT_ID,user={id:actor,owner:true};
 const sign=s=>createHmac('sha256',env.TELEGRAM_WEBHOOK_SECRET).update(actor+'|'+chatId+'|'+s).digest('base64url').slice(0,14);
 const parent=m?.reply_to_message;
 const start=(m?.caption||m?.text||'').trim().match(/^\/(dauky|phieuchi)(?:@QuanVuongKhoOrderBot)?$/i);
 const match=parent?.from?.is_bot&&String(parent.from.id)===env.TELEGRAM_BOT_TOKEN.split(':')[0]&&parent.text?.match(/#QVSO ([\w-]+:\d+):([\w-]+)$/);
 const cb=callback?.data?.match(/^bk:([\w-]+:\d+):(\w+):([\w-]+)$/);
 if(!start&&!match&&!cb)return false;
 const say=async(text,rows=[])=>{
  await send('sendMessage',{chat_id:chatId,text,reply_markup:{inline_keyboard:rows},reply_parameters:{message_id:m?.message_id||callback.message.message_id,allow_sending_without_reply:true}});
  return true;
 };
 const expired=()=>say('Phiếu đã hết hạn hoặc có bước mới. Kiểm tra sổ trước khi mở lại.');
 let key,s,action=cb?.[2],expected=0;
 const state=extra=>rpc({op:'tg_book_state',key,actor,...extra});
 const album=extra=>rpc({op:'expense_album',id:key,actor,...extra});
 const prompt=async(stage,text,buttons=[],reply=false)=>{
  s.stage=stage;s.step=expected+1;
  const token=key+':'+s.step;
  const rows=[...buttons,['Hủy','cancel']].map(([label,c])=>[{text:label.slice(0,60),callback_data:'bk:'+token+':'+c+':'+sign(token+':'+c)}]);
  await state({expected,next:s});
  return say(text+(reply?'\n#QVSO '+token+':'+sign(token):''),rows);
 };
 const text=m?.text?.trim()||'';
 const dbRead=()=>rpc({op:'f11_read'});
 const unique=(db,entry)=>{
  if(db.journal.some(f=>f.type==='fund'&&f.branch===entry.branch&&f.name.trim().normalize().toLowerCase()===entry.name.normalize().toLowerCase()))throw Error('DUPLICATE_FUND');
 };
 try{
  if(start){
   key=sign('book:'+(launchId?'button:'+launchId:m.message_id));
   s={opening:start[1].toLowerCase()==='dauky',stage:'first'};
  }else{
   if(cb)await send('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{});
   const token=(cb||match)[1];
   if(cb?sign(token+':'+action)!==cb[3]:sign(token)!==match[2])return expired();
   key=token.split(':')[0];expected=Number(token.split(':')[1]);
   s=await state({read:true});
   if(!s||s.step!==expected||s.stage==='done')return expired();
   if(action==='cancel')return state({expected,next:{step:expected+1,stage:'done'}}).then(()=>say('Đã đóng yêu cầu. Không thực hiện thêm giao dịch.'));
  }
  const title=s.opening?'SỐ DƯ ĐẦU KỲ':'PHIẾU CHI';
  if(s.stage==='first'||s.stage==='second'){
   const src=start&&!file(m)?parent:m;
   const img=file(src);
   if(!img||String(src.from?.id)!==String(env.TELEGRAM_MANAGER_CHAT_ID)||String(src.chat?.id)!==chatId||src.sender_chat){
    return prompt(s.stage,title+'\nTrả lời tin này bằng một ảnh '+(s.opening?'số dư ngân hàng':s.stage==='first'?'hóa đơn':'chuyển khoản')+'.',[],true);
   }
   if(s.opening){
    try{[s.amount]=await ocr([await read(img,send,env)],balanceValue)}catch{s.amount=null}
    s.origin=img.file_unique_id;
   }else{
    const a=await album({add:{mid:src.message_id,file:img}});
    if(a.invalid||a.skip)return expired();
    if(a.files.length===1)return prompt('second','Đã nhận hóa đơn. Trả lời tin này bằng ảnh chuyển khoản.',[],true);
    const inputs=await Promise.all(a.files.map(f=>read(f.file,send,env)));
    if(hash(inputs[0])===hash(inputs[1]))return say('Hai ảnh giống nhau. Chưa ghi sổ. Mở lại /phieuchi.');
    s.rev=a.rev;
    s.amounts=await ocr(inputs).catch(()=>[null,null]);
   }
   s.stage='review';
  }else if(s.stage==='review'){
   if(s.opening){
    if(/^\d{1,14}$/.test(text))s.amount=Number(text);
   }else{
    const nums=text.split(/\s+/);
    if(nums.every(positive)&&(nums.length===2||nums.length===1&&s.amounts.filter(x=>x==null).length===1)){
     s.amounts=nums.length===2?nums.map(Number):s.amounts.map(x=>x??Number(nums[0]));
     s.manual=true;delete s.reason;
    }else if(/^l[ýy] do\s*:/i.test(text)&&valid(text.split(':').slice(1).join(':').trim()))s.reason=text.split(':').slice(1).join(':').trim();
   }
  }
  if(s.stage==='review'){
   let review;
   if(s.opening){
    if(!Number.isSafeInteger(s.amount)||s.amount<0)return prompt('review','🟡 Chưa đọc rõ số dư. Trả lời bằng số đồng không âm.',[],true);
    review=title+' · '+fmt(s.amount)+'\nChọn cơ sở để mở tài khoản ngân hàng mới. Không ghi đè quỹ cũ.';
   }else{
    const [bill,paid]=s.amounts;
    if(!bill||!paid)return prompt('review','🟡 '+(!bill&&!paid?'Nhập tiền hóa đơn và tiền chuyển cách nhau một dấu cách':!bill?'Nhập tiền hóa đơn còn thiếu':'Nhập tiền chuyển còn thiếu')+' (đồng).',[],true);
    s.amount=paid;
    review=bill===paid?title+' · '+fmt(paid):'🔴 Hóa đơn '+fmt(bill)+' · chuyển '+fmt(paid)+' · lệch '+fmt(Math.abs(paid-bill));
    if(bill!==paid&&!s.reason)return prompt('review',review+'\nTạm khóa. Trả lời hai số đúng hoặc “Lý do: …” nếu lệch thực tế. Khi xác nhận sẽ ghi số thực chuyển.',[],true);
    if(s.reason)review+='\nLý do: '+s.reason;
    review+='\nChọn tài khoản ngân hàng chi.';
   }
   const db=await dbRead();
   s.options=db.branches.filter(b=>b.active).flatMap(b=>s.opening?[{branch:b.id,name:b.name}]:project(db,b.id).funds.filter(f=>f.kind==='bank').map(f=>({branch:b.id,from:f.id,name:b.name+' · '+fundName(f,env)})));
   if(!s.options.length)return say(review+'\n'+(s.opening?'Chưa có cơ sở hoạt động.':'Chưa có tài khoản ngân hàng. Cần thiết lập số dư đầu kỳ trước.'));
   if(action?.startsWith('pick')){
    const option=s.options[Number(action.slice(4))];
    if(!option||s.optionHash!==hash(JSON.stringify(s.options)))return expired();
    s.option=option;
    if(s.opening)return prompt('detail',option.name+' · '+fmt(s.amount)+'\nTrả lời tên tài khoản mới, dùng tên gợi nhớ, không ghi số tài khoản.',[],true);
    s.cats=categories(db,option.branch);
    return prompt('detail',option.name+' · '+fmt(s.amount)+'\nTrả lời theo mẫu: Nội dung | Mã chứng từ | Mã chuyển khoản (có thể bỏ qua)'+(s.cats.length?' | Số danh mục\n'+s.cats.map((c,i)=>(i+1)+'. '+c.name).join('\n'):''),[],true);
   }
   s.optionHash=hash(JSON.stringify(s.options));
   return prompt('review',review+'\nĐể sửa, trả lời bằng '+(s.opening?'số dư đúng.':'hai số tiền theo thứ tự hóa đơn và chuyển khoản.'),s.options.map((o,i)=>[o.name,'pick'+i]),true);
  }
  if(s.stage==='detail'){
   const db=await dbRead(),o=s.option;
   const entry={id:hash(actor+'|'+key).slice(0,32),confirmed:true,branch:o.branch};
   if(s.opening){
    if(!valid(text))return say('Tên không hợp lệ. Trả lời lại tin yêu cầu tên.');
    Object.assign(entry,{type:'fund',opening:s.amount,kind:'bank',name:text});
    unique(db,entry);
   }else{
    const fields=text.split('|').map(x=>x.trim());
    if(fields.length===(s.cats.length?3:2))fields.splice(2,0,'');
    const [note,document,bankRef,index]=fields;
    const category=s.cats[Number(index)-1];
    if(fields.length!==(s.cats.length?4:3)||!fields.every((v,i)=>i===2&&!v||valid(v))||s.cats.length&&!category)return say('Thiếu thông tin hoặc sai danh mục. Trả lời lại tin yêu cầu nội dung.');
    Object.assign(entry,{type:'expense',amount:s.amount,from:o.from,note,document,bankRef,...category?{category:category.id}:{}});
   }
   const near=similar(db,entry);
   if(near)entry.review=near.id;
   const event=prepare(db,user,entry);
   s.entry=entry;s.day=event.day;s.categoryName=event.category?.name;
   s.preview=title+' · '+o.name+'\n'+(s.opening?'Tạo tài khoản mới: '+entry.name+'\nSố dư đầu kỳ: '+fmt(s.amount):'Trừ quỹ: '+fmt(s.amount)+' · '+event.day+'\n'+entry.note+' · '+(event.category?.name||'')+'\nChứng từ '+entry.document+(entry.bankRef?' · Chuyển khoản '+entry.bankRef:'')+(s.reason?'\nHóa đơn '+fmt(s.amounts[0])+' · '+s.reason:''));
   if(near)return prompt('duplicate',warning(near,entry.amount),[['Đã ghi rồi','cancel'],['Giao dịch khác','different']]);
   return prompt('confirm',s.preview+'\nChưa ghi sổ. Hiệu lực 10 phút.',[['Xác nhận ghi sổ','save']]);
  }
  if(s.stage==='duplicate'&&action==='different')return prompt('confirm',s.preview+'\nChưa ghi sổ.',[['Xác nhận ghi sổ','save']]);
  if(s.stage!=='confirm'||action!=='save')return expired();
  const db=await dbRead(),entry=s.entry;
  const event=prepare(db,user,entry);
  if(!s.opening&&env.QV_TRANSFER_FIRST!=='false'&&db.journal.some(p=>p.type==='wireRequest'&&p.branch===entry.branch&&p.plan.from===entry.from&&p.plan.amount===entry.amount&&!db.journal.some(r=>r.wireId===p.id&&r.type!=='wireCheck'))){
   return say('Có phiếu chờ cùng quỹ và số tiền. Chưa ghi thêm. Kiểm tra /phieucho trong chat riêng và gửi ảnh chuyển khoản cho phiếu đó.');
  }
  if(event.duplicate)return say('Phiếu đã ghi trước đó · '+entry.id);
  if(s.opening)unique(db,entry);
  if(s.privateOpening&&(chatId!==String(env.TELEGRAM_MANAGER_CHAT_ID)||Date.now()>s.expires||
    !db.branches.some(b=>b.active&&b.id===entry.branch&&b.name===s.branchName)||
    db.journal.some(f=>f.type==='fund'&&f.kind==='bank')))return expired();
  if(event.day!==s.day||event.category?.name!==s.categoryName)return expired();
  // Claim once before submission. Ledger revision and event ID arbitrate races.
  await state({expected,next:{stage:'done',step:expected+1}});
  if(s.opening)await finance11(rpc,user,'telegram',{...entry,revision:db.revision},true);
  else{
   const a=await album({rev:s.rev,amounts:s.amounts,manual:!!s.manual});
   if(!a.files||a.files.length!==2)return expired();
   const images=[];
   for(const f of a.files){
    const input=await read(f.file,send,env);
    const {bytes,format}=await optimize(input);
    images.push({sourceHash:hash(input),format,data:bytes.toString('base64')});
   }
   if(images.reduce((n,i)=>n+i.data.length,0)>7900000)throw Error('SIZE');
   freezeSummary(db,event,env);
   // The existing pair bridge requires a non-empty reference. Mark it explicitly as internal.
   if(!event.bankRef){event.bankRef='QV-INTERNAL-'+event.id;event.internalReference=true}
   await rpc({op:'tg_book_pair',actor,id:key,rev:a.rev,event,revision:db.revision,kind:'expense',ref:entry.id,label:entry.note+' · '+entry.document+(s.reason?' · Lý do lệch: '+s.reason:''),images});
  }
  return say('Đã ghi sổ · '+entry.id+'\n'+s.preview+(s.opening?'':'\nĐã gắn 2 ảnh chứng từ.'));
 }catch(e){
  const known=Object.hasOwn(errors,e.message);
  console.warn('QV_BOOK_'+(known?e.message:'UNVERIFIED'));
  return say(known?errors[e.message]:'Chưa xác minh được kết quả. Kiểm tra sổ trước khi thao tác lại.');
 }
}
