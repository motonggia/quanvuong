import assert from 'node:assert/strict';
import {handleTelegram} from '../api/telegram.js';
const env={TELEGRAM_BOT_TOKEN:'999:fake',TELEGRAM_WEBHOOK_SECRET:'a'.repeat(40),TELEGRAM_MANAGER_CHAT_ID:'123',TELEGRAM_GROUP_CHAT_ID:'-123'};
const chat={id:123,type:'private'},from={id:123,is_bot:false},bot={id:999,is_bot:true};
let master={version:1,data:{units:[{name:'Hộp',decimals:0}],items:[]}},writes=[],last;
const stock=['QV20','Xôi gà','Hộp','',5,'time'];
async function rpc(p){
 if(p.op==='batch_preview')return {changes:[{name:'A',before:2,after:0,unit:'kg'}],revision:'a'.repeat(64)};
 if(p.op==='batch_commit'){writes.push(p);return {id:'SX'}}
 if(p.op==='ops_status')return {reports:[{slot:'20261229-06',states:{zalo:'sent'}}]};
 if(p.op==='finance_add'){writes.push(p);return {remaining:2000}}
 if(p.op==='finance')return {sales:[{id:'D1',customer:'Test',day:'2026-12-29',amount:5000,paid:2000}],events:[],bills:[]};
 if(p.op==='master')return structuredClone(master);
 if(p.op==='snapshot')return [[[]],[[]],[[]],[[],stock],[[]]];
 assert.equal(p.version,master.version);
 writes.push(p);
 if(p.op==='save_master')master={version:master.version+1,data:p.data};
 else assert.equal(p.op,'stock_count');
 return {};
}
const send=async(method,p)=>{
 if(method==='sendMessage'){
  last={...p,chat,from:bot,message_id:1};
  for(const b of p.reply_markup.inline_keyboard?.flat()||[])assert(Buffer.byteLength(b.callback_data)<=64);
 }
 return {message_id:1};
};
async function update(body){
 last=null;
 const r=await handleTelegram(new Request('https://example.org',{method:'POST',headers:{'x-telegram-bot-api-secret-token':env.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify(body)}),{env,send,rpc,loadStock:async()=>master.data.items.filter(i=>i.active)});
 assert.equal(r.status,200);
 return last;
}
const msg=(text,reply_to_message)=>update({message:{text,chat,from,reply_to_message}});
const tap=(message,index=0)=>update({callback_query:{from,message,id:'a',data:message.reply_markup.inline_keyboard.flat()[index].callback_data}});
assert.equal(await update({message:{text:'/menu',chat,from:{...from,id:4}}}),null);
assert.equal(await update({message:{text:'/menu',chat:{type:'group',id:-123},from}}),null);
const menu=await msg('/menu');
const add=await tap(menu,1);
const quick=await msg('Xôi gà | 15k',await tap(await tap(add,1)));
assert.match(quick.text,/QV01 · Xôi gà · 15.000đ/);
const preview=await msg('QV20 | Xôi gà | hộp | 10k | Xôi',await tap(add,2));
assert.match(preview.text,/10\.000đ/);
assert.equal(writes.length,0);
await tap({...preview,text:preview.text.replace('10k','12k')});
assert.equal(writes.length,0);
await tap(preview);await tap(preview);
assert.equal(writes.length,1);
assert.equal(master.data.items[0].price,10000);
for(const [cmd,input] of [['suamon','Xôi đùi gà'],['doigia','12000'],['kiemke','8']]){
 const p=await msg(input,await tap(await msg('/'+cmd)));
 assert.match((await tap(p)).text,/Đã lưu/);
}
assert.equal(writes.at(-1).after,8);
assert.equal(master.data.items[0].price,12000);
assert.match((await msg('/banggia')).text,/đùi gà/);
await tap(await tap(await msg('/anmon')),1);
assert.equal(master.data.items[0].active,true);
await tap(await tap(await msg('/anmon')));
assert.equal(master.data.items[0].active,false);
assert.match((await msg('/doanhthu')).text,/0 đơn/);
assert.match((await msg('/donhang')).text,/Chưa có đơn/);
console.log('PASS Telegram owner panel, private authorization, previews, stale/tampered approvals, catalog, count and reports');
master.data.units.push({name:'kg',decimals:3});
master.data.items.push({sku:'TEST99',name:'Xôi chín',active:true,kind:'product',unit:'kg',price:26000,step:5,freeStep:0.5});
stock.splice(0,3,'TEST99','Xôi chín','kg');
const freePreview=await msg('/capbu');
assert.match(freePreview.text,/0[.,]5 kg · 0đ/);
await tap(freePreview);
assert.equal(writes.at(-1).free,true);
assert.equal(writes.at(-1).after,4.5);
assert.match((await msg('/congno')).text,/Test · D1 · 3.000đ/);
assert.match((await msg('/taichinh')).text,/Dòng tiền mặt/);
const moneyMenu=await msg('/taichinh'),receivables=await tap(moneyMenu),amountPrompt=await tap(receivables);
const previewMoney=await msg('1000 | Trả một phần | REF-01',amountPrompt);
const prior=writes.length;
assert.match(previewMoney.text,/Chuyển khoản/);
await tap({...previewMoney,text:previewMoney.text+'x'});
assert.equal(writes.length,prior);
assert.match((await tap(previewMoney)).text,/Đã ghi/);
assert.equal(writes.at(-1).entry.expected,3000);
assert.equal(writes.at(-1).entry.ref,'D1');
assert.equal(writes.at(-1).entry.bankRef,'REF-01');
const cashPrompt=await tap(moneyMenu,3);
await tap(await msg('25000 | Điện',cashPrompt));
assert.equal(writes.at(-1).entry.method,'cash');
assert.equal(writes.at(-1).entry.type,'expense');
console.log('PASS owner confirmed bank receipt, tampering, cash expense');
master.data.items.push({sku:'P1',name:'Mẻ thử',kind:'product',active:true,batchMode:true,unit:'kg'});
const makePrompt=await tap(await msg('/sanxuat'));
const makePreview=await msg('2',makePrompt);
assert.match(makePreview.text,/Sản xuất/);
assert.match((await tap(makePreview)).text,/Đã ghi/);
assert.equal(writes.at(-1).op,'batch_commit');
assert.equal(writes.at(-1).qty,2);
assert.match((await msg('/hethong')).text,/Đã gửi/);
console.log('PASS Telegram batch preview, confirmation and system health');
env.QV_FINANCE11='true';
const menu49=()=>msg('/nhapkho');
const choose49=async (message,label)=>{
 const index=message.reply_markup.inline_keyboard.flat().findIndex(b=>b.text.includes(label));
 assert.ok(index>=0,label);
 return tap(message,index);
};
const first49=await menu49();
assert.deepEqual(first49.reply_markup.inline_keyboard.at(-1).map(b=>b.text),['➕ Thêm sản phẩm','➖ Bớt sản phẩm']);
const kinds49=await choose49(first49,'Thêm sản phẩm');
assert.match((await choose49(kinds49,'Thành phẩm')).text,/THÊM MÓN/);
const raw49=await choose49(kinds49,'Nguyên liệu');
const before49=structuredClone(master);
const preview49=await msg('Gạo nếp | kg',raw49);
assert.deepEqual(master,before49);
await tap(preview49);
const added49=structuredClone(master.data.items.at(-1));
assert.equal(added49.kind,'material');
assert.equal(added49.name,'Gạo nếp');
assert.ok(!('price' in added49));
const hide49=await choose49(await choose49(await menu49(),'Bớt sản phẩm'),'Gạo nếp');
assert.deepEqual(master.data.items.at(-1),added49);
await tap(hide49);
assert.deepEqual(master.data.items.at(-1),{...added49,inboundHidden:true});
const hidden49=await menu49();
assert.ok(!JSON.stringify(hidden49).includes('Gạo nếp'));
const show49=await choose49(await choose49(hidden49,'Bớt sản phẩm'),'Hiện lại');
await tap(await choose49(show49,'Gạo nếp'));
assert.deepEqual(master.data.items.at(-1),added49);
assert.match(JSON.stringify(await menu49()),/Gạo nếp/);
console.log('PASS 49 private stock buttons, add material, product route, preview, hide, restore');
