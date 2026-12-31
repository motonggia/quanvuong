import assert from 'node:assert/strict';
import sharp from 'sharp';
import {voucher,records,optimize} from '../server/vouchers.js';
import {createInvoicePayment,readPaymentQR} from '../server/invoice-payment.js';
import {handleOrders} from '../api/orders.js';
import {handleTelegram} from '../api/telegram.js';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createHash,randomUUID} from 'node:crypto';

const p=await createInvoicePayment('QV20261228-001',340000,{QV_PAYMENT_BANK_NAME:'VietinBank',QV_PAYMENT_BANK_BIN:'970415',QV_PAYMENT_ACCOUNT:'000000000001',QV_PAYMENT_ACCOUNT_NAME:'TEST ACCOUNT'});
const qr=Buffer.from(p.qrDataUri.split(',')[1],'base64');
const image=await sharp({create:{width:1100,height:1500,channels:3,background:'white'}}).composite([{input:qr}]).png({compressionLevel:0}).toBuffer();
const out=await optimize(image);
assert.equal(out.format,'webp');
assert.deepEqual(readPaymentQR(await sharp(out.bytes).png().toBuffer()),readPaymentQR(image));
assert.equal((await sharp(out.bytes).metadata()).width,1100);
await assert.rejects(optimize(Buffer.from('invalid')));
console.log('PASS WebP full resolution and decoded QR',image.length,out.bytes.length);
const db={inbound:[{id:'NK'}],ledger:{sales:[{id:'order1',amount:123}],events:[{type:'receipt',id:'R'}]},journal:[{type:'expense',id:'X'}]};
for(const k of ['inbound','income','expense','order'])assert.equal(records(db,k).length,1);

