import assert from 'node:assert/strict';
import {processSlips} from '../server/slip-jobs.js';
import {groupCopy,markSlip} from '../server/slip-delivery.js';
import {describeSlip,renderSlip,slipHTML} from '../server/slips.js';
import {freezeSummary} from '../server/slip-summary.js';
import {writeFileSync} from 'node:fs';
const env={TELEGRAM_MANAGER_CHAT_ID:'123',TELEGRAM_GROUP_CHAT_ID:'-987',TELEGRAM_BOT_TOKEN:'1:dummy',QV_ZALO_ENABLED:'true',ZALO_BOT_TOKEN:'fixture-test',ZALO_REPORT_CHAT_ID:'zgr-demo'};
const db={journal:[],revision:0,branches:[{id:'a',name:'Bếp mẫu'}],ledger:{sales:[]}};
const base={branch:'a',at:Date.parse('2026-06-15T09:30:00+07:00'),day:'2026-06-15',actor:'PrivateActor'};
const events=[
 {type:'fund',id:'in',kind:'bank',name:'PrivateBank',opening:8765432},
 {type:'fund',id:'out',kind:'bank',name:'PrivateBank2',opening:100},
 {type:'transfer',id:'tx',from:'in',to:'out',amount:1456789,note:'PrivateNote'},
 {type:'expense',id:'ex',from:'out',amount:377500,note:'PrivateNote'},
 {type:'adjust',id:'adj',reverses:'expense',ref:'ex',to:'out',amount:377500,note:'PrivateNote'},
 {type:'income',id:'inc',to:'in',amount:25000,note:'PrivateNote'}
];
for(const type of ['count','close','bill','receivable','slipResult','proposal'])assert.equal(markSlip({type}).dispatchVersion,undefined);
for(const type of ['purchase','payment','remit','accept'])assert.equal(markSlip({type}).dispatchVersion,18);
const files=[],seen=[],alarms=[],waits=[];
const rpc=async p=>{
 if(p.op==='f11_read')return structuredClone(db);
 if(p.op==='voucher_list')return files;
 if(p.op==='voucher_save'){
  if(!files.some(f=>f.ref===p.ref))files.push(p);
  return {id:p.sourceHash};
 }
 assert.equal(p.op,'f11_append');
 if(p.revision!==db.revision)throw Error('VERSION_CONFLICT');
 db.journal.push(p.event);db.revision++;return {id:p.event.id};
};
const request=async(url,{body})=>{
 if(url.endsWith('sendMessage')){
  const m=JSON.parse(body);assert.equal(m.chat_id,'123');alarms.push(m.text);
  return Response.json({ok:true,result:{message_id:1}});
 }
 const chat=body.get('chat_id'),caption=body.get('caption'),photo=await body.get('photo').text();
 seen.push({chat,caption,photo});
 if(chat===env.ZALO_REPORT_CHAT_ID&&caption.includes('PC-')&&seen.filter(x=>x.chat===chat&&x.caption===caption).length===1)return Response.json({ok:false,error_code:429},{status:429});
 if(chat==='-987'&&caption.includes('PT-'))throw Error('TIMEOUT');
 if(chat==='-987'&&caption.includes('DCT-'))return Response.json({ok:false,error_code:403},{status:403});
 return Response.json({ok:true,result:{message_id:'1'}});
};
const opts={request,render:async d=>Buffer.from(JSON.stringify(d).padEnd(220)),wait:async ms=>waits.push(ms)};
for(const raw of events){
 const e=markSlip({...base,...raw});
 freezeSummary(db,e,env);db.journal.push(e);db.revision++;
 const d=groupCopy(describeSlip(db,e,1),e);
 if(['DK','NB','DCT'].includes(d.kind)){
  assert.equal(d.total,undefined);assert.deepEqual(d.entries,[['Cơ sở','Bếp mẫu']]);
  assert.doesNotMatch(slipHTML(d,true),/SỐ TIỀN|Bằng chữ|PrivateActor|PrivateBank/);
 }
 if(process.argv.includes('--save')&&['DK','NB','PC'].includes(d.kind))writeFileSync('/workspace/shared/downloads/QV18-'+d.kind+'.png',await renderSlip(d,true));
 await Promise.all([processSlips(rpc,env,opts),processSlips(rpc,env,opts)]);
}
await processSlips(rpc,env,opts);
assert.equal(files.length,6);
assert.equal(seen.filter(x=>x.chat==='123').length,6);
assert.equal(seen.filter(x=>x.chat==='-987').length,7);
assert.equal(seen.filter(x=>x.chat==='zgr-demo').length,7);
assert.equal(alarms.length,2);assert.equal(waits.length,2);
for(const r of seen.filter(x=>x.chat!=='123')){
 assert.doesNotMatch(r.photo+r.caption,/Private|Số dư trước|Tổng thu|Tổng chi|Tổng nợ|8765432|1456789/);
 if(/DK-|NB-|DCT-/.test(r.caption))assert.doesNotMatch(r.photo,/377500|total|Bằng chữ/);
}
assert.equal(seen.filter(x=>x.chat==='-987'&&x.caption.includes('PT-')).length,1);
assert.deepEqual(db.journal.find(x=>x.type==='slipResult'&&x.slip==='ex').attempts.zalo,['retry','sent']);
const stuck={type:'slipClaim',slip:'stuck',code:'PC-TEST',branch:'a',dispatchVersion:18,targets:['owner','group','zalo'],at:0};
db.journal.push(stuck);
await processSlips(rpc,env,opts);await processSlips(rpc,env,opts);
assert.equal(alarms.length,3);assert.equal(seen.length,20);
console.log('PASS 18 private owner, 2 redacted groups, retries by destination, unknown outcome, stale claim, concurrent deduplication');
