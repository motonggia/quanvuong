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
const env={QV_TRANSFER_FIRST:'false',QV_FINANCE11:'true',TELEGRAM_MANAGER_CHAT_ID:'123',TELEGRAM_GROUP_CHAT_ID:'-123',TELEGRAM_BOT_TOKEN:'999:dummy',TELEGRAM_WEBHOOK_SECRET:'x'.repeat(40)};
let seq=0,last;
const from={id:123,is_bot:false},chat={id:123,type:'private'};
async function tg(update){
 last=null;
 const request=new Request('https://test.invalid',{method:'POST',headers:{'x-telegram-bot-api-secret-token':env.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify(update)});
 await handleTelegram(request,{env,rpc,read:async()=>fs.readFileSync('scripts/fixtures/'+fixture),ocr:async(_,extract)=>[extract(sample)],send:async(method,p)=>{
  if(method==='sendMessage')last={...p,chat,message_id:++seq,from:{is_bot:true,id:999}};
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
let fixture='chi1.png';let sample='Chuyển tiền thành công\n3,000,000 VND\n20/01/2026 17:11 • XYZ-2026\n123454565 • Bank';
const image=()=>tg({message:{message_id:++seq,from,chat,date:Math.floor(Date.now()/1000),photo:[{file_id:'file1',file_unique_id:'img'}]}});
const balance=()=>project(db,'b').funds[0].balance;
await image();assert.match(last.text,/3tr/);
await tap('🟢 THU');await tap('Chủ quán');assert.match(last.text,/4565/);await tap('Bếp');assert.equal(balance(),50);
await tap('Sai');await msg('2tr | XYZ-2026',last);
assert.match(last.text,/2tr/);
const draft=last;
await tap('Đúng');assert.equal(balance(),2000050);
const posted=last;
await tap('Đúng',draft);assert.equal(balance(),2000050);
await image();assert.match(last.text,/Trùng/);
await tap('Sửa',posted);await msg('1tr | sai số',last);
await tap('Sai');assert.equal(balance(),2000050);
await tap('Sửa',posted);await msg('1tr | sai số',last);await tap('Đúng');assert.equal(balance(),1000050);
await tap('Hoàn',posted);await msg('nhầm quỹ',last);const confirm=last;
await tap('Đúng');assert.equal(balance(),50);
await tap('Đúng',confirm);assert.equal(balance(),50);
assert.equal(report(db,'b',db.journal.at(-1).day,db.journal.at(-1).day).profit,0);
assert.equal(report(db,'b',db.journal.at(-1).day,db.journal.at(-1).day).receipts,0);
console.log('PASS 20 private receipt OCR, draft, change, confirmation, duplicate, adjustment and reversal');
import {processSlips} from '../server/slip-jobs.js';
const event=db.journal.find(r=>r.type==='capital');
event.slipVersion=1;
const archived=[];
const bridge=async p=>{
 if(p.op==='voucher_list')return structuredClone(archived);
 if(p.op==='voucher_save'){archived.push(p);return {id:String(archived.length)}}
 return rpc(p);
};
let buttons;
await processSlips(bridge,env,{only:event.id,read:async()=>fs.readFileSync('scripts/fixtures/chi1.png'),render:async()=>Buffer.alloc(300),request:async(url,{body})=>{
 buttons=JSON.parse(body.get('reply_markup'));
 return {ok:true,json:async()=>({ok:true,result:{message_id:1}})};
}});
assert.equal(archived.length,2);
assert.equal(archived[0].ref,event.id);
assert.equal(archived[0].sourceHash,event.photo20.hash);
assert.equal(buttons.inline_keyboard[1][2].text,'Hủy phiếu');
console.log('PASS 20 proof and slip archival with isolated storage and private Telegram buttons');
await msg('chi 2tr');await tap('🔴 CHI');await tap('Chi vận hành');
await tap('Lưu tài khoản');await msg('Nhà cung cấp | Bank | 0099',last);
assert.equal(balance(),50);
await tap('Đúng');assert.match(last.text,/lần hai/);
await tap('Xác nhận lần hai');assert.equal(balance(),50-2000000);
assert.equal(db.journal.at(-1).partner20.tail,'0099');
await msg('3tr');await tap('🔴 CHI');await tap('Chi khác');
await tap('Nhà cung cấp');await tap('Hủy');assert.equal(balance(),50-2000000);
await msg('3,000,000');await tap('🟢 THU');await tap('Thu khác');
await tap('Bỏ qua');await tap('Đúng');assert.equal(balance(),1000050);
db.ledger.sales.push({branch:'b',id:'order',code:'DH01',amount:100000,paid:0});
await msg('100k');await tap('🟢 THU');await tap('Thu bán hàng');await tap('DH01');
await tap('Bỏ qua');await tap('Đúng');assert.equal(balance(),1100050);
assert.equal(project(db,'b').obligations[0].due,0);
console.log('PASS 20 Thu Chi wrong suffix, text, saved partner, overspend, cancel and order collection');
await tap('Hủy phiếu');await msg('nhầm đơn',last);await tap('Đúng');
assert.equal(project(db,'b').obligations[0].due,100000);
assert.equal(balance(),1000050);
console.log('PASS 20 payment cancellation restores order debt and fund');
for(const [i,title] of ['Mua hàng trả ngay','Chi định kỳ','Chi khác'].entries()){
 await msg('1k');await tap('🔴 CHI');await tap(title);
 await tap('Bỏ qua');if(i)await tap('Giao dịch khác');const choice=last;await tap('Đúng');await tap('Đúng',choice);
 assert.equal(balance(),1000050-(i+1)*1000);
}
db.journal.push({branch:'b',type:'bill',id:'invoice',note:'NCC01',amount:85000});
await msg('15k');await tap('🔴 CHI');await tap('Trả công nợ');await tap('NCC01');
await tap('Bỏ qua');await tap('Đúng');
assert.equal(project(db,'b').obligations.find(x=>x.id==='invoice').due,70000);
await msg('1k');await tap('🟢 THU');await tap('Nhận chuyển nội bộ');
assert.match(last.text,/Chưa có quỹ THU/);
await msg('1k');await tap('🟢 THU');await tap('Thu công nợ');await tap('DH01');
await tap('Bỏ qua');await tap('Đúng');
assert.equal(project(db,'b').obligations[0].due,99000);
db.journal.push({type:'fund',id:'thu',branch:'b',kind:'bank',name:'THU',opening:2000});
for(const [direction,title,ref] of [['🔴 CHI','Chuyển nội bộ','NB01'],['🟢 THU','Nhận chuyển nội bộ','NB02']]){
 await msg('1k');await tap(direction);await tap(title);await tap('Giao dịch khác');await tap('Đúng');
 assert.match(last.text,/Đã ghi sổ/);
}
assert.equal(project(db,'b').funds[1].balance,0);
console.log('PASS 20 all 11 options, supplier and customer debts, replay, one-way transfer');
const start=balance();
const capital22=async()=>{await msg('4tr');await tap('🟢 THU');await tap('Chủ quán')};
await capital22();await tap('Đúng');
assert.equal(balance(),start+4000000);
assert.equal(db.journal.at(-1).bankRef,undefined);
await capital22();assert.match(last.text,/Có thể đã ghi/);
await tap('Đã ghi rồi');assert.equal(balance(),start+4000000);
await capital22();await tap('Giao dịch khác');assert.equal(balance(),start+4000000);
await tap('Đúng');assert.equal(balance(),start+8000000);
await msg('/napquy');await tap('Chủ quán');await msg('4tr',last);await tap('Đã ghi rồi');
assert.equal(balance(),start+8000000);
console.log('PASS 22 optional reference, duplicate review, explicit independent confirmation, /napquy');
fixture='chi0.png';sample='Chuyển tiền thành công\n5,000,000 VND\n123451234 • Bank';
await image();await tap('🟢 THU');await tap('Chủ quán');
assert.match(last.text,/5tr/);assert.doesNotMatch(last.text,/#QVT/);
await tap('Đúng');assert.equal(balance(),start+13000000);
await image();assert.match(last.text,/Trùng/);
console.log('PASS 22 no bank ID on photo, no extra prompt, replay rejected');
