import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {finance11} from '../server/f11/service.js';
import {project} from '../server/f11/ledger.js';
import {processSlips,enqueueStock} from '../server/slip-jobs.js';
const db={journal:[{id:'cash',type:'fund',kind:'cash',branch:'b',opening:0}],ledger:{sales:[],events:[]},branches:[{id:'b',active:true,name:'Test'}],revision:1};
const docs=[],messages=[];
let offline=true;
async function rpc(p){
 switch(p.op){
 case 'f11_read':return structuredClone(db);
 case 'f11_append':
  if(p.revision!==db.revision)throw Error('VERSION_CONFLICT');
  db.journal.push({...p.event,...(['expense','income'].includes(p.event.type)?{slipVersion:1}:{})});db.revision++;return {id:p.event.id};
 case 'audit_list':return [{action:'inbound',tx:'NK-1',id:'stock',at:'2026-06-15T08:00:00+07:00',actor:'test',after:JSON.stringify({branch:'b',lines:[{name:'Test',unit:'kg',quantity:5}]})}];
 case 'voucher_list':return docs;
 case 'voucher_save':
  if(offline)throw Error('OFFLINE');
  if(!docs.some(d=>d.sourceHash===p.sourceHash))docs.push(p);
  return {id:p.sourceHash};
 default:throw Error('BAD_RPC');
 }
}
const env={TELEGRAM_MANAGER_CHAT_ID:'123',TELEGRAM_BOT_TOKEN:'1:test',QV_SLIP_ZALO_TYPES:'PC',QV_FINANCE11_ZALO:'true',QV_ZALO_ENABLED:'true',ZALO_BOT_TOKEN:'fixture-only',ZALO_REPORT_CHAT_ID:'zgr-test'};
const captions=[];
const opts={request:async(url,{body})=>{messages.push(body.get('chat_id'));captions.push(body.get('caption'));return Response.json({ok:true,result:{message_id:'1'}})},render:async d=>Buffer.alloc(200)};
for(const type of ['income','expense']){
 const x={id:randomUUID(),confirmed:true,branch:'b',type,amount:type==='income'?700:300,note:'Test',document:type,party:'Test',[type==='income'?'to':'from']:'cash'};
 await finance11(rpc,{owner:true,id:'web:test'},'portal',x,true);
 assert.ok((await finance11(rpc,{owner:true,id:'web:test'},'portal',x,true)).duplicate);
}
await processSlips(rpc,env,opts);
assert.equal(messages.length,0);
offline=false;
await enqueueStock(rpc,'NK-1');
await Promise.all([processSlips(rpc,env,opts),processSlips(rpc,env,opts)]);
await processSlips(rpc,env,opts);
assert.equal(docs.length,3);
assert.equal(messages.filter(x=>x==='123').length,3);
assert.equal(messages.filter(x=>x==='zgr-test').length,1);
assert.equal(project(db,'b').funds[0].balance,400);
console.log('PASS receipt archive retry, concurrent recovery, private delivery, optional Zalo, no duplicate money');
import {resendSlip} from '../server/slip-jobs.js';
assert.equal(await resendSlip(rpc,'unknown',env,opts.request),'failed');
const file=docs[0];
const read=async p=>p.op==='voucher_list'?[{...file,id:file.sourceHash}]:p.op==='voucher_get'?file:rpc(p);
assert.equal(await resendSlip(read,file.sourceHash,env,opts.request),'sent');
assert.equal(messages.at(-1),'123');
assert.equal(project(db,'b').funds[0].balance,400);
console.log('PASS manual private re-delivery from archive without posting');

assert.match(captions[0],/Số dư sau · 700đ/);
assert.equal(captions.at(-1),captions[0]);
assert.match(captions[messages.indexOf('zgr-test')],/Thanh toán lần này · 300đ/);
assert.doesNotMatch(captions[messages.indexOf('zgr-test')],/Tổng thu|Số dư|Tổng số dư|Quỹ/);
console.log('PASS frozen Telegram caption on resend and restricted Zalo confirmation');
