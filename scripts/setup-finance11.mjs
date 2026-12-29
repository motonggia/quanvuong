import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import approved from '../docs/finance-v1.1/approved.json' with {type:'json'};
import {finance11} from '../server/f11/service.js';
import {businessDay} from '../server/f11/ledger.js';

export async function setup(rpc,env=process.env,now=Date.now()){
 if(env.VERCEL_ENV!=='production'||!env.QV_F11_SETUP)return;
 const cfg=JSON.parse(env.QV_F11_SETUP);
 if(!cfg.commit||cfg.commit!==env.VERCEL_GIT_COMMIT_SHA)return;
 assert.ok(env.QV_FINANCE11_OWNER&&env.QV_FINANCE11==='true');
 const {kitchen,shop,ownership,costSource,limit,allowDebt}=cfg;
 const user={id:'web:'+env.QV_FINANCE11_OWNER,owner:true};
 assert.ok(kitchen.id!==shop.id&&['own','partner'].includes(ownership)&&['kitchen','outlet'].includes(costSource));
 const branches=[kitchen,shop].map(({id,name})=>({id,name,active:true}));
 const {data,version}=await rpc({op:'master'});
 const expected={...data,branches,branch:shop.id};
 if(!data.categories.length)expected.categories=approved.categories.map(({id,name})=>({id,name,active:true}));
 const policy={zone:approved.zone,cutoff:approved.cutoff,bps:approved.bps,kitchen:kitchen.id,ownership,costSource};
 const complete=Number.isSafeInteger(limit)&&limit>=0&&typeof allowDebt==='boolean';
 const type=complete?'policy':'policyDraft';
 if(!data.branches.length&&data.branch==null){
  const backup=await rpc({op:'backup'});
  assert.ok(backup.verified&&backup.digest);
  await rpc({op:'save_master',actor:user.id,reason:'V1.1 – Khởi tạo cơ sở và danh mục đã duyệt',data:expected,version});
 }
 assert.deepEqual((await rpc({op:'master'})).data,expected);
 const db=await rpc({op:'f11_read'});
 assert.deepEqual(db.branches,branches);
 const find=journal=>journal.findLast(e=>e.branch===shop.id&&e.type===type);
 if(!find(db.journal)){
  assert.ok(!db.journal.some(e=>e.type==='policy'));
  const entry={type,branch:shop.id,id:randomUUID(),revision:db.revision,confirmed:true,...policy};
  if(complete)Object.assign(entry,{limit,allowDebt,effective:businessDay(now,approved)});
  await finance11(rpc,user,'portal',entry,true,now);
 }
 const latest=await rpc({op:'f11_read'});
 const saved=find(latest.journal);
 for(const [key,value] of Object.entries(complete?{...policy,limit,allowDebt}:policy))assert.equal(saved[key],value);
 assert.equal(saved.actor,user.id);
 console.log('F11 setup verified',type,'master and audit');
}
