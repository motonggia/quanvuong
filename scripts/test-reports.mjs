import assert from 'node:assert/strict';
import {money,unknown,stamp,chunks} from '../server/reports/format.js';
for(const [n,s] of [[null,unknown],[0,'0đ'],[500,'500đ'],[999,'999đ'],[1000,'1k'],[1500,'1,5k'],[-250000,'-250k'],[375500,'375,5k'],[999999,'999,999k'],[1000000,'1tr'],[1000001,'1,000001tr'],[15250000,'15,25tr'],[200500000,'200,5tr'],[-9007199254740991,'-9007199254,740991tr']])assert.equal(money(n),s);
assert.throws(()=>money(1.2));
assert.equal(stamp(Date.parse('2026-01-01T17:00Z')),'02/01/2026 | 00:00');
assert.deepEqual(chunks('a\n\nbb\ncc',5),['a','bb\ncc']);
console.log('PASS exact VND formatting and Vietnam time');
import {catalog} from '../server/reports/catalog.js';
import {render} from '../server/reports/templates.js';
assert.equal(Object.keys(catalog).length,15);
for(const {code,approved,sections} of Object.values(catalog)){
 const text=render(code,{},0);
 assert.equal(approved,code==='BC14');
 assert.equal(text.split('\n\n').length,sections.length+2);
 assert.ok(text.endsWith('\n\nQUANVUONG.ONLINE'));
 assert.doesNotMatch(text,/undefined|NaN|<b>|\{\w+\}|\n\n\n/);
}
console.log('PASS 15 plain templates, approval gate and unknown data');
import {command,consolidated} from '../server/f11/ledger.js';
import {metrics} from '../server/reports/metrics.js';
import {randomUUID} from 'node:crypto';
const day='2026-12-29',at=Date.parse(day+'T10:00:00Z'),owner={id:'admin',owner:true};
const db={branches:['K','A','B'].map(id=>({id,active:true})),ledger:{sales:[],events:[]},journal:[]};
function post(branch,type,fields){
 const e=command(db,owner,{id:randomUUID(),branch,type,confirmed:true,...fields},'portal',at);
 db.journal.push(e);return e;
}
const cash={kind:'cash',name:'Test',opening:0};
const kitchen=post('K','fund',cash);
for(const [branch,ownership,amount,cost] of [['A','own',100000,20000],['B','partner',80000,10000]]){
 post(branch,'policy',{zone:'Asia/Ho_Chi_Minh',cutoff:'00:00',bps:5500,kitchen:'K',effective:day,allowDebt:true,limit:999999,ownership,costSource:'kitchen'});
 const f=post(branch,'fund',cash);
 db.ledger.sales.push({branch,id:branch,day,amount,cost});
 post(branch,'payment',{ref:branch,expected:amount,amount:amount-1000,to:f.id,note:'test'});
 const close=post(branch,'close',{day});
 assert.equal(close.amount,branch==='A'?100000:44000);
 const remit=post(branch,'remit',{ref:close.id,from:f.id,amount:30000,expected:close.amount,note:'test'});
 post('K','accept',{ref:remit.id,to:kitchen.id});
}
db.ledger.sales.push({branch:'A',id:'old',day:'2026-12-28',amount:6000,cost:0});
post('A','payment',{ref:'old',expected:6000,amount:6000,to:db.journal.find(e=>e.branch==='A'&&e.type==='fund').id,note:'old'});
const m=metrics(db,at);
assert.deepEqual([m.sales,m.paid,m.due,m.in,m.out],[180000,178000,2000,184000,0]);
assert.deepEqual([m.kShare,m.pShare,m.expected,m.sent,m.short],[99000,81000,144000,60000,84000]);
assert.deepEqual([m.kProfit,m.ownProfit,m.partnerProfit,m.qvProfit,m.profit],[69000,45000,36000,114000,150000]);
assert.equal(m.profit,consolidated(db,owner,day,day).profit);
for(const code of ['BC13','BC14']){
 const text=render(code,m,at,{short:{warning:1,critical:100}});
 assert.match(text,/▪ Phải nhận: 144k\n▪ Đã nhận: 60k\n🔴 Còn phải nhận: 84k/);
}
assert.match(render('BC14',m,at),/\nQuán Vuông: 114k\n/);
assert.match(render('BC14',m,at),/\nDoanh thu \(2 điểm\): 180k/);
console.log('PASS BC13/14 allocation, receipts, kitchen costs and internal transfer elimination');
import {scheduled} from '../server/reports/delivery.js';
import {operations,preview} from '../server/reports/service.js';
import {validate} from '../server/reports/config.js';
import {finance11} from '../server/f11/service.js';
const rows=[[[]],[[]],[[],['event',new Date(at).toISOString(),'ref','A','NHẬP KHO',1,1,'']],[[],['A','A','kg',0,0]],[[],['B','B','kg','','']]];
const stock=operations(rows,at);
assert.deepEqual([stock.zero,stock.missing,stock.inCount,stock.inputs[0]],[1,'1','1','▪ A: 1kg']);
assert.match(render('BC06',stock,at),/Hết hàng: 1\n/);
await assert.rejects(preview(null,db,{owner:false},'BC14',at),/FORBIDDEN/);
const rule={enabled:true,slots:['17:00'],weekdays:[2],targets:['owner','stock-group']};
const config={reports:{BC14:rule},thresholds:{short:{warning:10,critical:100}}};
assert.throws(()=>validate({...config,reports:{BC13:rule}}));
assert.throws(()=>validate({...config,thresholds:{short:{warning:0,critical:1}}}));
db.revision=1;
const rpc=async({op,event,revision})=>{
 if(op==='f11_read')return structuredClone(db);
 if(op==='stock')return {rows};
 assert.equal(op,'f11_append');
 if(revision!==db.revision)throw Error('VERSION_CONFLICT');
 db.journal.push(event);return {revision:++db.revision,id:event.id};
};
for(const [reportCode] of Object.entries(catalog)){
 const result=await finance11(rpc,owner,'portal',{reportCode},false,at);
 assert.ok(result.text.endsWith('QUANVUONG.ONLINE'));
}
const env={TELEGRAM_MANAGER_CHAT_ID:'123',TELEGRAM_BOT_TOKEN:'test',QV_FINANCE11_ZALO:'true',QV_ZALO_ENABLED:'true',ZALO_BOT_TOKEN:'test-12345678',ZALO_REPORT_CHAT_ID:'zgr-test'};
const sent=[];
const dispatch=()=>scheduled(rpc,env,at,at,async(_,payload)=>{assert.ok(!payload.parse_mode);sent.push(payload.text);return {message_id:1}},async text=>{sent.push(text);return 'sent'});
await dispatch();assert.equal(sent.length,0);
await finance11(rpc,owner,'portal',{id:randomUUID(),type:'reportConfig',confirmed:true,branch:'A',revision:1,config},true,at);
await Promise.allSettled([dispatch(),dispatch()]);
await dispatch();
assert.equal(sent.length,2);assert.equal(sent[0],sent[1]);
assert.equal(db.journal.at(-1).type,'reportResult');
console.log('PASS report API, stock, configuration, permissions, concurrent replay and shared channel text');
import {advice} from '../server/reports/advice.js';
const rank=keys=>advice(rpc,structuredClone(db),{id:randomUUID(),branch:'A'},{DEEPSEEK_API_KEY:'mock'},m,config.thresholds,async(_,r)=>{
 assert.equal(JSON.parse(r.body).messages[1].content,'{"short":"🔴"}');
 return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify({keys})}}],usage:{prompt_tokens:1,completion_tokens:1}})};
});
assert.deepEqual(await rank(['short']),['▪ Đối soát 84k chưa nhận.']);
assert.equal(await rank(['999999']),undefined);
console.log('PASS DeepSeek suggestion allowlist and privacy');
import {ownerPanel} from '../server/telegram-owner.js';
const replies=[];
const click=data=>ownerPanel({rpc,env:{...env,QV_FINANCE11:'true'},chatId:'123',callback:{id:'cb',data},send:async(method,payload)=>{
 if(method==='sendMessage')replies.push(payload);
 return {message_id:2};
}});
await click('q:reports');
const buttons=replies[0].reply_markup.inline_keyboard.flat();
assert.equal(buttons.filter(x=>x.callback_data.startsWith('q:reports:BC')).length,15);
assert.ok(await click(buttons.find(x=>x.callback_data==='q:reports:BC14').callback_data));
assert.ok(replies.at(-1).text.startsWith('QUÁN VUÔNG | TÀI CHÍNH\n'));
const later=at+1800000;
await finance11(rpc,owner,'portal',{id:randomUUID(),type:'reportConfig',confirmed:true,branch:'A',revision:db.revision,config:{...config,reports:{BC14:{...rule,slots:['17:30']}}}},true,later);
let attempts=0;
const timeout=()=>scheduled(rpc,env,later,later,async()=>({message_id:1}),async()=>{attempts++;throw Error('timeout')});
await assert.rejects(timeout(),/REPORT_DELIVERY/);
await timeout();
assert.equal(attempts,1);
assert.deepEqual(db.journal.at(-1).results,{owner:'sent','stock-group':'unknown'});
console.log('PASS Telegram menu, BC14 callback and Zalo timeout without blind retry');
