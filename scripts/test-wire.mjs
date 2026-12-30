import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {parseTopup,role} from '../server/f11/topup-core.js';
import {finance11} from '../server/f11/service.js';
import {project,report} from '../server/f11/ledger.js';
import {markSlip,groupCopy} from '../server/slip-delivery.js';
import {describeSlip} from '../server/slips.js';
import {managerialSlip} from '../server/slip-summary.js';
const now=Date.parse('2026-12-30T02:00:00Z'),day='2026-12-30';
const db={branches:[{id:'b',active:true,name:'Bếp'}],revision:1,ledger:{sales:[],events:[]},journal:[{type:'fund',id:'chi',name:'Bank – Tài khoản chi',branch:'b',opening:50,kind:'bank'}]};
const states=new Map();
async function rpc(p){
 if(p.op==='tg_book_state'){
  const prev=states.get(p.key);
  if(p.read)return prev;
  assert.equal(prev?.step||0,p.expected);
  states.set(p.key,p.next);return true;
 }
 if(p.op==='f11_read')return structuredClone(db);
 assert.equal(p.op,'f11_append');
 if(p.revision!==db.revision)throw Error('VERSION_CONFLICT');
 db.journal.push(p.event);db.revision++;return {id:p.event.id};
}
import {handleTelegram} from '../api/telegram.js';
const env={QV_FINANCE11:'true',TELEGRAM_MANAGER_CHAT_ID:'123',TELEGRAM_GROUP_CHAT_ID:'-123',TELEGRAM_BOT_TOKEN:'999:dummy',TELEGRAM_WEBHOOK_SECRET:'x'.repeat(40)};
let seq=0,last,png;
const from={id:123,is_bot:false},chat={id:123,type:'private'};
async function tg(update){
 last=null;
 const request=new Request('https://test.invalid',{method:'POST',headers:{'x-telegram-bot-api-secret-token':env.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify(update)});
 await handleTelegram(request,{env,rpc,read:async()=>fs.readFileSync('scripts/fixtures/'+fixture),ocr:async(_,extract)=>[extract(sample)],send:async(method,p)=>{
  if(method==='sendPhoto')png=p.png;if(method==='sendMessage')last={...p,chat,message_id:++seq,from:{is_bot:true,id:999}};
  return {message_id:seq};
 }});
 return last;
}
const msg=(text,reply_to_message)=>tg({message:{message_id:++seq,from,chat,text,reply_to_message}});
function tap(name,parent=last){
 const b=parent.reply_markup.inline_keyboard.flat().find(b=>b.text.startsWith(name));
 assert.ok(b,parent.text);
 return tg({callback_query:{message:parent,from,id:String(++seq),data:b.callback_data}});
}
import fs from 'node:fs';
import {extractTransfer} from '../server/f11/photo20.js';
import {recognize} from '../server/expense-album.js';
const [recognized]=await recognize([fs.readFileSync('scripts/fixtures/chi1.png')],extractTransfer);
assert.equal(recognized.value,230000);
assert.equal(extractTransfer('Chuyển tiền không thành công').blocked,true);
db.journal[0].last4='1234';
let fixture='chi1.png';let sample='Chuyển tiền thành công\n3,000,000 VND\nMã giao dịch XYZ-2026\n123454565 • Bank';
const image=()=>tg({message:{message_id:++seq,from,chat,date:Math.floor(Date.now()/1000),photo:[{file_id:'file1',file_unique_id:'img'}]}});
const balance=()=>project(db,'b').funds[0].balance;
await msg('3tr');await tap('🟢 THU');await tap('Chủ quán');await tap('Đúng');
const p=db.journal.at(-1);
assert.equal(p.type,'wireRequest',last?.text);
assert.equal(balance(),50);
assert.ok(png?.length>10000);
assert.equal(last.reply_markup.inline_keyboard[0][0].copy_text.text,p.memo);
await msg('/phieucho');assert.match(last.text,/Phiếu chờ/);
sample='Chuyển tiền thành công\n3,000,000 VND\nMã giao dịch XYZ-2026\n123451234 • Bank\nNội dung '+p.memo;
await image();assert.match(last.text,/Đã đối chiếu/);assert.equal(balance(),50);
const yes=last;
await tap('Đúng');assert.equal(balance(),3000050,last.text);
const post=db.journal.at(-1);
assert.equal(post.wireCode,p.code);
assert.equal(describeSlip(db,post,1).code,p.code);
await tap('Đúng',yes);assert.equal(balance(),3000050);
await image();assert.match(last.text,/Trùng/);
console.log('PASS 23 private pending PNG, memo, matched proof, separate approval, consistent code and replay');
fixture='chi0.png';
await msg('20k');await tap('🔴 CHI');await tap('Chi khác');await tap('Lưu tài khoản');await msg('Test | Bank | 5678',last);await tap('Đúng');
const q=db.journal.at(-1);assert.equal(q.type,'wireRequest');
sample='Chuyển tiền thành công\n25,000 VND\n123451234 • Bank\n'+q.memo;
await image();assert.match(last.text,/Số tiền trên ảnh/);assert.equal(balance(),3000050);
await tap('Sai');assert.equal(balance(),3000050);
sample='Chuyển tiền thành công\n20,000 VND\n123455678 • Bank';
await image();await tap(q.code);await tap('Đối chiếu');await msg('Đã kiểm tra trên sao kê',last);
assert.equal(balance(),3000050);
await tap('Đúng');assert.equal(balance(),2980050,last.text);
await msg('/phieucho');assert.match(last.text,/Không có/);
console.log('PASS 23 mismatches held, manual reason, expense and owner confirmation');
await msg('2tr');await tap('🟢 THU');await tap('Chủ quán');
const old=last;await tap('Đúng');const cancel=last;
await tap('Hủy',old);assert.match(last.text,/phieucho/);
await tap('Hủy phiếu chờ',cancel);await tap('Xác nhận hủy');assert.equal(balance(),2980050);
await msg('/phieucho');assert.match(last.text,/Không có/);
const {createWirePayment,readPaymentQR}=await import('../server/invoice-payment.js');
const qr=await createWirePayment(p.memo,p.plan.amount,{QV_PAYMENT_BANK_NAME:'Test',QV_PAYMENT_BANK_BIN:'970415',QV_PAYMENT_ACCOUNT:'000000001234',QV_PAYMENT_ACCOUNT_NAME:'TEST ACCOUNT'});
assert.equal(readPaymentQR(Buffer.from(qr.qrDataUri.split(',')[1],'base64')).memo,p.memo);
console.log('PASS 23 pending cancellation, stale draft, QR amount and transfer memo');
