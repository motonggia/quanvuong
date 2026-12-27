import assert from 'node:assert/strict';
import {handleTelegram} from '../api/telegram.js';
import {formatStockReport} from '../server/telegram-stock.js';
const env={TELEGRAM_WEBHOOK_SECRET:'a'.repeat(64),TELEGRAM_MANAGER_CHAT_ID:'123',TELEGRAM_GROUP_CHAT_ID:'-1000'};
const stock=[{sku:'QV01',name:'Xôi',unit:'kg',warehouse:'KHO_THANH_PHAM',current:-1.25},{sku:'QV02',name:'Trứng',unit:'quả',warehouse:'KHO_THANH_PHAM',current:0},{sku:'QV07',name:'Ruốc',unit:'kg',warehouse:'KHO_NGUYEN_LIEU',current:null},{sku:'QV08',name:'Hành phi',unit:'kg',warehouse:'KHO_NGUYEN_LIEU',current:2.5}];
const report=formatStockReport(stock,new Date('2026-12-28T00:00:00Z'));assert.match(report,/QUÁN VUÔNG \| TỒN KHO/);assert.match(report,/28\/12\/2026 · 07:00:00/);
assert.match(report,/<b>1<\/b> Còn hàng · <b>1<\/b> Tồn âm · <b>1<\/b> Chưa kiểm kê/);
assert.match(report,/⚠️ CẦN XỬ LÝ/);assert.match(report,/Xôi: Thiếu 1,25 kg/);assert.match(report,/Trứng: Hết hàng/);assert.match(report,/Ruốc: Chưa xác định tồn/);
assert.match(report,/Xôi: <b>-1,25 kg<\/b>/);assert.match(report,/Trứng: <b>0 quả<\/b>/);assert.match(report,/Ruốc: <b>Chưa xác định<\/b>/);assert.match(report,/Hành phi: <b>2,5 kg<\/b>/);
assert.match(report,/Tổng: 4 mặt hàng · Hết hàng: 1/);
assert.ok(report.indexOf('CẦN XỬ LÝ')<report.indexOf('THÀNH PHẨM'));assert.ok(report.indexOf('THÀNH PHẨM')<report.indexOf('NGUYÊN LIỆU'));
const safe=formatStockReport([{...stock[3],name:'A < B & C > D',unit:'kg'}],new Date('2026-12-28T17:00:00Z'));
assert.match(safe,/29\/12\/2026 · 00:00:00/);assert.match(safe,/A &lt; B &amp; C &gt; D/);assert.ok(!safe.includes('CẦN XỬ LÝ'));
const sample=formatStockReport([{...stock[0],sku:'QV01',name:'Xôi chín (gạo nếp cái)'},{...stock[1],sku:'QV02',name:'Thịt kho (miếng 50g chín)',current:194,unit:'miếng'},{...stock[1],sku:'QV05',name:'Nước thịt (túi 1kg)',current:39.5,unit:'kg'}]);
assert.match(sample,/Xôi chín: Thiếu/);assert.match(sample,/Xôi chín \(gạo nếp cái\):/);assert.match(sample,/Thịt kho \(50g\): <b>194 miếng<\/b>/);assert.match(sample,/Nước thịt: <b>39,5 kg<\/b>/);
let sent=[],loads=0;
const loadStock=async()=>{loads++;return stock};
const send=async(m,b)=>{assert.equal(m,'sendMessage');sent.push(b);return {message_id:1}};
const request=(message,secret=env.TELEGRAM_WEBHOOK_SECRET)=>new Request('https://quanvuong.online/api/telegram',{method:'POST',headers:{'x-telegram-bot-api-secret-token':secret,'content-type':'application/json'},body:JSON.stringify({message})});
const m={chat:{id:123,type:'private'},from:{id:123,is_bot:false},text:'/tonkho'};
const group={...m,chat:{id:-1000,type:'supergroup'},text:'/tonkho@QuanVuongKhoOrderBot'};
const call=(x,s,opt={})=>handleTelegram(request(x,s),{env,loadStock,send,...opt});
assert.equal((await call(m,'wrong')).status,401);
assert.equal((await(await call({...m,from:{id:456}})).json()).status,'ignored');
assert.equal((await(await call({...group,chat:{id:-2000,type:'supergroup'}})).json()).status,'ignored');
assert.equal((await(await call({...m,text:'/tonkho@OtherBot'})).json()).status,'ignored');
assert.equal(loads,0);assert.equal(sent.length,0);
assert.equal((await(await call(m)).json()).status,'sent');assert.equal(sent[0].chat_id,'123');assert.match(sent[0].text,/QUÁN VUÔNG \| TỒN KHO/);assert.equal(sent[0].parse_mode,'HTML');
assert.equal((await(await call(group)).json()).status,'sent');assert.equal(sent[1].chat_id,'-1000');assert.equal(sent[1].parse_mode,'HTML');
assert.equal((await(await call({...m,text:'/help'})).json()).status,'sent');assert.equal(loads,2);assert.equal(sent[2].parse_mode,undefined);
assert.equal((await(await call(m,undefined,{loadStock:async()=>{throw Error('network')}})).json()).status,'stock_unavailable');
assert.equal((await call(m,undefined,{send:async()=>{throw Error('network')}})).status,503);
console.log('PASS Telegram stock report: live-stock formatting, manager-only chat/sender authorization, webhook secret, commands, errors, no stock mutations.');

