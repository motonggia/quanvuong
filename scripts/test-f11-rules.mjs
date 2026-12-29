import assert from 'node:assert/strict';
import {catalog} from '../server/f11/catalog.js';
import {detect,detectors,reminders,configured} from '../server/f11/rules.js';
const c={active:true,assignee:'A',approver:'B',recipient:'owner',requiresEvidence:true,channel:'telegram',mode:'repeat',interval:10,minimum:20,tolerance:1,maximum:50,limit:10,lead:5,window:2,escalate:4,supervisor:'owner',maxAttempts:2};
const due={due:5,paid:0},partial={due:3,paid:2},over={excess:2},before={...due,dueAt:103},now={...due,dueAt:100},late={...due,dueAt:90},dup={duplicate:true},pending={pending:true},unconfirmed={unconfirmed:true};
const cases=[
 ['sale',due,partial,over,dup,{refundPending:true}],['day',{unclosed:true}],
 ['count',{difference:1},{difference:-1}],['fund',{balance:-1},{balance:10}],
 ['reconciliation',{difference:-2},{uncounted:true}],['bank',{unmatched:true}],['transfer',pending],
 ['settlement',{unsettled:true},due,partial,over,pending,late,{due:11},{wrongRatio:true}],
 ['receivable',due,before,now,late,partial,unconfirmed],
 ['payable',due,before,now,late,over,dup,{due:8,available:7}],
 ['expense',unconfirmed,due,{requiresEvidence:true},dup,{exceedsAuthority:true},{wrongBranch:true}],
 ['recurring',...['rent','utilities','salary','software','tax','other'].map(category=>({...due,category}))],
 ['stock',{difference:2},{loss:1},{discarded:true},{cost:51},{unmatched:true}],
 ['profit',...['product','outlet','kitchen','system'].map(level=>({profit:-1,level}))],
 ['workflow',pending,{open:true},{unsynced:true},{deliveryFailed:true}]
].flatMap(([kind,...cases])=>cases.map(v=>({...v,kind,id:'T',branch:'B'})));
const tests=[{deadline:103},{deadline:100},{deadline:95},due,partial,over,{pendingReceipt:true},{pendingApproval:true},{unsettled:true},{unmatched:true},{difference:-1},{needsExplanation:true},{status:'open'},{extended:true,deadline:100},{deadline:95},{status:'closed'},{status:'open'},{retryable:true,attempts:1,retryAt:99}];
assert.equal(cases.length,60);
assert.equal(Object.keys(catalog).length,78);
for(const [i,v] of cases.entries()){
 const code=Object.keys(catalog)[i];
 assert.equal(detectors[code].kind,v.kind);
 assert.equal(detect([v],{},100).size,0);
 assert.equal(detect([v,v],{[code]:c},100).size,1,code);
 assert.equal(detect([{kind:v.kind,branch:'B',balance:30}],{[code]:c},100).size,0,code);
 console.log('PASS',code,catalog[code]);
}
for(const [i,v] of tests.entries()){
 const code='TB.'+String(i+1).padStart(2,'0');
 assert.equal(configured(code,{}),false);
 assert.equal(configured(code,c),true);
 assert.ok(reminders[code](v,c,100),code);
 assert.ok(!reminders[code]({},c,100),code);
 console.log('PASS',code,catalog[code]);
}

// Exercise persisted claims and deliveries with isolated source events and a fake transport.
const {tick}=await import('../server/f11/alerts.js');
const {deliver}=await import('../server/f11/worker.js');
async function exercise(code,fact,reminder){
 const branch='B',events=[],sent=[];
 const rule=code=>({type:'rule',branch,code,config:{...c}});
 const db={branches:[{id:branch,active:true}],journal:[rule(code)],ledger:{sales:[],events:[]},observations:[{...fact,branch,id:'test'}]};
 if(reminder)db.journal.push(rule(reminder));
 const rpc=async p=>{
  if(p.op==='f11_read')return structuredClone({...db,revision:db.journal.length});
  if(p.revision!==db.journal.length)throw Error('VERSION_CONFLICT');
  db.journal.push(p.event);
 };
 const send=async job=>{
  events.push(job.rule);
  if(reminder==='TB.18'&&events.length===1)return 'retry';
  return deliver(job,{TELEGRAM_MANAGER_CHAT_ID:'111'},async(method,data)=>{
   assert.equal(method,'sendMessage');
   assert.equal(data.chat_id,'111');
   assert.ok(data.text.includes(code)||job.summary);
   sent.push(job.rule);
   return {message_id:1};
  });
 };
 const run=(now=100)=>tick(rpc,branch,send,()=>now);
 await run();
 const issue=db.journal.find(e=>e.type==='open');
 assert.ok(issue,code);
 if(reminder==='TB.14')db.journal.push({branch,type:'extend',ref:issue.id,deadline:100});
 if(reminder==='TB.16'){
  db.observations=[];
  db.journal.push({branch,type:'resolve',ref:issue.id});
 }
 await run(reminder==='TB.18'?110:100);
 await run(reminder==='TB.18'?110:100);
 const expected=reminder&&reminder!=='TB.18'?[code,reminder]:[code];
 assert.deepEqual(sent,expected,reminder||code);
 assert.equal(db.journal.filter(e=>e.result==='sent').length,expected.length);
 db.observations=[];
 if(reminder!=='TB.16')db.journal.push({branch,type:'resolve',ref:issue.id});
 await run(500);
 assert.deepEqual(sent,expected);
}
for(const [i,fact] of cases.entries())await exercise(Object.keys(catalog)[i],fact);
for(const [i,v] of tests.entries()){
 await exercise('04.01',{...due,...v,kind:'receivable',dueAt:v.deadline},Object.keys(reminders)[i]);
}
console.log('PASS simulated worker lifecycle 60 detectors + 18 reminder paths');
