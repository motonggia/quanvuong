import {setup} from './setup-finance11.mjs';
import assert from 'node:assert/strict';
import {googleRpc} from '../server/google-data.js';
import {view} from '../server/f11/service.js';
import {metrics} from '../server/reports/metrics.js';
import {project} from '../server/f11/ledger.js';

export async function verifyFinance(rpc=googleRpc){
 await setup(rpc);
 const {data}=await rpc({op:'master'});
 const db=await rpc({op:'f11_read'});
 assert.ok(Number.isInteger(db.revision)&&Array.isArray(db.journal));
 assert.deepEqual(db.branches,data.branches);
 const active=db.branches.filter(b=>b.active),now=Date.now();
 const owner={owner:true,id:'release-check'};
 for(const b of active){
  const v=view(db,owner,{branch:b.id},now);
  assert.equal(v.rules.length,78);
  assert.equal(v.revision,db.revision);
  project(db,b.id);
 }
 metrics(db,now);
 const missing=db.ledger.sales.filter(o=>!active.some(b=>b.id===o.branch));
 console.log('F11 bridge verified',JSON.stringify({active:active.length,defaultBranch:active.some(b=>b.id===data.branch),unassigned:missing.length,unpaidUnassigned:missing.some(o=>o.amount>o.paid),policies:db.journal.filter(e=>e.type==='policy').length}));
 const copy=await rpc({op:'backup'});
 assert.ok(copy.verified&&copy.digest&&copy.tabs);
 console.log('F11 private backup and restore verified',copy.day);
 if(process.env.QV_FINANCE11==='true'){
  assert.ok(process.env.QV_FINANCE11_OWNER&&process.env.TELEGRAM_MANAGER_CHAT_ID);
  console.log('F11 finance enabled');
 }
}
