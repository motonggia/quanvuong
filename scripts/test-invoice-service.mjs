import assert from 'node:assert/strict';
import { handleInvoice } from '../api/invoice.js';
import { notifyInvoiceSafely, customerDeliveryProfile } from '../server/invoice-service.js';
const id='11111111-1111-4111-8111-111111111111',user='0900000001',domain='https://test.invalid';
const invoice={id,code:'QV20261228-001',customer:user,total:52000};
let owner=user,role='customer',rendered=0;
const DB={prepare(sql){return {bind(...args){return {first:async()=>sql.includes('FROM sessions')?{username:owner,role}:sql.includes('display_name')?{display_name:'Test',address:'Test address'}:null}}}}};
const env={DB,dataBackend:'google',googleRpc:async p=>{
 if(p.op==='invoice_get')return p.customer===null||p.customer===user?invoice:null;
 if(p.op==='snapshot')return [[[]],[[]],[[]],[[]],[[]]];
 throw Error('UNEXPECTED');
}};
const render=async()=>{rendered++;return {pdf:Buffer.from('%PDF-test'),png:Buffer.from('png-test')}};
const get=(cookie=true)=>handleInvoice(new Request(domain+'/api/invoice?id='+id,{headers:cookie?{cookie:'qv_session='+'a'.repeat(64)}:{}}),{loadEnv:()=>env,render,enabled:()=>true});
assert.equal((await get(false)).status,401);
owner='0900000002';assert.equal((await get()).status,404);assert.equal(rendered,0);
owner=user;const ok=await get();assert.equal(ok.status,200);assert.equal(ok.headers.get('cache-control'),'private, no-store');assert.equal(await ok.text(),'%PDF-test');assert.equal(rendered,1);
role='admin';owner='admin';assert.equal((await get()).status,200);
const profile=await customerDeliveryProfile(DB,{role:'customer',username:user});assert.equal(profile.phone,user);assert.equal(profile.name,'Test');
let states={manager:'pending',group:'pending',zalo:'pending'},sendCount=0;
const rpc=async p=>{
 if(p.op==='invoice_get')return invoice;
 if(p.op==='invoice_claim'){const targets=p.targets.filter(t=>['pending','retry'].includes(states[t]));for(const t of targets)states[t]='sending';return {targets}}
 if(p.op==='invoice_finish'){Object.assign(states,p.states);return {recorded:true}}
 throw Error('OP');
};
const config={TELEGRAM_BOT_TOKEN:'123456:fake_token_123456',TELEGRAM_MANAGER_CHAT_ID:'12345',TELEGRAM_GROUP_CHAT_ID:'-10012345',QV_ZALO_ENABLED:'true',ZALO_BOT_TOKEN:'fake_zalo_token_1234',ZALO_REPORT_CHAT_ID:'zgr-test-group'};
const request=async (url,opt)=>{sendCount++;assert(url.endsWith('/sendPhoto'));assert(opt.body.get('photo') instanceof Blob);assert(opt.body.get('caption').includes('QV 281226 001'));return new Response(JSON.stringify({ok:true,result:{message_id:'123'}}),{status:200})};
const res=await notifyInvoiceSafely(id,{rpc,env:config,render,request});assert.equal(res.status,'sent');assert.equal(sendCount,3);
assert.equal((await notifyInvoiceSafely(id,{rpc,env:config,render,request})).status,'already_claimed');assert.equal(sendCount,3);assert(Object.values(states).every(v=>v==='sent'));
console.log('PASS invoice permissions, profile, full image upload to 3 configured targets, duplicate suppression');

let manual=0;
const check=async(method='GET',format='png')=>handleInvoice(new Request(domain+'/api/invoice?id='+id+'&action=resend&format='+format,{method,headers:{origin:domain,cookie:'qv_session='+'a'.repeat(64),'x-qv-resend':'1'}}),{
 loadEnv:()=>env,enabled:()=>true,render:async v=>{assert.equal(v.code,'QV20261228-001');assert.equal(v.total,52000);return render()},
 resend:async v=>{manual++;assert.equal(v.code,'QV20261228-001');return {status:'sent'}}
});
role='customer';owner='0900000002';assert.equal((await check()).status,404);
owner=user;assert.equal((await check()).status,200);assert.equal((await check('GET','pdf')).status,200);
assert.equal((await check('POST')).status,403);assert.equal(manual,0);
role='admin';assert.equal((await check('POST')).status,200);assert.equal(manual,1);
const {resendInvoice}=await import('../server/invoice-service.js');
assert.equal((await resendInvoice(invoice,{env:config,render,request})).status,'sent');
assert.equal(sendCount,6);
console.log('PASS stored invoice view, owner isolation, admin-only explicit resend, no order or stock writes');
const {alertZalo,retryZalo}=await import('../server/zalo-delivery.js');
let attempts=0,alerts=[];
assert.equal(await retryZalo(async()=>{attempts++;return 'unknown'}),'unknown');
assert.equal(attempts,1);
const only=await resendInvoice(invoice,{env:config,render,only:'zalo',request:async(url,o)=>{
 assert(url.startsWith('https://bot-api.zaloplatforms.com/'));return request(url,o);
}});
assert.deepEqual(only.states,{zalo:'sent'});
states.zalo='pending';
await notifyInvoiceSafely(id,{rpc,env:config,render,request:async()=>{throw Error('network')},alert:(label,state,opts)=>alertZalo(label,state,{...opts,send:async(m,p)=>alerts.push(p)})});
assert.equal(states.zalo,'unknown');
assert.equal(alerts.length,1);assert.equal(alerts[0].chat_id,config.TELEGRAM_MANAGER_CHAT_ID);
assert.equal(alerts[0].reply_markup.inline_keyboard[0][0].callback_data,'q:zreview:'+id);
assert.equal((await notifyInvoiceSafely(id,{rpc,env:config,render,request})).status,'already_claimed');
console.log('PASS private alerts, isolated Zalo resend, ambiguous result suppressed');
