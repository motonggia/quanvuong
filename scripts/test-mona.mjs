import assert from 'node:assert/strict';
import {randomBytes,createHmac} from 'node:crypto';
import {simulate,handleSandbox,reconcile} from '../server/mona-sandbox.js';
import {record} from '../api/mona-sandbox.js';
import {readFileSync} from 'node:fs';
const env={VERCEL_ENV:'preview',QV_MONA_SANDBOX:'true',MONA_CLIENT_ID:'test',MONA_CLIENT_SECRET:'mock',MONA_SBX_VA:'SBX001',MONA_SBX_WEBHOOK_SECRET:randomBytes(32).toString('hex')};
const docs=[{code:'PT-010126-8000001',amount:125000,pending:true},{code:'QV20260101-001',amount:125000,pending:true}];
let body;
const fake=async(url,opts)=>{
 assert.equal(opts.redirect,'error');
 if(url.endsWith('oauth/token'))return Response.json({data:{access_token:'test'}});
 assert.equal(url,'https://api.monapay.vn/api/v1/sandbox/transactions');
 assert.equal(opts.headers.Authorization,'Bearer test');
 body=JSON.parse(opts.body);
 assert.equal(body.virtual_account_number,'SBX001');
 return Response.json({data:{...body,is_sandbox:true,account_number:env.MONA_SBX_VA}});
};
await assert.rejects(simulate({...env,VERCEL_ENV:'production'},docs[0],fake));
await simulate(env,docs[0],fake);
const base={type:'income',account_number:env.MONA_SBX_VA,...body};
const run=(p,store,overrides={},age=0,invalid=false)=>{
 const ts=String(Math.floor(Date.now()/1000)-age),raw=JSON.stringify(p);
 const sig=createHmac('sha256',env.MONA_SBX_WEBHOOK_SECRET).update(ts+'.'+raw).digest('hex');
 return handleSandbox(new Request('https://example.invalid/api/mona-sandbox',{method:'POST',body:raw+(invalid?' ':''),headers:{'Content-Type':'application/json','x-mona-timestamp':ts,'x-mona-signature':'sha256='+sig}}),{...env,...overrides},store);
};
const store=(p,match)=>match(p,docs).status;
assert.equal((await run(base,store,{VERCEL_ENV:'production'})).status,404);
assert.equal((await run(base,store,{},301)).status,401);
assert.equal((await run(base,store,{},0,true)).status,401);
for(const change of [{type:'expense'},{is_sandbox:false},{account_number:'123456'},{amount:0},{transaction_code:'REAL'}])assert.equal((await run({...base,...change},store)).status,400);
assert.equal((await run(base,()=>{throw Error()})).status,503);
assert.equal((await (await run(base,store)).json()).status,'awaiting_owner');
assert.equal(reconcile({...base,amount:120000},docs).status,'mismatch');
assert.equal(reconcile({...base,description:'QV PC0101268000001'},docs).status,'unmatched');
assert.equal(reconcile({...base,description:'QV 010126 001'},docs).code,docs[1].code);
assert.equal(reconcile(base,[...docs,...docs]).status,'unmatched');
console.log('PASS 44 isolated MONA sandbox mock API, signed webhook, invoice, receipt, mismatch and Production guard');
if(process.argv[2]){
 const {PGlite}=await import(process.argv[2]);
 const db=new PGlite();
 await db.exec(readFileSync(new URL('mona-sandbox.sql',import.meta.url),'utf8'));
 for(const d of docs)await db.query('INSERT INTO qv_mona_sbx.documents(code,amount) VALUES($1,$2)',[d.code,d.amount]);
 const persist=(p,match)=>record(db,p,match);
 for(const [p,status] of [[base,'awaiting_owner'],[base,'duplicate'],[{...base,transaction_code:'SANDBOX-QV-other'},'check_duplicate_payment']]){
  assert.equal((await (await run(p,persist)).json()).status,status);
 }
 const rows=(await db.query('SELECT preview FROM qv_mona_sbx.receipts WHERE preview IS NOT NULL')).rows;
 assert.equal(rows.length,1);assert.match(rows[0].preview,/Chưa ghi sổ/);
 await db.close();
 console.log('PASS 44 isolated PostgreSQL replay and duplicate payment');
}
import {verifyPreviewClient} from '../server/mona-sandbox.js';
const preview={...env,VERCEL_GIT_COMMIT_REF:'codex/receipts-v1',QV_MONA_SANDBOX:'false'};
const check=async(url,opts)=>{
 if(url.endsWith('/oauth/token'))return Response.json({access_token:'mock'});
 assert.equal(url,'https://api.monapay.vn/api/v1/client/me');
 assert.equal(opts.method,'GET');
 assert.equal(opts.headers.Authorization,'Bearer mock');
 return Response.json({data:{id:'mock'}});
};
assert.equal(await verifyPreviewClient(preview,check),'VERIFIED');
assert.equal(await verifyPreviewClient({...preview,VERCEL_ENV:'production'},check),'SKIP');
assert.equal(await verifyPreviewClient({...preview,VERCEL_GIT_COMMIT_REF:'other'},check),'SKIP');
await assert.rejects(verifyPreviewClient(preview,async()=>new Response(null,{status:401})));
await assert.rejects(verifyPreviewClient(preview,async()=>Response.json({access_token:'mock'})));
console.log('PASS MONA read-only profile mock');
import {inspectMona} from '../server/mona-sandbox.js';
const summary=await inspectMona('mock',async(url,o)=>{
 assert.equal(o.method,'GET');
 return Response.json({data:url.endsWith('client-webhooks')?[{is_active:true,webhook_url:'private'}]:
 url.includes('client/bank-accounts')?{items:[{id:'12345678-1234-1234-1234-123456789abc'}]}:
 [{virtual_account_number:'private',is_active:true},{virtual_account_number:'SBX123'}]});
});
assert.deepEqual(summary,{accounts:1,acbVA:1,activeFlag:1,hooks:1,enabled:1,global:1});
assert.deepEqual(await inspectMona('mock',async()=>new Response(null,{status:403})),{acbError:'HTTP_403',hookError:'HTTP_403'});
const account={account:'12345678',name:'TEST',holder:'TEST ACCOUNT',bin:'970416'};
const scan=await inspectMona('mock',async url=>Response.json({data:url.includes('client/bank-accounts')?[{account_number:Number(account.account),account_name:account.holder,id:'12345678-1234-1234-1234-123456789abc'}]:[]}),account);
assert.equal(scan.matches,1);
assert.equal(scan.holder,true);
assert.equal(scan.qr,true);
assert.equal(scan.linkedVA,0);
assert.deepEqual(scan.telegram,{total:0,active:0,scoped:0,allActive:0});
const uuid='12345678-1234-1234-1234-123456789abc';
const scoped=await inspectMona('mock',async (url,opts)=>{
 assert.equal(opts.method,'GET');
 return Response.json({data:url.includes('client/bank-accounts')?[{account_number:account.account,id:uuid}]:
 url.includes('/retrieve')?[{virtual_account_number:'TEST123',id:uuid}]:
 url.endsWith('/details')?{receive_noti_realtime:true}:
 url.endsWith('telegram-configs')?[{virtual_account_id:uuid,is_active:true,group_id:'PRIVATE'}]:[]});
},account);
assert.deepEqual(scoped.telegram,{total:1,active:1,scoped:1,allActive:0});
assert.deepEqual(scoped.notifications,['REALTIME']);
assert.doesNotMatch(JSON.stringify(scoped),/PRIVATE|TEST123|12345678/);
