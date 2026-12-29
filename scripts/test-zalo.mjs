import assert from 'node:assert/strict';
import {zaloEnabled,zaloConfigured,verifyZaloBot,sendZaloText,sendZaloPhoto,notifyZaloInbound} from '../server/zalo.js';
import {processInbound} from '../server/telegram-inbound.js';
const env={QV_ZALO_ENABLED:'true',ZALO_BOT_TOKEN:'1234:test-token',ZALO_REPORT_CHAT_ID:'zgr-test-group'};
assert.equal(zaloEnabled(env),true);
assert.equal(zaloEnabled({...env,QV_ZALO_ENABLED:'false'}),false);
assert.equal(zaloConfigured({...env,ZALO_REPORT_CHAT_ID:'https://zalo.me/g/example'}),false);
let calls=0;
const request=async(url,options)=>{
 assert(url.startsWith('https://bot-api.zaloplatforms.com/bot1234:test-token/'));
 assert.equal(options.redirect,'error');calls++;
 if(url.endsWith('getMe'))return Response.json({ok:true,result:{id:'test'}});
 if(url.endsWith('sendMessage')){assert.deepEqual(JSON.parse(options.body),{chat_id:'zgr-test-group',text:'KIỂM THỬ'})}
 if(url.endsWith('sendPhoto')){assert.equal(options.body.get('chat_id'),'zgr-test-group');assert.match(options.body.get('caption'),/ĐƠN HÀNG MỚI.*QV 281226 001/s);assert(options.body.get('photo') instanceof Blob)}
 return Response.json({ok:true,result:{message_id:'test-id'}});
};
assert.equal(await verifyZaloBot({env,request}),'sent');
assert.equal(await sendZaloText('KIỂM THỬ',{env,request}),'sent');
assert.equal(await sendZaloPhoto({code:'QV20261228-001',total:52000},Buffer.from('test'),{env,request}),'sent');
assert.equal(await sendZaloText('bad',{env:{...env,QV_ZALO_ENABLED:'false'},request}),'failed');
assert.equal(await sendZaloText('a'.repeat(2001),{env,request}),'failed');
assert.equal(calls,3);
assert.equal(await sendZaloText('test',{env,request:async()=>Response.json({ok:false,error_code:429},{status:429})}),'retry');
assert.equal(await sendZaloText('test',{env,request:async()=>Response.json({ok:false,error_code:403},{status:403})}),'failed');
assert.equal(await sendZaloText('test',{env,request:async()=>{throw Error('secret in URL')}}),'unknown');
let status,committed=false,sends=0,notes=[];
const id='a'.repeat(32),receipt={id:'NK-20261228-001',lines:[{name:'Hành phi',unit:'kg',quantity:2,after:10}]};
const rpc=async p=>{
 if(p.op==='inbound_commit'){const duplicate=committed;committed=true;return {...receipt,duplicate}}
 if(p.op==='zalo_inbound_claim'){assert(committed);assert.equal(p.id,id);if(status&&status!=='retry')return {state:status};status='claimed';return {state:status,receipt}}
 if(p.op==='zalo_inbound_finish'){assert.equal(status,'claimed');status=p.state;return {recorded:true}}
 throw Error('UNEXPECTED');
};
const mirror=(id,opts)=>notifyZaloInbound(id,{...opts,send:async text=>{sends++;assert.match(text,/NK-20261228-001/);assert.match(text,/Hành phi: \+2 kg \| Tồn 10 kg/);return sends===1?'retry':'sent'}});
const ctx={env,chatId:'123',manager:'123',rpc,mirror,loadStock:async()=>[],send:async(m,p)=>{if(p.text)notes.push(p.text);return {message_id:1}},callback:{id:'q',data:'nk:ok:'+id}};
await processInbound(ctx);assert.equal(sends,2);assert.match(notes.at(-1),/ĐÃ NHẬP KHO/);assert.match(notes.at(-1),/Zalo: Đã gửi/);
await processInbound(ctx);assert.equal(sends,2);assert.match(notes.at(-1),/Không nhập trùng/);assert.match(notes.at(-1),/Zalo: Đã gửi/);
await processInbound(ctx);assert.equal(sends,2);
console.log('PASS Zalo outbound API: gate, group-only, no token logs, text/photo, rate limit, ambiguous failure, committed receipt mirror.');
const stockOnly={...env,QV_ZALO_ENABLED:'false',QV_ZALO_STOCK_ENABLED:'true'};
assert.equal(zaloEnabled(stockOnly),false);
assert.equal(await sendZaloText('KIỂM THỬ',{env:stockOnly,request}),'sent');
const beforePhoto=calls;
assert.equal(await sendZaloPhoto({code:'QV20261228-001'},Buffer.from('fake'),{env:stockOnly,request}),'failed');
assert.equal(calls,beforePhoto);
console.log('PASS stock-only mode excludes invoice images');
