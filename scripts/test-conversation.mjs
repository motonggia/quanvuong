import assert from 'node:assert/strict';
import {project} from '../server/f11/ledger.js';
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
const env={QV_DIRECTORY_KEY:'k'.repeat(32),QV_FINANCE11:'true',TELEGRAM_MANAGER_CHAT_ID:'123',TELEGRAM_GROUP_CHAT_ID:'-123',TELEGRAM_BOT_TOKEN:'999:dummy',TELEGRAM_WEBHOOK_SECRET:'x'.repeat(40)};
let seq=0,last,png;
const from={id:123,is_bot:false},chat={id:123,type:'private'};
async function tg(update){
 last=null;
 const request=new Request('https://test.invalid',{method:'POST',headers:{'x-telegram-bot-api-secret-token':env.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify(update)});
 await handleTelegram(request,{env,rpc,modelFetch:async()=>{throw Error('unexpected model call')},send:async(method,p)=>{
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
const balance=()=>project(db,'b').funds[0].balance;
db.journal[0].opening=10000000;
db.ledger.sales=[{branch:'b',id:'s1',code:'DH01',customer:'3C',amount:7500000,paid:0}];
await msg('Lưu tài khoản chị Lan');await msg('Chị Lan | VietinBank | 000000123456 | TEST LAN',last);await tap('Lưu tài khoản');
await msg('Tìm tài khoản chị Lan');assert.match(last.text,/3456/);
const before=db.journal.length;
await msg('Chi cho chị Lan 2 triệu tiền nhập thịt');
assert.match(last.text,/MUA HÀNG/);assert.match(last.text,/8tr/);assert.match(last.text,/TEST LAN/);
await tap('Hủy');assert.equal(db.journal.length,before);
await msg('Hôm nay 3C trả 5 triệu tiền hàng');
assert.match(last.text,/DH01/);assert.match(last.text,/2,5tr/);assert.match(last.text,/15tr/);
await msg('Tài khoản chi còn bao nhiêu?');assert.match(last.text,/10tr/);
await msg('Ai đang nợ tôi nhiều nhất?');assert.match(last.text,/3C.*7,5tr/);
await msg('Chi tiền điện 850k');assert.match(last.text,/Chi vận hành/);
await tap('Bỏ qua');assert.match(last.text,/9,15tr/);
await msg('Chuyển 2tr từ thu sang chi');assert.match(last.text,/Chưa có quỹ THU/);
await msg('Chi cho chị Lan 2 triệu hoặc 3 triệu');assert.match(last.text,/một số tiền/);
await msg('Lập phiếu chi tiền điện');const ask=last;await msg('1,5 triệu',ask);
assert.match(last.text,/Chi vận hành/);
assert.equal(before,db.journal.length);assert.equal(balance(),10000000);
console.log('PASS 25 owner conversation, payee, debt, balance, transfer, missing and ambiguous amounts, no automatic posting');
await msg('Thu 3C 5 triệu');assert.match(last.text,/DH01/);
db.ledger.sales.push({...db.ledger.sales[0],id:'s2',code:'DH02'});
await msg('Thu 3C 5 triệu');assert.match(last.text,/Chọn khoản/);
await tap('DH02');assert.match(last.text,/DH02/);
await msg('/danhba');await tap('➕');await msg('Chị Lan | VCB | 000000123457 | TEST LAN',last);await tap('Lưu tài khoản');
await msg('Chi cho chị Lan 2 triệu nhập thịt');
assert.equal(last.reply_markup.inline_keyboard.flat().filter(x=>x.text.includes('Chị Lan')).length,2);
await msg('Chuyển 2tr từ chi sang thu');assert.match(last.text,/Chỉ hỗ trợ/);
await msg('Không chi cho chị Lan 2 triệu');assert.match(last.text,/Chưa lập/);
assert.equal(balance(),10000000);
console.log('PASS 25 duplicate payees, ambiguous debts, reverse transfer and negative intent');
await msg('Chi cho chị Lan 2 triệu tiền nhập thịt');await tap('Chị Lan · VietinBank');await tap('Đúng');
assert.equal(db.journal.at(-1).type,'wireRequest');
assert.equal(db.journal.at(-1).plan.amount,2000000);
assert.ok(png?.length>10000);
assert.equal(balance(),10000000);
console.log('PASS 25 natural draft to approved pending payment QR without posting');
await msg('Kiểm tra');assert.match(last.text,/kiểm tra mục/);
await tap('Phiếu chờ');assert.match(last.text,/phiếu chờ/i);
await msg('Phiếu');await tap('Phiếu chi');assert.ok(last.reply_markup.force_reply);
await msg('Lan 120k tiền điện',last);await tap('Chị Lan · VietinBank');assert.match(last.text,/TEST LAN/);
await msg('Sửa thành 230k',last);assert.match(last.text,/230k/);
await tap('Hủy');
await msg('Phiếu thu');assert.match(last.text,/Bạn thu/);
await msg('Hủy',last);assert.match(last.text,/hủy/);
await msg('Nhập kho');assert.match(last.text,/mặt hàng/);
await msg('Còn bao nhiêu tiền?');assert.match(last.text,/SỐ DƯ/);
console.log('PASS 43 private intents, text and buttons, edit draft and cancel');
await msg('Kiểm tra này');await msg('Phiếu chờ',last);assert.match(last.text,/phiếu chờ/i);
await msg('Ai đang nợ mình?');assert.match(last.text,/3C/);
await msg('Mình đang nợ ai?');assert.doesNotMatch(last.text,/3C/);
const {interpretOwner}=await import('../server/owner-intent.js');
const stockReply=await interpretOwner({text:'100 quả trứng, 5kg hành, 3kg ruốc',reply_to_message:{chat,from:{is_bot:true,id:999},text:'Nhập kho · Bạn nhập mặt hàng nào, số lượng và đơn vị bao nhiêu?'}},null,env,null,'123');
assert.equal(stockReply.text,'/nhapkho\n100 quả trứng\n5kg hành\n3kg ruốc');
