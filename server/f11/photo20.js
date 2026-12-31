import {accountTag} from './directory.js';
import {matchWire,wireEnabled} from './transfer-first.js';
import {createHash,createHmac} from 'node:crypto';
import {amount,recognize} from '../expense-album.js';
import {download,voucher} from '../vouchers.js';
import {intake} from './cash-intake.js';
import {suffix} from './fund-labels.js';
import {googleRpc} from '../google-data.js';
import {project} from './ledger.js';

export function extractTransfer(raw,tag){
 const text=raw.normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d').toLowerCase();
 if(/khong thanh cong|that bai|dang xu ly|cho xu ly|da huy|pending|failed/.test(text))return {blocked:true};
 const start=text.search(/(?:chuyen (?:khoan|tien)|giao dich)\s+thanh cong/);
 if(start<0){const total=amount(text,false);return {value:total||amount(text,true),invoice:!!total||/hoa don|invoice/.test(text)}}
 const body=text.slice(start);
 const match=body.match(/(\d\d?\/\d\d?\/\d{4}\s+\d\d?:\d\d)(?:\s*[•·|*]\s*([\w./-]{4,80}))?/);
 const ref=body.match(/ma (?:giao dich|tham chieu|gd)\s*[:#]?\s*([\w./-]{4,80})/)?.[1]||match?.[2];
 const accounts=body.split('\n').filter(l=>!/[•:]/.test(l.split(/\d{8,19}/)[0])&&!/vnd|noi dung/.test(l)).flatMap(l=>l.match(/\b\d{8,19}\b/g)||[]);
 const lines=raw.slice(raw.search(/chuyển (tiền|khoản)|giao dịch/i)>=0?raw.search(/chuyển (tiền|khoản)|giao dịch/i):0).split('\n');
 const at=accounts.length===1?lines.findIndex(l=>l.includes(accounts[0])):-1;
 const candidate=lines[at-1]?.trim();
 const recipient=candidate&&/^[\p{L} ]{4,64}$/u.test(candidate)?candidate:undefined;
 const bank=at>=0?lines[at].split(accounts[0])[1]?.match(/^[^\p{L}]*([\p{L}]{2,28})/u)?.[1]:undefined;
 // Prefer the transfer description. Never pick the first of competing codes.
 const description=body.split(/\bnoi dung\b/).slice(1).join('\n')||body;
 const codes=[...description.matchAll(/\bqv[\s-]*(pt|pc|nb)[\s-]*((?:\d[ \t-]*){6}8(?:[ \t-]*\d){6,})\b/gi)];
 const ids=new Set(codes.map(m=>'QV'+m[1].toUpperCase()+m[2].replace(/\D/g,'')));
 const memo=ids.size===1?[...ids][0]:undefined;
 return {success:true,...(accounts.length===1&&typeof tag==='function'?{accountTag:tag(accounts[0])}:{}),memo,...(ids.size>1?{ambiguousMemo:true}:{}),recipient,bank,value:amount(body,true),reference:ref?.toUpperCase(),stamp:match?.[1],tail:accounts.length===1?accounts[0].slice(-4):null};
}
export async function recoverMemo(db,img,bytes,scan){
 if(!img.success||!img.value||img.ambiguousMemo||db.journal.some(p=>p.type==='wireRequest'&&img.memo&&p.memo.replace(' ','')===img.memo))return;
 if(!db.journal.some(p=>p.type==='wireRequest'&&p.plan?.amount===img.value))return;
 try{
  const codes=await (scan||(await import('./memo-retry.js')).rereadMemo)(bytes);
  if(codes.length!==1)return;
  const hits=db.journal.filter(p=>p.type==='wireRequest'&&p.memo.replace(' ','')===codes[0]);
  if(hits.length!==1||hits[0].plan.amount!==img.value)return;
  if(img.memo&&img.memo.slice(0,4)!==codes[0].slice(0,4))return;
  img.firstMemo=img.memo;img.memo=codes[0];img.reread=true;
  console.log('QV_MEMO_REREAD_MATCH');
 }catch{console.warn('QV_MEMO_REREAD_UNAVAILABLE')}
}
export async function albumWires(ctx,files,inputs,texts){
 const {env,chatId,send,rpc=googleRpc}=ctx;
 const db=await rpc({op:'f11_read'});
 for(const [i,text] of texts.entries()){
  const r=extractTransfer(text,env.QV_DIRECTORY_KEY||env.QV_BRIDGE_SECRET?n=>accountTag(n,env):null);
  const {mid,file}=files[i],hash=createHash('sha256').update(inputs[i]).digest('hex');
  const duplicate=[...db.journal,...db.ledger.events||[]].some(e=>e.amount&&[e.photo20?.hash,e.invoice24?.hash].includes(hash)||e.bankRef&&e.bankRef.toUpperCase()===r.reference);
  const img={...r,photo20:{hash,document:!!file.mime_type,fileId:file.file_id,stamp:r.stamp||''}};
  if(!duplicate)await recoverMemo(db,img,inputs[i]);
  if(!duplicate&&r.success&&img.memo&&await matchWire({...ctx,rpc,album:true,m:{message_id:mid}},db,img))continue;
  await send('sendMessage',{chat_id:chatId,reply_parameters:{message_id:mid,allow_sending_without_reply:true},text:duplicate?'Trùng ảnh hoặc mã giao dịch. Không ghi thêm.':'Chưa xác định được phiếu từ ảnh này. Kiểm tra riêng ảnh chuyển khoản. Chưa ghi sổ.'});
 }
 return true;
}
export const token20=(env,s)=>createHmac('sha256',env.TELEGRAM_WEBHOOK_SECRET).update(env.TELEGRAM_MANAGER_CHAT_ID+'|'+s).digest('base64url').slice(0,14);
export async function photoMenu({m,env,send,chatId,rpc=googleRpc,read=download,ocr=recognize}){
 let intro='',extra=[];
 try{
  const file=m.photo?.at(-1)||m.document;
  const bytes=await read(file,send,env);
  const [r]=await ocr([bytes],raw=>extractTransfer(raw,env.QV_DIRECTORY_KEY||env.QV_BRIDGE_SECRET?n=>accountTag(n,env):null)).catch(()=>[{}]);
  const hash=createHash('sha256').update(bytes).digest('hex');
  const db=await rpc({op:'f11_read'});
  const funds=db.branches.filter(b=>b.active).flatMap(b=>project(db,b.id).funds);
  const hits=funds.filter(f=>r.tail&&suffix(f,env)===r.tail);
  const duplicate=[...db.journal,...db.ledger.events||[]].some(e=>e.amount&&(e.photo20?.hash===hash||e.invoice24?.hash===hash)||e.bankRef&&e.bankRef.toUpperCase()===r.reference);
  if(duplicate)intro='🔴 Trùng ảnh hoặc mã giao dịch. Kiểm tra /quytien. Chưa ghi thêm.';
  else if(r.blocked)intro='🔴 Giao dịch chưa thành công hoặc cần kiểm tra. Không mở phiếu nạp.';
  else{
   const image={...r,photo20:{hash,document:!!m.document,fileId:file.file_id,stamp:r.stamp||''}};
   if(r.invoice){
    image.invoice24=image.photo20;delete image.photo20;
    image.warning='Hóa đơn · Chọn Chi để lập phiếu trước khi chuyển khoản.';
    await intake({m,env,send,chatId,rpc,image});return;
   }
   if(wireEnabled(env))await recoverMemo(db,image,bytes);
   if(wireEnabled(env)&&await matchWire({m,env,send,chatId,rpc},db,image))return;
   if(wireEnabled(env))image.warning='Chưa có phiếu chờ. Chọn Thu hoặc Chi để lập phiếu bổ sung.';
   if(r.tail&&hits.length!==1)image.warning='🟡 Chưa khớp tài khoản. Kiểm tra lại khi chọn quỹ.';
   await intake({m,env,send,chatId,rpc,image});
   return;
  }
 }catch{intro='🟡 Chưa đọc được ảnh. Có thể nhập tay bằng /napquy.'}
 return voucher({m,env,send,chatId,rpc,read,intro:intro+'\n\n',extra});
}
