import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {handleOrders} from '../api/orders.js';
import {deliver} from '../server/f11/worker.js';
import {finance11} from '../server/f11/service.js';
import approved from '../docs/finance-v1.1/approved.json' with {type:'json'};
process.env.QV_FINANCE11='true';process.env.QV_FINANCE11_OWNER='admin';
const {handleTelegram}=await import('../api/telegram.js');
const db={branches:[{id:'A',active:true,name:'A'},{id:'B',active:true,name:'B'}],journal:[],ledger:{sales:[],events:[]},categories:[],inbound:[]};
const rpc=async p=>{
 if(p.op==='master')return {data:{branch:'A',items:[{sku:'X1',name:'Gạo',active:true,kind:'product',unit:'kg',step:0.5,price:25000}],units:[{name:'kg',aliases:[],decimals:1}]}};
 if(p.op==='f11_read')return structuredClone({...db,revision:db.journal.length});
 assert.equal(p.op,'f11_append');
 assert.equal(p.revision,db.journal.length);
 db.journal.push(p.event);return {id:p.event.id};
};
const call=(role,body,confirm='1')=>handleOrders(new Request('https://test.invalid/api/orders?action=finance11&branch=A',{method:body?'POST':'GET',headers:{cookie:'qv_session='+'a'.repeat(64),origin:'https://test.invalid','x-qv-confirm':confirm},body:body?JSON.stringify(body):undefined}),()=>({DB:{prepare:()=>({bind:()=>({first:()=>({role,username:'admin'})})})},googleRpc:rpc}));
const write=(type,data)=>({type,...data,confirmed:true,id:randomUUID(),branch:'A'});
const fund=write('fund',{kind:'cash',name:'F',opening:0});
assert.equal((await call('customer')).status,403);
assert.equal((await call('admin',fund,'0')).status,400);
assert.equal((await call('admin',fund)).status,200);
assert.equal((await (await call('admin',fund)).json()).duplicate,true);
assert.equal((await call('admin',{...fund,opening:2})).status,409);
const day=new Date(Date.now()+25200000).toISOString().slice(0,10);
assert.equal((await call('admin',write('policy',{...approved,effective:day,kitchen:'B',limit:0,allowDebt:false}))).status,200);
assert.equal((await call('admin',write('categories',{categories:approved.categories}))).status,200);
assert.equal((await call('admin',write('grant',{member:'staff',funds:[],rights:['read','write']}))).status,200);
assert.equal((await finance11(rpc,{id:'staff'},'portal',{branch:'A'})).funds.length,0);
await assert.rejects(finance11(rpc,{id:'staff'},'portal',{branch:'B'}),/FORBIDDEN/);
await assert.rejects(finance11(rpc,{id:'staff'},'portal',write('count',{fund:fund.id,amount:5,note:'a'}),true),/FORBIDDEN/);
const env={QV_TRANSFER_FIRST:'false',...process.env,TELEGRAM_BOT_TOKEN:'999:fake',TELEGRAM_WEBHOOK_SECRET:'a'.repeat(40),TELEGRAM_MANAGER_CHAT_ID:'123',TELEGRAM_GROUP_CHAT_ID:'-123'};
const from={id:123,is_bot:false},chat={id:123,type:'private'};
let out;
async function tg(update){
 out=null;
 await handleTelegram(new Request('https://test.invalid',{method:'POST',headers:{'x-telegram-bot-api-secret-token':env.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify(update)}),{env,rpc,loadStock:async()=>[],send:async(method,p)=>{
  if(method==='sendMessage')out={...p,from:{id:999,is_bot:true},chat,message_id:55};
  return {message_id:55};
 }});
 return out;
}
let seq=71;const msg=(text,reply_to_message)=>tg({message:{text,reply_to_message,from,chat,message_id:seq++}});
const tap=(message,index=0)=>tg({callback_query:{message,from,id:'1',data:message.reply_markup.inline_keyboard.flat()[index].callback_data}});
const pick=await msg('/soquy');
const prompt=await tap(await tap(pick),1);
const preview=await msg('300 | '+fund.id+' | Xăng | TEST1 | operation',prompt);
assert.equal(db.journal.length,4);
assert.match((await tap(preview)).text,/Đã ghi/);
assert.equal((await (await call('admin')).json()).funds[0].balance,-300);
await tap(preview);assert.equal(db.journal.length,5);
const job={recipient:'owner',channel:'telegram',issue:{code:'01.01',status:'open',id:randomUUID()}};
assert.equal(await deliver(job,env,async()=>{throw Error('TELEGRAM_HTTP_429')}),'retry');
assert.equal(await deliver(job,env,async()=>{throw Error('TIMEOUT')}),'unknown');
assert.equal(await deliver({...job,recipient:'group'},env,async()=>assert.fail()),'failed');
console.log('PASS F07 same journal web → Telegram → web, roles, hidden funds, bank/notification guards');
const proposal=await msg('Chi 350k mua trứng',await tap(await tap(await msg('/soquy')),2));
await tap(proposal);
const v=await (await call('admin')).json();
assert.equal(v.proposals[0].amount,350000);
assert.equal(v.funds[0].balance,-300);
const spent=write('expense',{from:fund.id,amount:350000,document:'TX2',category:'operation',note:'mua trứng',proposal:v.proposals[0].id});
assert.equal((await call('admin',spent)).status,200);
assert.equal((await call('admin',{...spent,id:randomUUID(),document:'TX3'})).status,409);
const reverse=write('adjust',{ref:spent.id,amount:350000,note:'điều chỉnh'});
assert.equal((await call('admin',reverse)).status,200);
assert.equal((await call('admin',{...reverse,id:randomUUID()})).status,409);
assert.equal((await (await call('admin')).json()).funds[0].balance,-300);
const {extractDraft}=await import('../server/f11/intake.js');
await assert.rejects(extractDraft({kind:'voice',bytes:Buffer.from('test')}),/EXTRACTION_UNAVAILABLE/);
assert.equal((await extractDraft({kind:'photo',bytes:Buffer.from('test')},async()=>({...spent,confirmed:true}))).confirmed,false);
console.log('PASS proposal, manual approval, single reversal and isolated mock extraction');
const {reconcileBank}=await import('../server/f11/bank.js');
const bank=write('fund',{kind:'bank',name:'TestBank',opening:0});
assert.equal((await call('admin',bank)).status,200);
db.ledger.sales.push({id:'S',branch:'A',amount:500,paid:0,day});
const incoming={verified:true,direction:'credit',currency:'VND',amount:500,reference:'ABC',order:'S',fund:bank.id};
const mock={verifyAndRead:async event=>event};
await assert.rejects(reconcileBank(rpc,null,incoming),/BANK_UNAVAILABLE/);
await assert.rejects(reconcileBank(rpc,mock,{...incoming,verified:false}),/UNVERIFIED_BANK/);
await reconcileBank(rpc,mock,incoming);
assert.ok((await reconcileBank(rpc,mock,incoming)).duplicate);
await assert.rejects(reconcileBank(rpc,mock,{...incoming,amount:501}),/BANK_CONFLICT/);
assert.equal((await (await call('admin')).json()).obligations[0].due,0);
console.log('PASS isolated bank adapter, unverified, replay and reference conflict');
assert.match((await tap(await msg('/taichinh'))).text,/Doanh thu/);
assert.match((await tap(await msg('/congno'))).text,/Không có nợ/);
console.log('PASS Telegram consolidated V1.1 navigation and paid balances');

const oldFetch=globalThis.fetch,oldKey=process.env.DEEPSEEK_API_KEY;
try{
 delete process.env.DEEPSEEK_API_KEY;
 const prompt=await tap(await tap(await msg('/soquy')),2);
 const aiText='AI Hôm nay trả tiền điện hai triệu';
 assert.match((await msg(aiText,prompt)).text,/Chưa cấu hình/);
 process.env.DEEPSEEK_API_KEY='fixture-only';
 let calls=0,answer={type:'expense',amount:2000000,note:'điện',confirmed:true};
 globalThis.fetch=async(url,opts)=>{
  calls++;
  assert.equal(url,'https://api.deepseek.com/chat/completions');
  assert.equal(opts.headers.Authorization,'Bearer fixture-only');
  assert.deepEqual(JSON.parse(opts.body).messages.slice(1),[{role:'user',content:aiText.slice(3)}]);
  return Response.json({usage:{prompt_tokens:90,completion_tokens:10},choices:[{finish_reason:'stop',message:{content:JSON.stringify(answer)}}]});
 };
 const askAI=async text=>msg(text,await tap(await tap(await msg('/soquy')),2));
 assert.match((await askAI('Chi 50k điện')).text,/Phiếu nháp/);
 assert.equal(calls,0);
 const preview=await askAI(aiText);
 const payload=JSON.parse(preview.text.split('\n').at(-1));
 assert.equal(payload.type,'proposal');
 assert.equal(payload.draft.confirmed,false);
 assert.equal(payload.draft.amount,2000000);
 assert.equal(calls,1);
 const before=structuredClone(db);
 for(const [type,match] of [["report",/Doanh thu/],["funds",/F ·/],["alerts",/Đang xử lý/],["debt",/Không có nợ/],["stock",/TỒN KHO/]]){
  answer={type,branch:"B",op:"f11_append",confirmed:true};
  const result=await askAI(aiText);
  assert.match(result.text,match);
  assert.match(result.text,type==="stock"?/^QUÁN VUÔNG/:/^Cơ sở A/);
 }
 const business=state=>state.journal.filter(e=>!['aiReserve','aiUsage'].includes(e.type));

 assert.match((await tap(await tap(await msg('/soquy')),3)).text,/600 token/);
 console.log("PASS five read routes ignore injected writes and branch changes");
 answer={type:"expense",note:"test",amount:1};
 for(const type of ['order','inbound','outbound']){
  answer={type,confirmed:true,lines:[{name:'Gạo',quantity:1.5,unit:'kg',price:1}]};
  const result=await askAI(aiText);
  assert.match(result.text,type==='order'?/37.500đ/:/Chưa thay đổi tồn kho/);
  assert.doesNotMatch(JSON.stringify(result.reply_markup),/fconfirm/);
 }
 answer={type:'analysis'};
 assert.match((await askAI(aiText)).text,/Thực nhận trừ doanh thu/);
 assert.deepEqual(business(db),business(before));
 console.log('PASS Telegram review-only drafts and local reconciliation');
 for(answer of [{type:'expense',amount:-1,note:'test'},{...answer,type:'payment'},{type:'expense',amount:1.5,note:'test'},{}]){
  assert.match((await askAI(aiText)).text,/Chưa tạo/);
 }
 globalThis.fetch=async()=>new Response('fixture-only',{status:402});
 assert.match((await askAI(aiText)).text,/Chưa tạo/);
 console.log('PASS DeepSeek explicit opt-in, draft only, invalid outputs and billing error');
}finally{
 globalThis.fetch=oldFetch;
 if(oldKey===undefined)delete process.env.DEEPSEEK_API_KEY;else process.env.DEEPSEEK_API_KEY=oldKey;
}

{
 const owner={owner:true,id:'web:admin'};
 const rule=write('rule',{code:'01.01',config:{active:false}});
 const n=db.journal.length;
 const lost=async p=>{
  const result=await rpc(p);
  if(p.op==='f11_append')throw Error('TIMEOUT');
  return result;
 };
 const send=(data,source='portal')=>finance11(rpc,owner,source,data,true);
 assert.ok((await finance11(lost,owner,'portal',rule,true)).duplicate);
 assert.ok((await send({...Object.fromEntries(Object.entries(rule).reverse()),revision:n+1})).duplicate);
 await assert.rejects(send({...rule,code:'01.02'}),/CONFLICT/);
 await assert.rejects(send(rule,'telegram'),/CONFLICT/);
 assert.equal(db.journal.length,n+1);
 const audit=(await finance11(rpc,owner,'portal',{branch:'A'})).audit;
 assert.equal(audit[0].id,rule.id);
 assert.equal(audit[0].actor,owner.id);
 assert.equal(audit[0].config,undefined);
 assert.ok(!(await finance11(rpc,owner,'portal',{branch:'B'})).audit.some(a=>a.id===rule.id));
 console.log('PASS lost ACK, reordered retry, conflicting payload, cross-channel spoof and scoped audit');
}
{
 const owner={owner:true,id:'web:admin'};
 const n=db.journal.length;
 const request=write('fund',{name:'Concurrent retry',kind:'cash',opening:0});
 const cas=async p=>{
  if(p.op==='f11_append'&&p.revision!==db.journal.length)throw Error('VERSION_CONFLICT');
  return rpc(p);
 };
 const results=await Promise.all([1,2].map(()=>finance11(cas,owner,'portal',request,true)));
 assert.equal(results.filter(r=>r.duplicate).length,1);
 assert.equal(db.journal.length,n+1);
 console.log('PASS simultaneous submissions create one fund and one audit event');
}

{
 db.ledger.sales.push({id:'TEST03',customer:'Test',branch:'A',amount:100000,paid:0,day});
 const web=async()=> (await call('admin')).json();
 const before=await web();
 const choose=async()=>tap(await tap(await msg('/congno')));
 const methods=await choose();
 assert.match(methods.text,/TEST03/);
 assert.ok(methods.reply_markup.inline_keyboard.flat().every(b=>Buffer.byteLength(b.callback_data)<=64));
 const cash=await tap(methods);
 const partial=await msg('40000',cash);
 assert.match(partial.text,/Còn nợ 60.000đ/);
 const n=db.journal.length;
 assert.match((await tap({...partial,text:partial.text.replace('40000','90000')})).text,/bị thay đổi/);
 assert.equal(db.journal.length,n);
 assert.match((await tap(partial)).text,/Đã ghi/);
 assert.match((await tap(partial)).text,/trước đó/);
 assert.equal(db.journal.length,n+1);
 assert.match((await msg('40000',cash)).text,/thay đổi/);
 const mid=await web();
 assert.equal(mid.obligations.find(o=>o.id==='TEST03').due,60000);
 assert.equal(mid.funds[0].balance-before.funds[0].balance,40000);
 const wire=await tap(await choose(),1);
 assert.match(wire.text,/Chuyển khoản/);
 assert.match((await msg('60000',wire)).text,/Chưa ghi/);
 assert.match((await tap(await msg('60000 | abc',wire))).text,/đã được ghi/);
 const full=await msg('60000 | TEST03-BANK',wire);
 assert.match(full.text,/Đã thanh toán đủ/);
 assert.equal(db.journal.length,n+1);
 assert.match((await tap(full)).text,/Đã thanh toán đủ/);
 const end=await web();
 assert.equal(end.obligations.find(o=>o.id==='TEST03').due,0);
 assert.equal(end.funds.find(f=>f.id===bank.id).balance-before.funds.find(f=>f.id===bank.id).balance,60000);
 assert.equal(end.report.revenue,before.report.revenue);
 assert.equal(end.report.received-before.report.received,100000);
 assert.equal(end.audit.filter(e=>e.ref==='TEST03'&&e.source==='telegram').length,2);
 console.log('PASS Telegram cash partial + bank full, stale and forged forms, replay, balances, revenue and audit');
}
for(let i=0;i<11;i++)db.ledger.sales.push({id:'PAGE'+i,branch:'A',amount:100,paid:0,day});
const pageTwo=await tap(await tap(await msg('/congno')));
assert.match(pageTwo.text,/PAGE10/);
assert.match((await tap(pageTwo,1)).text,/PAGE10/);
console.log('PASS paginated debt list reaches later orders');
{
 const empty={branches:[],journal:[],ledger:{sales:[],events:[]}};
 assert.equal((await finance11(async()=>empty,{owner:true,id:'admin'},'portal',{})).legacy,true);
 assert.equal((await finance11(async()=>empty,{owner:false,id:'staff'},'portal',{})).legacy,false);
 assert.equal((await finance11(async()=>({...empty,journal:[{type:'policy'}]}),{owner:true,id:'admin'},'portal',{})).legacy,false);
 console.log('PASS transition from legacy finance without duplicate ledgers');
}
