import {createHash,createHmac} from 'node:crypto';
import {amount,recognize} from '../expense-album.js';
import {download,voucher} from '../vouchers.js';
import {money} from '../reports/format.js';
import {suffix,fundName} from './fund-labels.js';
import {googleRpc} from '../google-data.js';
import {project} from './ledger.js';
import {role} from './topup-core.js';

export function extractTransfer(raw){
 const text=raw.normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d').toLowerCase();
 if(/khong thanh cong|that bai|dang xu ly|cho xu ly|da huy|pending|failed/.test(text))return {blocked:true};
 const start=text.search(/(?:chuyen (?:khoan|tien)|giao dich)\s+thanh cong/);
 if(start<0)return {value:amount(text,true)};
 const body=text.slice(start);
 const match=body.match(/(\d\d?\/\d\d?\/\d{4}\s+\d\d?:\d\d)(?:\s*[•·|*]\s*([\w./-]{4,80}))?/);
 const ref=body.match(/ma (?:giao dich|tham chieu|gd)\s*[:#]?\s*([\w./-]{4,80})/)?.[1]||match?.[2];
 const accounts=body.split('\n').filter(l=>!/[•:]/.test(l.split(/\d{8,19}/)[0])&&!/vnd|noi dung/.test(l)).flatMap(l=>l.match(/\b\d{8,19}\b/g)||[]);
 return {value:amount(body,true),reference:ref?.toUpperCase(),stamp:match?.[1],tail:accounts.length===1?accounts[0].slice(-4):null};
}
export const token20=(env,s)=>createHmac('sha256',env.TELEGRAM_WEBHOOK_SECRET).update(env.TELEGRAM_MANAGER_CHAT_ID+'|'+s).digest('base64url').slice(0,14);
export async function photoMenu({m,env,send,chatId,rpc=googleRpc,read=download,ocr=recognize}){
 let intro='',extra=[];
 try{
  const file=m.photo?.at(-1)||m.document;
  const bytes=await read(file,send,env);
  const [r]=await ocr([bytes],extractTransfer);
  const hash=createHash('sha256').update(bytes).digest('hex');
  const db=await rpc({op:'f11_read'});
  const funds=db.branches.filter(b=>b.active).flatMap(b=>project(db,b.id).funds);
  const hits=funds.filter(f=>r.tail&&suffix(f,env)===r.tail);
  const duplicate=[...db.journal,...db.ledger.events||[]].some(e=>e.bankRef&&(e.photo20?.hash===hash||e.bankRef.toUpperCase()===r.reference));
  if(duplicate)intro='🔴 Trùng ảnh hoặc mã giao dịch. Kiểm tra /quytien. Chưa ghi thêm.';
  else if(r.blocked)intro='🔴 Giao dịch chưa thành công hoặc cần kiểm tra. Không mở phiếu nạp.';
  else if(r.tail&&(hits.length!==1||role(hits[0])!=='CHI'))intro='🟡 Chưa khớp duy nhất quỹ CHI • '+r.tail+'. Kiểm tra tài khoản nhận.';
  else{
   const key=token20(env,'receipt:'+m.message_id+':'+hash);
   const next={step:1,photo20:{hash,fileId:file.file_id,stamp:r.stamp||''},value:r.value,reference:r.reference,tail:r.tail};
   await rpc({op:'tg_book_state',actor:'tg:'+chatId,key,expected:0,next});
   intro=['■ KIỂM TRA ẢNH ■','▪ '+(r.value?money(r.value):'Chưa xác định số tiền'),'▪ '+(r.reference||'Chưa xác định mã giao dịch'),r.stamp&&'▪ '+r.stamp,hits.length?'▪ '+fundName(hits[0],env):'🟡 Chưa xác định tài khoản nhận','🟡 Chưa ghi sổ. Chỉ chọn nạp khi tiền đã vào quỹ CHI.'].filter(Boolean).join('\n');
   extra=[[{text:'Nạp tiền · Chọn nguồn',callback_data:'pic:'+key}]];
  }
 }catch{intro='🟡 Chưa đọc được ảnh. Có thể nhập tay bằng /napquy.'}
 return voucher({m,env,send,chatId,rpc,read,intro:intro+'\n\n',extra});
}
