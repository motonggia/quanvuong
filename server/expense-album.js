import {createHash,createHmac} from 'node:crypto';
import {records,download,optimize} from './vouchers.js';
import {googleRpc} from './google-data.js';

const hash=b=>createHash('sha256').update(b).digest('hex');
const money=n=>n==null?'Chưa đọc được':n.toLocaleString('vi-VN')+'đ';
export function amount(text,transfer){
 const lines=text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('đ','d').split('\n');
 const label=transfer?/so tien(?: chuyen| giao dich)?|chuyen tien thanh cong/:/to+ng cong|tong (?:so )?tien(?: thanh toan)?|phai tra|khach can tra|thanh tien thanh toan|grand total/;
 const found=new Set(),fallback=new Set();
 for(let i=0;i<lines.length;i++){
  let s=lines[i];
  if(/\bphi\b|so du|giam gia|tien thua|truoc thue|tien khach dua|tam tinh|hoan tien/.test(s))continue;
  const named=label.test(s)||(!transfer&&/^[\s|:–-]*so tien\s*[:：]?\s*(?:[\d., ]+\s*(?:d|vnd|₫)?)?\s*$/.test(s)&&lines.some(x=>/phieu chi|pc[- ]?\d{6}|bang chu/.test(x)));
  if(named&&!/\d/.test(s))s+=' '+(lines[i+1]||'');
  if(!named&&(!transfer||!/(vnd|d\b|₫)/.test(s)))continue;
  const matches=s.match(/\d[\d.,]*\d|\d/g)||[];
  if(matches.length!==1)continue;
  const raw=matches[0].replace(/[.,]00$/,'');
  if(!/^(?:\d{1,3}(?:[.,]\d{3})+|\d{1,13})$/.test(raw))continue;
  const n=Number(raw.replace(/[.,]/g,''));
  if(n>0&&Number.isSafeInteger(n))(named?found:fallback).add(n);
 }
 const values=found.size?found:fallback;
 return values.size===1?[...values][0]:null;
}
export async function recognize(inputs,extract=amount){
 const {createWorker}=await import('tesseract.js');
 const {default:vie}=await import('@tesseract.js-data/vie');
 const {default:sharp}=await import('sharp');
 const worker=await createWorker('vie',1,{langPath:vie.langPath,cacheMethod:'none',errorHandler:()=>{}});
 try{
  const values=[];
  for(const input of inputs){
   const png=await sharp(input,{limitInputPixels:24000000}).rotate().resize({width:1800,height:2600,fit:'inside',withoutEnlargement:true}).flatten({background:'white'}).greyscale().normalize().png().toBuffer();
   const {data}=await worker.recognize(png);
   values.push(extract(data.text,values.length===1));
  }
  return values;
 }finally{await worker.terminate()}
}
export async function checkExpensePair(inputs,texts){
 texts??=await recognize(inputs,t=>t);
 const amounts=texts.map((t,i)=>amount(t,i===1));
 const {default:sharp}=await import('sharp');
 const {default:jsQR}=await import('jsqr');
 const {data,info}=await sharp(inputs[0],{limitInputPixels:24000000}).rotate().resize({width:1100,height:1600,fit:'inside',withoutEnlargement:true}).toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const qr=jsQR(new Uint8ClampedArray(data),info.width,info.height)?.data;
 return compareExpenseMemo(qr,texts,amounts);
}
export function compareExpenseMemo(qr,texts,amounts){
 const pc=qr?.trim().match(/^QV\s*PC(\d{6}8\d{6,})$/i)?.[1];
 if(pc){
  if(/PC-\d{6}-8\d{6,}|CHƯA GHI SỔ/iu.test(texts[1]))return {warning:'🟡 Ảnh thứ hai có dấu hiệu là phiếu chi. Cần ảnh chuyển khoản để đối chiếu.'};
  const refs=[...texts[1].matchAll(/\bQV\s*PC\s*(\d{6}8\d{6,})\b/gi)];
  if(refs.length!==1)return {warning:'🟡 Chưa xác minh được mã phiếu trên ảnh chuyển khoản. Tạm khóa lưu.'};
  if(refs[0][1]!==pc)return {warning:'🔴 Mã chuyển khoản khác mã QR phiếu chi. Kiểm tra lại cặp ảnh. Tạm khóa lưu.'};
 }else if(!qr&&/QV\s*PC|PC-\d{6}-8\d{6,}/i.test(texts[0])){
  return {warning:'🟡 Chưa xác minh được mã QR phiếu chi. Tạm khóa lưu.'};
 }
 return amounts;
}
export async function expenseAlbum({m,callback,chatId,env,send,rpc=googleRpc,read=download,ocr=checkExpensePair,wireAlbum,scan=recognize,retryAlbum=false,pairReply=false}){
 const sign=s=>createHmac('sha256',env.TELEGRAM_WEBHOOK_SECRET).update(chatId+'|'+s).digest('base64url').slice(0,12);
 const say=(text,rows=[])=>send('sendMessage',{chat_id:chatId,text,reply_markup:{inline_keyboard:rows}});
 const expired=()=>say('Bộ ảnh đã thay đổi hoặc hết hạn. Dùng tin mới nhất hoặc gửi lại đúng hai ảnh.');
 let id,cmd='0',rev,reason='',hint='';
 // Bind a manual explanation to the button and persist it in both audit labels.
 const signedCommand=(token,c)=>sign(token+':'+c+(reason?'|'+reason:''));
 const state=extra=>rpc({op:'expense_album',id,actor:'tg:'+chatId,...extra});
 let a;
 if(retryAlbum){
  const original=m.reply_to_message;
  if(!original?.media_group_id||String(original.from?.id)!==chatId||String(original.chat?.id)!==chatId||!original.message_id)
   return say('Gửi ảnh hóa đơn trước. Chọn Trả lời trên ảnh đó rồi gửi ảnh chuyển khoản. Hoặc gửi cả hai trong cùng album, hóa đơn trước. Bot tự đối chiếu, không cần gõ lệnh.\n\nVới album cũ, chọn Trả lời từng ảnh và nhập /doichieu.');
  m=original;
 }
 if(pairReply||m?.media_group_id){
  const file=m.photo?.at(-1)||m.document;
  if(!file?.file_id||m.document&&!/^image\/(jpeg|png|webp)$/.test(file.mime_type))return say('Gửi đúng hai ảnh JPG, PNG hoặc WebP.');
  if(pairReply){
   const first=m.reply_to_message,invoiceFile=first.photo?.at(-1)||first.document;
   if(!invoiceFile?.file_id||!first.message_id||first.message_id>=m.message_id||first.document&&!/^image\/(jpeg|png|webp)$/.test(invoiceFile.mime_type))return say('Chọn Trả lời trên ảnh hóa đơn JPG, PNG hoặc WebP của bạn.');
   id=sign('pair:'+first.message_id+':'+m.message_id);
   await state({add:{mid:first.message_id,file:invoiceFile}});
  }else id=sign((retryAlbum?'retry:':'album:')+m.media_group_id);
  a=await state({add:{mid:m.message_id,file}});
  if(a.skip)return retryAlbum?say('Ảnh này đã nhận. Hãy trả lời ảnh còn lại trong cùng album bằng /doichieu hoặc kiểm tra tin đối chiếu trước.'):undefined;
  if(a.invalid&&wireAlbum&&!retryAlbum&&!pairReply){
   const inputs=[await read(file,send,env)];
   return wireAlbum([{mid:m.message_id,file}],inputs,await scan(inputs,t=>t));
  }
  if(a.invalid)return expired();
  if(a.files.length!==2){
   console.log('QV_ALBUM_ONE_IMAGE');
   return say(retryAlbum?'Đã nhận 1 ảnh cũ. Trả lời ảnh còn lại trong cùng album bằng /doichieu.':'Đã nhận 1 ảnh, đang chờ ảnh còn lại trong album.');
  }
  console.log('QV_ALBUM_PAIR_RECEIVED');
  await say(wireAlbum?'Đang phân loại ảnh. Chưa ghi sổ.':'Đã nhận đủ 2 ảnh. Đang đối chiếu, chưa lưu chứng từ.').catch(()=>console.warn('QV_ALBUM_ACK_FAILED'));
  const inputs=await Promise.all(a.files.map(f=>read(f.file,send,env)));
  if(hash(inputs[0])===hash(inputs[1]))return say('Hai ảnh giống nhau. Gửi lại hóa đơn trước, chuyển khoản sau.');
  let texts;
  if(wireAlbum&&!retryAlbum&&!pairReply){
   texts=await scan(inputs,t=>t);
   const {extractTransfer}=await import('./f11/photo20.js');
   const first=extractTransfer(texts[0]);
   if(first.success||first.blocked)return wireAlbum(a.files,inputs,texts);
  }
  const amounts=await ocr(inputs,texts).catch(()=>[null,null]);
  if(amounts.warning)return say(amounts.warning);
  console.log(amounts.includes(null)?'QV_ALBUM_NEEDS_INPUT':'QV_ALBUM_READ');
  a=await state({rev:a.rev,amounts});
 }else{
  if(callback){
   await send('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{});
   const [,key,v,c,sig]=callback.data.split(':');
   reason=callback.message?.text?.match(/^Lý do lệch: ([^\n]+)/)?.[1]||'';
   if(sig!==signedCommand(key+':'+v,c))return expired();
   id=key;rev=v;cmd=c;
  }else{
   const token=m.reply_to_message.text.match(/#QVCHI-([\w-]{12}):(\d+):([\w-]{12})/);
   if(!token||token[3]!==sign(token[1]+':'+token[2]))return expired();
   id=token[1];rev=token[2];
  }
  a=await state({rev,cancel:cmd==='x'});
  if(a.cancelled)return say('Đã hủy bộ ảnh.');
  if(!callback&&!a.invalid){
   const input=(m.text||'').trim(),parts=input.split(/\s+/);
   const missing=a.amounts.filter(x=>x==null).length;
   const note=input.match(/^l[ýy] do\s*:\s*(.+)$/iu)?.[1]?.trim();
   if(!missing&&a.amounts[0]!==a.amounts[1]&&note&&note.length<=160&&!note.includes('#QVCHI-')){
    reason=note;
    a=await state({rev,amounts:a.amounts,manual:true});
   }else if(parts.every(x=>/^[1-9]\d{0,12}$/.test(x))&&(parts.length===2||missing===1&&parts.length===1)){
    const amounts=parts.length===2?parts.map(Number):a.amounts.map(x=>x??Number(parts[0]));
    a=await state({rev,amounts,manual:true});
   }else hint='\nChưa nhận được câu trả lời hợp lệ. Vui lòng thử lại.';
  }
 }
 if(a.invalid||!a.amounts)return expired();
 const token=id+':'+a.rev;
 const btn=(text,c)=>({text,callback_data:'ea:'+token+':'+c+':'+signedCommand(token,c)});
 const [invoice,paid]=a.amounts,ok=invoice!=null&&paid!=null;
 const both='Hóa đơn: '+money(invoice)+'\nChuyển khoản (không phí): '+money(paid);
 const tag='\n#QVCHI-'+token+':'+sign(token);
 const cancel=btn('Hủy','x');
 const correct='\nĐể sửa, trả lời bằng hai số nguyên theo thứ tự hóa đơn và chuyển khoản, cách nhau một dấu cách.';
 if(!ok){
  const ask=invoice==null&&paid==null?'hai số tiền theo thứ tự trên, cách nhau một dấu cách':invoice==null?'số tiền hóa đơn còn thiếu':'số tiền chuyển khoản còn thiếu';
  return say('🟡 Chưa đọc đủ số tiền\n'+both+hint+'\nTrả lời bằng '+ask+' (đồng, chỉ dùng chữ số).'+tag,[[cancel]]);
 }
 const mismatch=invoice!==paid;
 const review=mismatch?(reason?'Lý do lệch: '+reason+'\n':'')+'🔴 Chuyển '+(paid>invoice?'thừa ':'thiếu ')+money(Math.abs(paid-invoice))+'\n'+both:'Số tiền: '+money(invoice);
 const help=hint+correct+(mismatch?'\nNếu lệch thực tế, trả lời “Lý do: …” (tối đa 160 ký tự).':'')+tag;
 if(mismatch&&!reason)return say(review+'\nTạm khóa lưu.'+help,[[cancel]]);
 const list=records(await rpc({op:'f11_read'}),'expense');
 if(/^\d+$/.test(cmd)){
  const i=Number(cmd),rows=list.slice(i,i+6).map(r=>[btn(r.label.slice(0,60),'p'+r.key)]);
  rows.push([...(i?[btn('Trước',String(i-6))]:[]),...(i+6<list.length?[btn('Sau',String(i+6))]:[]),cancel]);
  return say(review+'\n'+(list.length?'Kiểm tra số tiền và chọn phiếu chi':'Chưa có phiếu chi để gắn ảnh')+help,rows);
 }
 const r=list.find(v=>v.key===cmd.slice(1));
 if(!r)return expired();
 if(cmd[0]==='p')return say(review+'\nPhiếu chi: '+r.label+'\nGiữ nguyên trạng thái thanh toán.'+help,[[btn(invoice===paid?'Xác nhận lưu 2 ảnh':'Đã kiểm tra lệch, lưu 2 ảnh','s'+r.key)],[btn('Chọn lại','0'),cancel]]);
 if(cmd[0]!=='s')return expired();
 const images=[];
 for(const f of a.files){
  const input=await read(f.file,send,env);
  const {bytes,format}=await optimize(input);
  images.push({sourceHash:hash(input),format,data:bytes.toString('base64')});
 }
 if(images[0].data.length+images[1].data.length>7900000)throw Error('SIZE');
 const result=await rpc({op:'voucher_pair',id,rev:a.rev,actor:'tg:'+chatId,kind:'expense',ref:r.id,label:r.label+(reason?" · Lý do lệch: "+reason:""),images});
 return say((result.duplicate?'Đã lưu trước đó':'Đã lưu 2 ảnh')+' · '+r.label+'\n'+review+'\nGiữ nguyên trạng thái thanh toán.');
}
