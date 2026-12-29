import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {monitor,tick,alertAction} from '../server/f11/alerts.js';
const branch='A',user={owner:true,id:'mgr'};
const db={branches:[{id:branch,active:true}],journal:[],ledger:{sales:[{id:'O',branch,paid:0,amount:10,day:'2026-12-29'}]}};
let now=100,afterClaim;
function act(type,opts){
 const e=alertAction(db,user,{confirmed:true,type,branch,id:randomUUID(),note:'review',...opts},'portal',now);
 db.journal.push(e);
}
const config={active:true,assignee:'mgr',approver:'mgr',recipient:'mgr',channel:'telegram',mode:'repeat',interval:10,allowExtension:true};
for(const code of ['01.01','TB.16','TB.18'])act('rule',{code,config:{...config,maxAttempts:2}});
const rpc=async p=>{
 if(p.op==='f11_read')return structuredClone({...db,revision:db.journal.length});
 if(p.revision!==db.journal.length)throw Error('VERSION_CONFLICT');
 db.journal.push(p.event);
 if(p.event.type==='claim')afterClaim?.();
};
const sent=[];
const run=()=>tick(rpc,branch,async j=>{sent.push(j.rule);return sent.length===1?'retry':'sent'},()=>now);
await Promise.all([run(),run()]);
assert.equal(sent.length,1);
now+=10;await run();await run();assert.equal(sent.length,2);
const ref=monitor(db,branch,now).cases[0].id;
act('evidence',{ref});act('explain',{ref});act('extend',{ref,deadline:150});
assert.throws(()=>act('resolve',{ref}),/STILL_OPEN/);
now=135;await run();assert.equal(sent.length,2);
now=150;await run();assert.equal(sent.length,3);
afterClaim=()=>{db.ledger.sales[0].paid=10};
now+=10;await run();assert.equal(sent.length,3);
act('resolve',{ref});await run();now+=20;await run();
assert.deepEqual(sent,['01.01','01.01','01.01','TB.16']);
console.log('PASS F05/F06 concurrent workers, durable retry, extension, evidence, recheck before send, stop and close once');
