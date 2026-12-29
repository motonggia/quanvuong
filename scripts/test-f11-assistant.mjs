import assert from 'node:assert/strict';
import {askModel,usageText,draftLines,analysisText} from '../server/f11/assistant.js';
const data={branch:'A',items:[{sku:'X1',name:'Gạo',active:true,kind:'product',unit:'kg',step:0.5,price:25000}],units:[{name:'kg',aliases:['ký'],decimals:1}]};
const line={name:'Gạo',unit:'ký',quantity:1.5,price:1};
const draft={type:'order',lines:[line],confirmed:true};
assert.match(draftLines(draft,data,'A'),/37.500đ/);
for(const type of ['inbound','outbound'])assert.match(draftLines({...draft,type},data,'A'),/Chưa thay đổi tồn kho/);
for(const change of [{quantity:-1},{quantity:0.1},{quantity:0.55},{unit:'hộp'},{name:'unknown'}]){
 assert.throws(()=>draftLines({...draft,lines:[{...line,...change}]},data,'A'));
}
assert.throws(()=>draftLines({...draft,lines:[line,line]},data,'A'));
assert.throws(()=>draftLines(draft,data,'B'));
assert.match(analysisText({branch:'A',today:'test',report:{revenue:5000,received:3000,costs:null,profit:null},obligations:[],alerts:[]}),/-2.000đ/);
const db={journal:[],revision:0};
const rpc=async p=>{
 if(p.op==='f11_read')return structuredClone(db);
 if(p.revision!==db.revision)throw Error('VERSION_CONFLICT');
 db.journal.push(p.event);db.revision++;
};
const env={DEEPSEEK_API_KEY:'test',QV_AI_INPUT_VND_PER_M:'1000000',QV_AI_OUTPUT_VND_PER_M:'1000000',QV_AI_MONTHLY_VND:'6512'};
let count=0;
const send=async()=>{
 count++;
 return Response.json({usage:{prompt_tokens:50,completion_tokens:30},choices:[{finish_reason:'stop',message:{content:JSON.stringify(draft)}}]});
};
const ask=(id,opts=env,fetcher=send)=>askModel(rpc,structuredClone(db),{branch:'A',id},'Đặt 1,5 ký gạo','tg:test',opts,fetcher);
const runs=await Promise.allSettled([ask('a'),ask('a')]);
assert.equal(runs.filter(r=>r.status==='fulfilled').length,1);
assert.equal(count,1);
assert.match(usageText(db,env),/80 token · dự toán 80đ/);
await assert.rejects(ask('b'),/AI_LIMIT/);
await assert.rejects(ask('c',{...env,QV_AI_INPUT_VND_PER_M:''}),/AI_CONFIG/);
await assert.rejects(ask('a',{...env,QV_AI_MONTHLY_VND:'30000'}),/AI_REPLAY/);
assert.equal(count,1);
await assert.rejects(ask('d',{...env,QV_AI_MONTHLY_VND:'7000'},async()=>{throw Error()}));
await assert.rejects(ask('e',{...env,QV_AI_MONTHLY_VND:'7000'}),/AI_LIMIT/);
assert.ok(db.journal.every(e=>['aiUsage','aiReserve'].includes(e.type)));
assert.ok(!JSON.stringify(db).includes('Đặt'));
console.log('PASS draft prices and units, branch, discrepancies, concurrent requests, limits and uncertain billing');
