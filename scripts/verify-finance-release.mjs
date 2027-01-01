import {preview,menu} from '../server/reports/service.js';
import {configOf,daily} from '../server/reports/config.js';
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
 const stock=await rpc({op:'stock'});
 const read=async p=>{assert.equal(p.op,'stock');return stock};
 assert.equal(menu.length,15);
 for(const [code] of menu){
  const result=await preview(read,db,owner,code,now);
  assert.ok(result.approved&&result.text.endsWith('QUANVUONG.ONLINE'));
  assert.doesNotMatch(result.text,/undefined|NaN|\n\n\n/);
 }
 const schedule=await rpc({op:'schedule'});
 for(const [slot,code] of Object.entries(daily)){
  assert.ok(schedule.slots.includes(slot)&&configOf(db).reports[code].enabled);
 }
 assert.ok(['manager','group','zalo'].every(t=>schedule.targets.includes(t)));
 console.log('QV_V11_RENDER_OK 15 reports, 3 daily slots, 3 destinations, no test sends');
 if(process.env.QV_MONA_INCOME_KEY){
  const {route}=await import('../server/income-switch.js');
  const c=route(),fund=db.journal.find(e=>e.id===c.id&&e.type==='fund'&&e.kind==='bank');
  assert.ok(fund&&fund.last4===c.account.slice(-4)&&process.env.QV_MONA_INCOME_KEY.length>=32);
  console.log('QV_MONA_FUND_READY',fund.branch===data.branch?'SAME_BRANCH':'OTHER_BRANCH');
 }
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
