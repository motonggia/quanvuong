import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {draft} from '../server/opening-draft.js';
import {groupBooks} from '../server/group-books.js';
const now=Date.now(),input={nonce:randomBytes(32).toString('hex'),branch:'Test',opening:12345,observedAt:now-60000,name:'Demo',expires:now+300000};
const body=JSON.stringify(input);
const env={VERCEL_ENV:'production',QV_FINANCE11:'true',TELEGRAM_MANAGER_CHAT_ID:'123',TELEGRAM_WEBHOOK_SECRET:'test',QV_OPENING_DIGEST:createHash('sha256').update(body).digest('hex')};
let state=null;
const db={branches:[{id:'br',name:'Test',active:true}],journal:[],ledger:{sales:[]},revision:1},out=[];
async function rpc(p){
 if(p.op==='f11_read')return db;
 if(p.op==='tg_book_state'){if(p.read)return state;state=p.next;return true}
 assert.equal(p.op,'f11_append');db.journal.push(p.event);return {id:p.event.id};
}
async function send(method,p){if(method==='sendMessage')out.push(p);return {message_id:1,chat:{id:123}}}
async function run(raw=body){
 const r=await draft(new Request('https://example.org',{method:'POST',headers:{'content-length':String(Buffer.byteLength(raw))},body:raw}),{env,rpc,send});
 return (await r.json()).status;
}
assert.equal(await run(body+' '),'denied');
db.journal.push({type:'fund',kind:'bank'});
assert.equal(await run(),'bank_requires_reconciliation');db.journal.pop();
db.branches.push({...db.branches[0]});assert.equal(await run(),'branch_unresolved');db.branches.pop();
assert.equal(await run(),'private_draft_sent');assert.equal(await run(),'already_requested');
assert.equal(out.length,1);assert.equal(out[0].chat_id,'123');assert.equal(db.journal.length,0);
const callback={data:out[0].reply_markup.inline_keyboard[0][0].callback_data,message:{message_id:1}};
const click=()=>groupBooks({callback,env,chatId:'123',rpc,send});
db.journal.push({type:'fund',kind:'bank',name:'Existing'});await click();assert.equal(db.journal.length,1);db.journal.pop();
await click();await click();
assert.equal(db.journal.length,1);assert.equal(db.journal[0].observedAt,input.observedAt);assert.ok(db.journal[0].at>=now);
console.log('PASS private opening, pinned body, existing bank, ambiguous branch, owner confirmation, timestamps and replay');