const rows=[],files=new Map(),privateFile={getSharingAccess:()=>1,getEditors:()=>[],getViewers:()=>[]};
const folder={...privateFile,getFoldersByName:()=>({hasNext:()=>false}),createFolder:()=>folder,createFile:bytes=>{
 const id=randomUUID(),file={...privateFile,getId:()=>id,isTrashed:()=>false,getBlob:()=>({getBytes:()=>bytes})};
 files.set(id,file);return file;
}};
const context=vm.createContext({Utilities:{DigestAlgorithm:{SHA_256:1},computeDigest:(_,v)=>createHash('sha256').update(v).digest(),getUuid:randomUUID,base64Decode:b=>Buffer.from(b,'base64'),base64Encode:b=>b.toString('base64'),newBlob:b=>b},DriveApp:{Access:{PRIVATE:1},getFileById:id=>files.get(id)},Sheets:{Spreadsheets:{batchUpdate:({requests})=>rows.push(...requests)}}});
vm.runInContext(readFileSync('backend-reference/apps-script/Code.gs','utf8'),context);
Object.assign(context,{archiveFolder:()=>folder,localString:d=>d.toISOString(),dynamicTab:()=>({getLastRow:()=>rows.length+1,getRange:()=>({getValues:()=>rows}),getParent:()=>({getId:()=>1})}),audit:(...args)=>[0,...args.slice(0,5),JSON.stringify(args[5])]});
const rpc=async p=>p.op==='f11_read'?db:context.voucherStore(p);
const env={TELEGRAM_MANAGER_CHAT_ID:'123',TELEGRAM_GROUP_CHAT_ID:'-1001',TELEGRAM_WEBHOOK_SECRET:'a'.repeat(40)};
const m={message_id:45,date:Math.floor(Date.now()/1000),from:{id:123,is_bot:false},chat:{id:123,type:'private'},photo:[{file_id:'test',file_unique_id:'abcd'}]};
let last,downloads=0;
const send=async(method,payload)=>{last=payload;return {message_id:46}};
const go=async data=>voucher({env,rpc,send,chatId:'123',m:data?null:m,callback:data?{data,id:'cb',message:{message_id:46,reply_to_message:m}}:null,read:async()=>{downloads++;return image}});
const button=i=>last.reply_markup.inline_keyboard[i][0].callback_data;
await go();await go(button(3));await go(button(0));const save=button(0);
assert.equal(downloads,0);assert.ok(save.length<=64);
await go(save+'x');assert.equal(downloads,0);
await go(save);assert.match(last.text,/Đã lưu chứng từ/);
await go(save);assert.equal(rows.length,1);assert.equal(files.size,1);
const docs=await rpc({op:'voucher_list'});assert.equal(docs[0].ref,'order1');assert.ok(!docs[0].file);
assert.throws(()=>context.voucherStore({op:'voucher_save',actor:'test',kind:'expense',ref:'X',label:'other',format:'webp',sourceHash:'a'.repeat(64),data:out.bytes.toString('base64')}),/DUPLICATE_VOUCHER/);
process.env.QV_FINANCE11_OWNER='owner';
const get=(username,action)=>handleOrders(new Request('https://test.invalid/api/orders?action='+action,{headers:{cookie:'qv_session='+'a'.repeat(64)}}),()=>({DB:{prepare:()=>({bind:()=>({first:()=>({role:'admin',username})})})},googleRpc:rpc}));
assert.equal((await get('other','vouchers')).status,403);
const res=await get('owner','voucher&download=1&id='+docs[0].id);
assert.match(res.headers.get('content-disposition'),/attachment/);
assert.deepEqual(Buffer.from(await res.arrayBuffer()),out.bytes);
const request=message=>new Request('https://test.invalid/api/telegram',{method:'POST',headers:{'x-telegram-bot-api-secret-token':env.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify({message})});
last=null;await handleTelegram(request({...m,chat:{type:'group',id:-1001}}),{env,send,rpc});assert.equal(last,null);
await handleTelegram(request(m),{env,send,rpc});assert.equal(last.reply_markup.inline_keyboard.length,5);
console.log('PASS private Telegram, four transaction kinds, signed confirmation, Drive audit, deduplication and web owner download');

import {expenseAlbum,amount,recognize} from '../server/expense-album.js';
const cache=new Map();
context.CacheService={getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})};
const bridge=async p=>p.op==='f11_read'?db:context.operate(p);
const images=[0,1].map(i=>readFileSync('scripts/fixtures/chi'+i+'.png'));
assert.deepEqual(await recognize(images),[234500,230000]);
assert.equal(amount('Số tiền: 230.000 VND\nPhí: 3.000 VND',true),230000);
assert.equal(amount('Tổng tiền: 123\nPhải trả: 345',false),null);
const photo=i=>({...m,media_group_id:'album',message_id:51+i,photo:[{file_id:String(i)}]});
const album=(msg,data)=>expenseAlbum({env,send,rpc:bridge,chatId:'123',m:msg,callback:data?{data,id:'cb',message:last}:null,read:async f=>images[Number(f.file_id)]});
last=null;await album(photo(1));await album(photo(1));assert.match(last.text,/Đã nhận 1 ảnh/);
await album(photo(0));assert.match(last.text,/thiếu 4.500/);
assert.equal(last.reply_markup.inline_keyboard.flat().length,1);
assert.match(last.text,/Tạm khóa/);
await album({text:'Lý do: trả trước',reply_to_message:last});
const pick=button(0);await album(null,pick);const stale=button(0);
assert.ok(stale.length<=64);assert.equal(rows.length,1);
await album({text:'234500 234500',reply_to_message:last});assert.doesNotMatch(last.text,/🟢|🔴|🟡|Khớp/);assert.equal(last.text.split('234.500đ').length,2);
const next=button(0);await album(null,stale);assert.equal(rows.length,1);
await album(null,next);const confirm=button(0);await album(null,confirm);
assert.equal(files.size,3);assert.equal(rows.length,3);
await album(null,confirm);assert.equal(rows.length,3);
const pair=rows.slice(1).map(r=>JSON.parse(r[6]));
assert.equal(pair[0].pair,pair[1].pair);assert.equal(pair[0].ref,'X');assert.equal(pair[1].difference,0);
assert.equal(pair[0].manual,true);assert.deepEqual(db.journal,[{id:'X',type:'expense'}]);
console.log('PASS expense album Vietnamese OCR, mismatch, correction, stale buttons, private pair and unchanged ledger');
for(const [i,values] of [[null,230000],[230000,null],[null,null],[200000,230000]].entries()){
 const run=(m,data)=>expenseAlbum({m,callback:data?{data,id:'cb',message:last}:null,chatId:'123',env,send,rpc:bridge,read:async f=>sharp(images[Number(f.file_id)]).resize(650).png().toBuffer(),ocr:async()=>values});
 for(const j of [0,1])await run({...photo(j),media_group_id:'new'+i});
 if(i<3){
  assert.match(last.text,/🟡/);
  await run({text:i===2?'230000 230000':'230000',reply_to_message:last});
  assert.match(last.text,/Số tiền: 230.000đ/);assert.doesNotMatch(last.text,/🟡|🔴/);
 }else{
  assert.match(last.text,/thừa 30.000/);
  await run({text:'Lý do: thanh toán kèm phí giao hàng',reply_to_message:last});
  await run(null,button(0));
  const valid=last,savePair=button(0);
  last={text:'Lý do lệch: giả'};
  await run(null,savePair);assert.equal(rows.length,3);
  last=valid;await run(null,savePair);
  assert.equal(rows.length,5);
  for(const row of rows.slice(-2))assert.match(JSON.parse(row[6]).label,/kèm phí giao hàng/);
 }
}
console.log('PASS quiet match, missing amounts, mismatch lock, signed reason saved on both vouchers');
const retryMsg=i=>({...m,text:'/doichieu',message_id:100+i,reply_to_message:photo(i)});
await handleTelegram(request(retryMsg(0)),{env,send,rpc:bridge});
assert.match(last.text,/Đã nhận 1 ảnh cũ/);
await handleTelegram(request(retryMsg(0)),{env,send,rpc:bridge});
assert.match(last.text,/Ảnh này đã nhận/);
await expenseAlbum({m:retryMsg(1),retryAlbum:true,env,send,rpc:bridge,chatId:'123',read:async f=>images[Number(f.file_id)]});
assert.match(last.text,/thiếu 4.500/);
assert.equal(rows.length,5);
await handleTelegram(request({...retryMsg(0),reply_to_message:{...photo(0),from:{id:999}}}),{env,send,rpc:bridge});
assert.match(last.text,/Chọn Trả lời/);
console.log('PASS expense retry on original album replies, no automatic save');
const plainPair={...photo(1),media_group_id:undefined,reply_to_message:{...photo(0),media_group_id:undefined}};
const fakeRead=async f=>images[Number(f.file_id)];
await expenseAlbum({m:plainPair,pairReply:true,env,send,rpc:bridge,chatId:'123',read:fakeRead});
assert.match(last.text,/thiếu 4.500/);
await handleTelegram(request({...m,text:'/doichieu',photo:undefined}),{env,send,rpc:bridge});
assert.match(last.text,/không cần gõ lệnh/);
const {ownerCommands}=await import('../server/telegram-owner.js');
assert.ok(ownerCommands.some(c=>c.command==='doichieu'));
const invoked=[];
await handleTelegram(request(plainPair),{env,send,rpc:async p=>{invoked.push(p.add.mid);return {skip:true}}});
assert.deepEqual(invoked,[51,52]);
assert.equal(rows.length,5);
console.log('PASS photo-first expense reply without command and optional menu');
import {balanceValue,groupBalance} from '../server/group-balance.js';
assert.equal(balanceValue('Số dư khả dụng\n1.234.567 VND'),1234567);
assert.equal(balanceValue('Số dư: 0 đ'),0);
assert.equal(balanceValue('Số dư: 100\nSố dư khả dụng: 200'),null);
assert.equal(balanceValue('Số tiền: 123456'),null);
const groupEnv={...env,QV_FINANCE11:'true',TELEGRAM_BOT_TOKEN:'456:mock'};
const source={...m,chat:{type:'supergroup',id:-1001}};
const groupDb={branches:[{active:true,id:'b',name:'Branch'}],ledger:{sales:[]},journal:[{branch:'b',type:'fund',kind:'bank',id:'f',name:'Bank',opening:120},{branch:'b',type:'expense',from:'f',amount:20}]};
let reads=0;
const groupRpc=async p=>{assert.equal(p.op,'f11_read');reads++;return groupDb};
const g={env:groupEnv,chatId:'-1001',send,rpc:groupRpc};
const commandMsg={...source,photo:undefined,text:'/sodu@QuanVuongKhoOrderBot',reply_to_message:source};
await groupBalance({...g,m:commandMsg,read:async()=>images[0],ocr:async(_,extract)=>[extract('Số dư: 100 đ')]});
assert.match(last.text,/100đ/);
const selectBank=button(0);
assert.ok(selectBank.length<=64);
const cb={from:m.from,id:'cb',message:{...source,photo:undefined},data:selectBank};
const groupCallback=from=>handleTelegram(new Request('https://test.invalid/api/telegram',{method:'POST',headers:{'x-telegram-bot-api-secret-token':env.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify({callback_query:{...cb,from}})}),g);
await groupCallback({...m.from,id:999});assert.equal(reads,1);
await groupCallback(m.from);assert.match(last.text,/Khớp số dư/);
await handleTelegram(request({...commandMsg,text:'0',reply_to_message:{from:{id:456,is_bot:true},text:last.text}}),g);
cb.data=button(0);
await groupCallback(m.from);assert.match(last.text,/thấp hơn sổ 100đ/);
assert.equal(groupDb.journal.length,2);
console.log('PASS group balance owner-only read-only, zero, ambiguous OCR and current balance');
const oldPrompt={message_id:88,from:{is_bot:true,id:456},chat:source.chat,text:'Chọn Trả lời trên ảnh số dư của bạn và gửi /sodu@QuanVuongKhoOrderBot. Chỉ đối chiếu, không ghi sổ.'};
await handleTelegram(request({...commandMsg,reply_to_message:undefined}),g);
assert.equal(last.reply_markup.force_reply,true);
assert.match(last.text,/Lệnh chưa kèm ảnh/);
for(const prompt of [oldPrompt,{...oldPrompt,text:last.text}]){
 const child={...commandMsg,text:'100',reply_to_message:prompt};
 await handleTelegram(request(child),g);
 assert.match(last.text,/100đ/);
 cb.data=button(0);await groupCallback(m.from);
 assert.match(last.text,/Khớp số dư/);
 await groupBalance({...g,m:{...source,reply_to_message:prompt},read:async f=>{assert.equal(f.file_id,'test');return images[0]},ocr:async(_,extract)=>[extract('Số dư: 0 đ')]});
 assert.match(last.text,/kiểm tra: 0đ/);
}
const before=reads;
await handleTelegram(request({...commandMsg,text:'100',reply_to_message:{...oldPrompt,from:{is_bot:true,id:999}}}),g);
assert.equal(reads,before);
console.log('PASS balance recovery via old and new Telegram prompts, owner only');
import {groupBooks} from '../server/group-books.js';
import {project} from '../server/f11/ledger.js';
const bookDb={branches:[{name:'Quán',id:'A',active:true}],ledger:{events:[],sales:[]},journal:[{type:'policy',branch:'A',effective:'2020-01-01',zone:'Asia/Ho_Chi_Minh',cutoff:'00:00'},{type:'categories',branch:'A',categories:[{name:'Phí',id:'operation'}]}]};
Object.assign(context,{snapshot:()=>({ids:[0,1,2]}),sha:()=>randomUUID(),requestMarker:()=>['marker']});
const bookRpc=async p=>{
 if(p.op==='f11_read')return structuredClone({...bookDb,revision:rows.length+1});
 if(p.op==='f11_append'){assert.equal(p.revision,rows.length+1);bookDb.journal.push(p.event);return {id:p.event.id}}
 const res=context.operate(p);
 if(p.op==='tg_book_pair')bookDb.journal.push(p.event);
 return res;
};
assert.equal(await bookRpc({op:'tg_book_version'}),1);
let mid=200;
const input=async(text='',action,amounts=[230000,230000])=>{
 const parent={...last,message_id:mid++,from:{id:456,is_bot:true}};
 const message={...source,message_id:mid++,text,photo:text?undefined:[{file_id:String(mid),file_unique_id:String(mid)}],reply_to_message:parent};
 await groupBooks({...g,rpc:bookRpc,m:action?undefined:message,callback:action?{id:'c',data:action,message:parent}:undefined,ocr:async()=>amounts,read:async f=>sharp(images[0]).resize(300+Number(f.file_id)).png().toBuffer()});
};
await input('/dauky');await input('',null,[500000]);await input('',button(0));await input('Quỹ A');
assert.equal(bookDb.journal.length,2);
const open=button(0);await input('',open);await input('',open);assert.equal(bookDb.journal.length,3);
await input('/dauky');await input('',null,[0]);await input('',button(0));await input('quỹ a');assert.match(last.text,/đã tồn tại/);
const beginExpense=async()=>{
 await input('/phieuchi');await input();await input('',null,[235000,230000]);
 assert.match(last.text,/Tạm khóa/);await input('Lý do: giảm giá');await input('',button(0));
};
await beginExpense();await input('Chi vận hành | HD001 | REF001 | 1');
const commit=button(0),prior=rows.length;
assert.equal(bookDb.journal.length,3);await input('',commit);
assert.match(last.text,/Đã ghi sổ/);
assert.equal(rows.slice(prior).filter(r=>r[3]==='voucher').length,2);
assert.equal(rows.slice(prior).filter(r=>r[3]==='finance11').length,1);
await input('',commit);assert.equal(project(bookDb,'A').funds[0].balance,270000);
await beginExpense();await input('Chi vận hành | HD002 | REF001 | 1');assert.match(last.text,/đã được dùng/);
assert.equal(bookDb.journal.length,4);
console.log('PASS owner opening and atomic expense, two vouchers, balance, duplicate, mismatch, replay');

// Same prerequisites as the live installation before settlement configuration.
bookDb.journal=bookDb.journal.filter(x=>x.type==='fund');
bookDb.categories=[{id:'operation',name:'Phí',active:true}];
await beginExpense();await input('Vận hành | HD003 | 1');
assert.match(last.text,/Chưa ghi sổ/);
await input('',button(0));
assert.match(last.text,/Đã ghi sổ/);
assert.equal(bookDb.journal.at(-1).internalReference,true);
assert.equal(bookDb.journal.at(-1).category.id,'operation');
assert.match(bookDb.journal.at(-1).day,/^\d{4}-\d\d-\d\d$/);
assert.equal(bookDb.journal.length,2);
console.log('PASS group booking without settlement policy, approved business day and dynamic category');
for(const cmd of ['dauky','phieuchi']){
 const message={...source,message_id:mid++,photo:undefined,text:'/'+cmd+'@QuanVuongKhoOrderBot'};
 const opts={...g,rpc:bookRpc};
 assert.equal((await (await handleTelegram(request({...message,from:{id:999,is_bot:false}}),opts)).json()).status,'ignored');
 await handleTelegram(request(message),opts);
 assert.match(last.text,/#QVSO /);
 const cancel=button(0);
 await handleTelegram(new Request('https://test.invalid/api/telegram',{method:'POST',headers:{'x-telegram-bot-api-secret-token':env.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify({callback_query:{...cb,data:cancel,from:m.from}})}),opts);
 assert.match(last.text,/Đã đóng/);
}
assert.equal(bookDb.journal.length,2);
console.log('PASS group commands, unauthorized sender and cancellation');
const privateOpts={env:groupEnv,send,rpc:bookRpc};
const privateRequest=async update=>{
 const res=await handleTelegram(new Request('https://test.invalid/api/telegram',{method:'POST',headers:{'x-telegram-bot-api-secret-token':env.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify(update)}),privateOpts);
 assert.equal(res.status,200);
 return last;
};
const ownerMenu=await privateRequest({message:{...m,photo:undefined,text:'/menu'}});
const layout=ownerMenu.reply_markup.inline_keyboard;
assert.deepEqual(layout.slice(0,8).map(row=>row.map(b=>b.text)),[
 ['📋 Bảng giá','➕ Thêm món'],['✏️ Sửa món','💰 Đổi giá'],['👁 Ẩn / mở bán','🧮 Kiểm kê'],['📦 Tồn kho','📥 Nhập kho'],
 ['🧾 Đơn hàng','📊 Doanh thu'],['Công nợ','Thu chi'],['Sản xuất','Hệ thống'],['🎁 Cấp bù','❓ Hướng dẫn']
]);
assert.deepEqual(layout.slice(0,8).flat().map(b=>b.callback_data),'q:banggia q:themon q:suamon q:doigia q:anmon q:kiemke q:tonkho nk:menu q:donhang q:doanhthu q:congno q:taichinh q:sanxuat q:hethong q:capbu q:help'.split(' '));
assert.deepEqual(layout.slice(-3,-1).flat().map(b=>b.callback_data),['book:dauky','book:phieuchi','book:sodu']);
const originalHelp=await privateRequest({message:{...m,photo:undefined,text:'/help'}});
assert.deepEqual(originalHelp.reply_markup.inline_keyboard,layout);
assert.match(originalHelp.text,/Nhập kho cộng thêm hàng/);
for(const [index,b] of layout.slice(-3,-1).flat().entries()){
 const response=await privateRequest({callback_query:{id:'new'+index,from:m.from,message:{...ownerMenu,chat:m.chat,message_id:450},data:b.callback_data}});
 assert.match(response.text,[/SỐ DƯ ĐẦU KỲ/,/PHIẾU CHI/,/ĐỐI CHIẾU SỐ DƯ/][index]);
 assert.equal(response.chat_id,'123');
}
assert.equal(bookDb.journal.length,2);
console.log('PASS original 16 owner buttons and callbacks preserved, three new actions appended');
assert.equal(amount('| SỐ TIỀN 200.000đ\nBằng chữ Hai trăm nghìn đồng.',false),200000);
assert.equal(amount('PHIẾU CHI\nSỐ TIỀN\n375.500đ',false),375500);
assert.equal(amount('Chuyển tiền thành công\nSố tiền 200.000đ',false),null);
assert.equal(amount('PHIẾU CHI\nSỐ TIỀN 200.000đ\nTổng tiền 100.000đ',false),null);
console.log('PASS 35 expense amount, transfer isolation and conflicting totals');
const {compareExpenseMemo}=await import('../server/expense-album.js');
const compareMemo=t=>compareExpenseMemo('QV PC0101268000001',['PHIẾU CHI',t],[200000,200000]);
assert.deepEqual(compareMemo('Nội dung QV PC0101268000001'),[200000,200000]);
assert.match(compareMemo('QV PC0101268000002').warning,/khác/);
assert.match(compareMemo('QV PC0X01268000001').warning,/Chưa xác minh/);
console.log('PASS 35 matched, crossed and unreadable expense references');
{
 const prev=process.env.QV_FINANCE11;
 process.env.QV_FINANCE11='true';
 const {ownerCommands:list}=await import('../server/telegram-owner.js?menu42');
 if(prev===undefined)delete process.env.QV_FINANCE11;else process.env.QV_FINANCE11=prev;
 assert.equal(list.filter(x=>x.command==='khopphieu').length,1);
 assert.equal(list.at(-1).command,'khopphieu');
 assert.ok(list.some(x=>x.command==='doichieu'));
 console.log('PASS 42 owner menu includes khopphieu once and keeps doichieu');
}
