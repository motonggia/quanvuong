import assert from 'node:assert/strict';
import {setup} from './setup-finance11.mjs';
import {view} from '../server/f11/service.js';
const data={branches:[],branch:null,categories:[],items:[{sku:'test'}],slots:['06:00']};
const db={revision:0,journal:[],ledger:{sales:[],events:[]}};
const rpc=async p=>{
 switch(p.op){
 case 'master':return {data:structuredClone(data),version:1};
 case 'backup':return {verified:true,digest:'test'};
 case 'save_master':Object.assign(data,p.data);return {};
 case 'f11_read':return structuredClone({...db,branches:data.branches,categories:data.categories});
 case 'f11_append':assert.equal(p.revision,db.revision++);db.journal.push(p.event);return {id:p.event.id};
 default:throw Error(p.op);
 }
};
const cfg={commit:'test',shop:{id:'S',name:'shop'},kitchen:{id:'K',name:'kitchen'},ownership:'own',costSource:'kitchen'};
const run=()=>setup(rpc,{VERCEL_ENV:'production',QV_F11_SETUP:JSON.stringify(cfg),QV_FINANCE11_OWNER:'test',QV_FINANCE11:'true',VERCEL_GIT_COMMIT_SHA:'test'});
await run();await run();
assert.equal(db.journal.length,1);
assert.equal(data.categories.length,6);
assert.deepEqual(data.items,[{sku:'test'}]);
const v=view(await rpc({op:'f11_read'}),{id:'web:test',owner:true},{branch:'S'},Date.now());
assert.equal(v.today,null);assert.equal(v.policyDraft.bps,5500);assert.equal(v.policy,undefined);
Object.assign(cfg,{limit:5000,allowDebt:false});
await run();await run();
assert.equal(db.journal.length,2);assert.equal(db.journal[1].limit,5000);
data.branch='K';await assert.rejects(run());
console.log('PASS branch initialization, pending terms, audit, activation and replay protection');