const inboundCalls=[],inboundMessages=[];
const opts={env,loadStock,send:async(method,p)=>{inboundMessages.push({method,...p});return {message_id:100}},rpc:async p=>{inboundCalls.push(p);return {lines:[]}}};
const update=(u)=>new Request('https://quanvuong.online/api/telegram',{method:'POST',headers:{'x-telegram-bot-api-secret-token':env.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify(u)});
const callUpdate=async(u)=>(await(await handleTelegram(update(u),opts)).json()).status;
const owner={id:123,is_bot:false},other={id:456,is_bot:false};
const groupChat={id:-1000,type:'supergroup'},privateChat={id:123,type:'private'};
const check={message_id:100,text:'Nhập kho\nHành phi 2 kg',chat:groupChat,from:other};
for(const data of ['nk:p:QV08','nk:ok:'+'a'.repeat(32),'nk:no:'+'a'.repeat(32)]){
 const cb={id:'1',data,from:other,message:{chat:groupChat}};
 assert.equal(await callUpdate({callback_query:cb}),'ignored');
 assert.equal(await callUpdate({callback_query:{...cb,from:{...owner,is_bot:true}}}),'ignored');
 assert.equal(await callUpdate({message:{...check,from:owner},callback_query:cb}),'ignored');
}
for(const x of [check,{...check,text:'/nhapkho'},{...check,chat:privateChat},{...check,from:owner,sender_chat:groupChat},{...check,from:{id:123}},{...check,from:{...owner,is_bot:true}},{...check,from:owner,chat:{id:-2000,type:'supergroup'}}]){
 assert.equal(await callUpdate({message:x}),'ignored');
}
assert.equal(inboundCalls.length,0);assert.equal(inboundMessages.length,0);
assert.equal(await callUpdate({message:{...check,from:owner,text:'/nhapkho'}}),'sent');
assert.equal(await callUpdate({message:{...check,from:owner,chat:privateChat,text:'/nhapkho'}}),'sent');
assert.equal(await callUpdate({callback_query:{id:'ok',data:'nk:ok:'+'a'.repeat(32),from:owner,message:{chat:groupChat}}}),'sent');
assert.equal(inboundCalls[0].actor,'123');
console.log('PASS Owner-only stock import: other group/private senders, all callback actions, anonymous senders, bots, malformed mixed updates rejected; manager allowed in authorized chats.');
