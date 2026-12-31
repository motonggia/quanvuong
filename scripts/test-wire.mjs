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
await msg('3tr');await tap('🟢 THU');await tap('Chủ quán');assert.match(last.text,/Nhập lý do/);await msg('Chi vận hành',last);await tap('Đúng');
const p=db.journal.at(-1);
assert.equal(p.type,'wireRequest',last?.text);
assert.equal(balance(),50);
assert.ok(png?.length>10000);
assert.equal(last.reply_markup.inline_keyboard[0][0].copy_text.text,p.memo);
await msg('/phieucho');assert.match(last.text,/Phiếu chờ/);
await tap(p.code);
assert.match(last.text,/Lý do nạp quỹ · Chủ quán bổ sung quỹ/);
assert.match(last.text,/Chưa có QR/);
const previous=db.journal.length;
const target={fund:p.plan.to,account:'000000001234',holder:'TEST ACCOUNT',name:'Test',bin:'970415'};
env.QV_RECEIVING_QR=JSON.stringify(target);
await tap('Xem lại phiếu');
const {PNG}=await import('pngjs');
const jsQR=(await import('jsqr')).default;
const pixels=PNG.sync.read(png);
const decoded=jsQR(new Uint8ClampedArray(pixels.data),pixels.width,pixels.height);
assert.ok(decoded?.data.includes(p.memo)&&decoded.data.includes('3000000')&&decoded.data.includes(target.account));
assert.equal(db.journal.length,previous);
assert.ok(!last.text.includes(target.account));
assert.equal(balance(),50);
await tap('Nhập lý do');await msg('Thanh toán nhà cung cấp',last);
assert.match(last.text,/Thanh toán nhà cung cấp/);
assert.equal(last.reply_markup.inline_keyboard[0][0].copy_text.text,p.memo);
assert.equal(db.journal.filter(e=>e.type==='wireRequest').length,1);
assert.equal(balance(),50);
delete env.QV_RECEIVING_QR;
console.log('PASS 26 existing receipt re-render, reason, decoded QR, no duplicate or balance change');
sample='Chuyển tiền thành công\n3,000,000 VND\nMã giao dịch XYZ-2026\n123451234 • Bank\nNội dung '+p.memo;
await image();assert.match(last.text,/Đã đối chiếu/);assert.equal(balance(),50);
const reportMessage=(item)=>({chat,message_id:123,reply_markup:{inline_keyboard:[[{text:'Duyệt',callback_data:'wf:inspect:'+item.id},{text:'Hủy',callback_data:'wf:cancel:'+item.id}]]}});
await tap('Duyệt',reportMessage(p));assert.match(last.text,/Đã đối chiếu/);assert.equal(balance(),50);
const yes=last;
await tap('Đúng');assert.equal(balance(),3000050,last.text);
const post=db.journal.at(-1);
assert.equal(post.wireCode,p.code);assert.match(post.note,/Thanh toán nhà cung cấp/);
assert.equal(describeSlip(db,post,1).code,p.code);
await tap('Đúng',yes);assert.equal(balance(),3000050);
await tap('Duyệt',reportMessage(p));assert.match(last.text,/đã đóng/);assert.equal(balance(),3000050);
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
await msg('2tr');await tap('🟢 THU');await tap('Chủ quán');assert.match(last.text,/Nhập lý do/);await msg('Chi vận hành',last);
const old=last;await tap('Đúng');const cancel=last;
await tap('Hủy',old);assert.match(last.text,/phieucho/);
await tap('Hủy',reportMessage(db.journal.findLast(x=>x.type==='wireRequest')));
assert.match(last.text,/Chỉ hủy/);assert.equal(balance(),2980050);
await tap('Xác nhận hủy');assert.equal(balance(),2980050);
await msg('/phieucho');assert.match(last.text,/Không có/);
const {createWirePayment,readPaymentQR}=await import('../server/invoice-payment.js');
const qr=await createWirePayment(p.memo,p.plan.amount,{QV_PAYMENT_BANK_NAME:'Test',QV_PAYMENT_BANK_BIN:'970415',QV_PAYMENT_ACCOUNT:'000000001234',QV_PAYMENT_ACCOUNT_NAME:'TEST ACCOUNT'});
assert.equal(readPaymentQR(Buffer.from(qr.qrDataUri.split(',')[1],'base64')).memo,p.memo);
console.log('PASS 23 pending cancellation, stale draft, QR amount and transfer memo');
await msg('/napquy');await tap('Chủ quán');await msg('6tr',last);assert.match(last.text,/Nhập lý do/);
await msg('Bổ sung dự phòng',last);assert.match(last.text,/Bổ sung dự phòng/);
await tap('Hủy');assert.equal(balance(),2980050);
console.log('PASS 26 /napquy reason and cancellation');
function checkMemo(kind){
 const w=db.journal.findLast(x=>x.type==='wireRequest');
 assert.equal(w.kind,kind);assert.equal(w.memoOnly,true);assert.equal(w.tail,'');
 assert.equal(last.reply_markup.inline_keyboard[0][0].copy_text.text,w.memo);
 const img=PNG.sync.read(png);
 assert.equal(jsQR(img.data,img.width,img.height)?.data,w.memo);
 return w;
}
await msg('/napquy');await tap('Chủ quán');await msg('42k',last);await msg('Vốn',last);
await tap('Không có số tài khoản');await tap('Đúng');
checkMemo('PT');
await msg('33k');await tap('🔴 CHI');await tap('Chi khác');await tap('Không có số tài khoản');await tap('Đúng');
const plain=checkMemo('PC');
fixture='chi1.png';
sample='Chuyển tiền thành công\n33,000 VND\nNGUYEN VAN A\n12345678 • Bank\nNội dung '+plain.memo;
const before=balance();
const {matchWire,wireAction}=await import('../server/f11/transfer-first.js');
const plainContext={rpc,env,chatId:'123',send:async(method,payload)=>{if(method==='sendMessage')last={...payload,chat};return {message_id:1}}};
await matchWire(plainContext,db,{...extractTransfer(sample),photo20:{fileId:'test32',hash:'c'.repeat(64),stamp:''}});
assert.match(last.text,/NGUYEN VAN A/);
assert.ok(!last.text.includes('12345678'));
const proof=db.journal.at(-1);
await wireAction({...plainContext,callback:{id:'fake',data:'wf:post:'+proof.id,message:last}});
assert.equal(balance(),before);
await wireAction({...plainContext,callback:{id:'verify',data:'wf:verify:'+proof.id,message:last}});
assert.match(last.text,/Đã xác nhận quỹ/);assert.equal(balance(),before);
await tap('Đúng · Ghi sổ');assert.equal(balance(),before-33000,last.text);
console.log('PASS 32 plain QR decoded on PT and PC, explicit recipient check before posting');
const sentence='Xuất 2 phiếu chi ko tài khoản. 200k 1 phiếu. Nội dung thưởng Tết Dương lịch';
const originalBalance=balance();
const wires=()=>db.journal.filter(e=>e.type==='wireRequest');
const count=wires().length;
await msg(sentence);assert.match(last.text,/400k/);
await tap('2 phiếu');assert.match(last.text,/Chi khác/);assert.match(last.text,/thưởng Tết Dương lịch/);
assert.equal(wires().length,count);
const approvePair=last;
await tap('Duyệt 2');assert.equal(wires().length,count+2,last?.text);
const pair=wires().slice(-2);
assert.notEqual(pair[0].memo,pair[1].memo);
assert(pair.every(p=>p.memoOnly&&p.plan.amount===200000&&p.plan.category.id==='other'));
await tap('Duyệt 2',approvePair);assert.equal(wires().length,count+2);
await msg(sentence);await tap('1 phiếu');await tap('Đổi loại chi');await tap('Chi vận hành');await tap('Duyệt 1');
assert.equal(wires().at(-1).plan.amount,400000,last?.text);
assert.equal(wires().at(-1).plan.category.id,'operation');
await msg(sentence);await tap('2 phiếu');await tap('Duyệt 2');assert.match(last.text,/tương tự/);await tap('Hủy nháp');
assert.equal(wires().length,count+3);
await msg('Xuất 2 phiếu chi ko tài khoản 200k nội dung thưởng');assert.match(last.text,/Chưa lập/);
assert.equal(balance(),originalBalance);
console.log('PASS 34 two separate codes or one combined expense, edit, duplicate, cancel, no posting');
const spoken='Tạo hai chú chi bộ số chi 200.000 nội dung là Tết dương lịch';
await msg(spoken);assert.match(last.text,/mỗi phiếu hay tổng/);
const clarify=last;
await tap('200k/phiếu');assert.match(last.text,/2 phiếu chi × 200k · Tổng 400k\nTết dương lịch/);
await tap('Hủy nháp');await tap('Tổng 200k',clarify);assert.match(last.text,/hết hạn/);
await msg(spoken);await tap('Tổng 200k');assert.match(last.text,/2 phiếu chi × 100k · Tổng 200k/);
await tap('Hủy nháp');assert.equal(balance(),originalBalance);assert.equal(wires().length,count+3);
console.log('PASS 34 speech ambiguity each vs total, cancel and stale');
const transferText=(memo,v='200,000')=>'Chuyển tiền thành công\n'+v+' VND\nNội dung '+memo;
for(const item of pair){
 const img=extractTransfer(transferText(item.memo));
 await matchWire(plainContext,db,{...img,photo20:{fileId:'sample',hash:item.id.repeat(2),stamp:''}});
 assert.ok(last.text.includes(item.code)&&last.text.includes('Khớp nội dung CK'),last.text);
 assert.equal(last.reply_markup.inline_keyboard[0][0].text,'Đúng quỹ và người nhận');
}
assert.equal(extractTransfer(transferText(pair.map(x=>x.memo).join(' '))).memo,undefined);
const pt={...p,id:'a'.repeat(32),code:'PT-010126-8000099',memo:'QV PT0101268000099',plan:{...p.plan,amount:10000000}};
const testDb={...db,journal:[...db.journal,pt]};
for(const tail of [null,'9999']){
 const img=extractTransfer(transferText('QV PT010126 8000099','10,000,000'));
 await matchWire({...plainContext,rpc:async x=>{if(x.op==='f11_read')return testDb;return {ok:true}}},testDb,{...img,tail,photo20:{fileId:'test',hash:'9'.repeat(64),stamp:''}});
 assert.match(last.text,/Khớp nội dung CK/);
 assert.equal(last.reply_markup.inline_keyboard[0][0].text,'Đúng · Ghi sổ',last.text);
}
assert.equal(balance(),originalBalance);
console.log('PASS 37 two equal expenses and one receipt by memo, ambiguous codes rejected, no automatic posting');
{
 const messages=[],files=[],items=[pt,...pair];
 const texts=items.map((item,i)=>transferText(item.memo,i?'200,000':'10,000,000'));
 const albumRpc=async x=>{
  if(x.op==='expense_album'){
   if(files.length===2)return {invalid:true};
   files.push(x.add);return {files};
  }
  if(x.op==='f11_read')return structuredClone(testDb);
  if(x.op==='f11_append'){testDb.journal.push(x.event);return {id:x.event.id}}
  return rpc(x);
 };
 const deliver=async update=>handleTelegram(new Request('https://test.invalid',{method:'POST',headers:{'x-telegram-bot-api-secret-token':env.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify(update)}),{env,rpc:albumRpc,read:async file=>Buffer.from(file.file_id),ocr:async inputs=>inputs.map(b=>texts[Number(b.toString())]),send:async(method,obj)=>{if(method==='sendMessage')messages.push({...obj,chat,message_id:++seq});return {message_id:seq}}});
 for(const i of [0,1,2])await deliver({message:{chat,from,message_id:++seq,media_group_id:'test38',photo:[{file_id:String(i)}]}});
 const links=messages.filter(m=>m.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data?.startsWith('wf:link'));
 assert.equal(links.length,3,JSON.stringify(messages.map(x=>x.text)));
 for(const [i,message] of links.entries()){
  assert.ok(message.text.includes(items[i].code));
  await deliver({callback_query:{from,id:String(++seq),message,data:message.reply_markup.inline_keyboard[0][0].callback_data}});
  assert.match(messages.at(-1).text,/Khớp nội dung CK/);
 }
 assert.equal(balance(),originalBalance);
 console.log('PASS 38 owner album routes three transfers to separate reviews, no posting');
}
{
 env.QV_DIRECTORY_KEY='test'.repeat(12);
 const instruction='Tạo phiếu chi 10tr với số tài khoản \n\n0123456719 MB bank\nNguyễn Văn Mẫu';
 const before=balance(),saved=()=>db.journal.filter(x=>x.type==='payee24').length,n=saved();
 await msg(instruction);assert.match(last.text,/Lưu tài khoản/);await tap('Hủy');assert.equal(saved(),n);
 await msg(instruction);await tap('Chỉ dùng');await tap('Chi khác');await msg('Chi mẫu',last);
 assert.match(last.text,/10tr/);await tap('Đúng');await tap('Xác nhận lần hai');
 const w=wires().at(-1);assert.ok(w.once,last.text);assert.equal(saved(),n);
 const {oneOff}=await import('../server/f11/directory.js');
 const frame=PNG.sync.read(png);
 const qrText=jsQR(new Uint8ClampedArray(frame.data),frame.width,frame.height)?.data;
 assert.ok(qrText?.includes('0123456719')&&qrText.includes('10000000')&&qrText.includes(w.memo));
 assert.equal(oneOff(w.once,env).account,'0123456719');
 assert.equal(w.plan.amount,10000000);assert.equal(balance(),before);
 await msg(instruction);await tap('Lưu vào');assert.equal(saved(),n+1);await tap('Hủy');
 await msg(instruction);assert.match(last.text,/Chọn loại chi/);assert.equal(saved(),n+1);
 assert.ok(!JSON.stringify(db).includes('0123456719'));
 console.log('PASS 39 inline bank expense, leading zero, one-off QR, save, reuse and cancel');
}
{
 const before=balance(),count=wires().length;
 await msg('Chi 120k cho Nguyễn Văn Mẫu, nội dung tiền điện');
 assert.match(last.text,/CHI VẬN HÀNH/);assert.match(last.text,/Duyệt|đề xuất/);
 await tap('Quay lại');await tap('Chi khác');assert.match(last.text,/CHI KHÁC/);await tap('Hủy');
 await msg('Tạo phiếu chi 120k với số tài khoản\n0123456720 MB bank\nNguyễn Văn Test\nNội dung thưởng Tết');
 await tap('Chỉ dùng');assert.match(last.text,/CHI KHÁC/);await tap('Hủy');
 const {intake}=await import('../server/f11/cash-intake.js');
 let payload='';
 const simulate=async result=>intake({m:{message_id:++seq,text:'Chi 120k cho Nguyễn Văn Mẫu, nội dung bảo trì thiết bị'},chatId:'123',env:{...env,DEEPSEEK_API_KEY:'mock'},rpc,send:async(_,p)=>{last=p},modelFetch:async(_,opts)=>{payload=opts.body;return Response.json({choices:[{finish_reason:'stop',message:{content:result}}]})}});
 await simulate('operation');assert.match(last.text,/CHI VẬN HÀNH/);
 assert.match(payload,/bao tri/);assert.doesNotMatch(payload,/120k|Nguyễn|01234567|MBBank/);
 await simulate('post');assert.match(last.text,/Chọn loại chi/);
 assert.equal(wires().length,count);assert.equal(balance(),before);
 console.log('PASS 40 private expense shortcut, sanitized AI classification, invalid output fallback, no posting');
}
{
 const {recoverMemo}=await import('../server/f11/photo20.js');
 const {rereadMemo}=await import('../server/f11/memo-retry.js');
 const {default:sharp}=await import('sharp');
 const receipt=await sharp(Buffer.from('<svg width="576" height="720"><rect width="100%" height="100%" fill="white"/><g font-size="21" fill="#101726"><text x="70" y="345">10,000,000 VND</text><text x="50" y="580">Nội dung</text><text x="267" y="580">QV PC3112268000085</text></g></svg>')).jpeg({quality:78}).toBuffer();
 const codes=await rereadMemo(receipt);
 assert.deepEqual(codes,['QVPC3112268000085']);
 const sampleDb={journal:[{type:'wireRequest',memo:'QV PC3112268000085',plan:{amount:10000000}},...pair]};
 const wrong=extractTransfer(transferText('QV PC5112268000085','10,000,000'));
 await recoverMemo(sampleDb,wrong,receipt,async()=>codes);
 assert.equal(wrong.memo,codes[0]);
 for(const reads of [[],pair.map(x=>x.memo.replace(' ','')),codes]){
  const unknown=extractTransfer(transferText('QV PC0101268999999'));
  await recoverMemo(sampleDb,unknown,receipt,async()=>reads);
  assert.ok(!unknown.reread);
 }
 const original={photo:[{file_id:'old'}],from,chat,message_id:++seq};
 sample=transferText(pair[1].memo);
 await handleTelegram(new Request('https://test.invalid',{method:'POST',headers:{'x-telegram-bot-api-secret-token':env.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify({message:{message_id:++seq,from,chat,text:'/khopphieu',reply_to_message:original}})}),{env,rpc,read:async()=>receipt,ocr:async(_,extract)=>[extract(sample)],send:async(_,p)=>{last=p}});
 assert.ok(last.text.includes(pair[1].code),last.text);
 assert.equal(balance(),originalBalance);
 console.log('PASS 41 memo crop OCR, unmatched first pass, ambiguity, amount guard and original photo reply');
}
