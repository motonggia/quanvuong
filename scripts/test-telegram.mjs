import assert from 'node:assert/strict';
import {discoverChats,inspectTelegram,notifyOrderSafely,fromGoogleSnapshot,formatOrder,telegramCall} from '../server/telegram.js';
const id='11111111-1111-4111-8111-111111111111',date='2026-12-28T00:00:00Z';
const raw=[[[],[id,date,'2026-12-28','KH-test',79000,'Đã xác nhận','Tại cửa hàng','request']], [[],[id,'QV01','Xôi','kg',2,26000,52000],[id,'QV02','Thịt','miếng',3,9000,27000]],[[],[id+':QV01',date,id,'QV01','XUẤT ĐƠN',-2,-1,''],[id+':QV02',date,id,'QV02','XUẤT ĐƠN',-3,'','']], [[]],[[]]];
const o=fromGoogleSnapshot(raw,id);
const text=formatOrder(o);
assert.match(text,/VƯỢT TỒN KHO: Xôi \(1 kg thiếu\)/);
assert.match(text,/CHƯA XÁC ĐỊNH TỒN: Thịt/);
assert.match(text,/79\.000đ/);assert.match(text,/Tồn sau trừ: -1 kg/);assert.doesNotMatch(text,/KH-test/);
const candidates=discoverChats([{message:{chat:{id:123,type:'private',first_name:'A'},text:'/start'}},{message:{chat:{id:-1000,type:'supergroup',title:'Kho'},text:'/start@QuanVuongKhoOrderBot qv'}},{message:{chat:{id:987,type:'private'},text:'arbitrary'}},{my_chat_member:{chat:{id:-2000,type:'group',title:'Group'},new_chat_member:{status:'member',user:{id:444}}}}],444);
assert.deepEqual(candidates.map(c=>c.id),['123','-1000','-2000']);
const token='123456:fake-token',env={TELEGRAM_BOT_TOKEN:token,TELEGRAM_GROUP_CHAT_ID:'-1000',TELEGRAM_MANAGER_CHAT_ID:'123'};
let sends=0,loads=0;
const req=async(url,init)=>{assert.ok(url.startsWith('https://api.telegram.org/bot'));assert.equal(init.redirect,'error');const body=JSON.parse(init.body);sends++;assert.ok(['-1000','123'].includes(body.chat_id));assert.equal(body.text,text);return Response.json({ok:true,result:{message_id:sends}})};
const load=async()=>{loads++;return o};
assert.deepEqual(await notifyOrderSafely({id,duplicate:false},load,{env,request:req}),{status:'ok',delivered:2});
assert.equal(sends,2);assert.equal(loads,1);
assert.equal((await notifyOrderSafely({id,duplicate:true},load,{env,request:req})).status,'duplicate');
assert.equal((await notifyOrderSafely({id},load,{env:{...env,TELEGRAM_MANAGER_CHAT_ID:''},request:req})).status,'not_configured');
assert.equal(sends,2);assert.equal(loads,1);
assert.equal((await notifyOrderSafely({id},load,{env,request:async()=>Response.json({ok:false,error_code:403},{status:403})})).status,'partial_or_failed');
await assert.rejects(()=>telegramCall('getMe',{},{token,request:async()=>{throw Error('secret URL '+token)}}),{message:'TELEGRAM_CONNECTION_ERROR'});
const probe=await inspectTelegram({token,request:async(url,init)=>{
 if(url.endsWith('/getMe'))return Response.json({ok:true,result:{id:123456,is_bot:true,username:'QuanVuongKhoOrderBot'}});
 assert.equal(JSON.parse(init.body).offset,undefined);
 return Response.json({ok:true,result:[{message:{chat:{id:123,type:'private',first_name:'A'},text:'/start'}}]});
}});
assert.equal(probe.username,'QuanVuongKhoOrderBot');assert.equal(probe.candidates[0].id,'123');
console.log('PASS Telegram setup discovery, trusted order details, shortage, unknown stock, recipients, duplicate suppression, token-safe errors and delivery failure isolation.');

const coded=await notifyOrderSafely({id,orderCode:'QV 281226 001'},load,{env,request:async(url,init)=>{
 const msg=JSON.parse(init.body).text;
 assert(msg.includes('Mã đơn: QV 281226 001')&&!msg.includes(id));
 return Response.json({ok:true,result:{message_id:1}});
}});
assert.equal(coded.delivered,2);
