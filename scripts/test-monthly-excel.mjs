import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {createMonthlyWorkbook} from '../server/monthly-xlsx.js';
import {availableMonths,monthBounds,downloadMonth,runMonthlyArchive} from '../server/monthly-archive.js';
import {handleExcel} from '../api/monthly-excel.js';
import {validCronAuth,handleArchiveCron} from '../api/monthly-archive.js';
const before=new Date('2027-01-07T16:59:59Z'),after=new Date('2027-01-07T17:00:00Z');
assert.deepEqual(availableMonths(before),['2027-01','2026-12']);
assert.deepEqual(availableMonths(after),['2027-01']);
assert.equal(monthBounds('2026-12').expires.toISOString(),after.toISOString());
const row={customer:'test-a',day:'2026-12-28',sku:'XOI',name:'Xôi chín',unit:'kg',quantity:'2',unit_price:26000,amount:'52000'};
const rows=[row,{...row,day:'2026-12-30',name:'=test',quantity:'3',amount:'78000'}];
const bytes=createMonthlyWorkbook(rows,'KH-test-a');
assert.equal(bytes.subarray(0,2).toString(),'PK');
if(process.env.QV_TEST_XLSX)writeFileSync(process.env.QV_TEST_XLSX,bytes);
let stored=null,inserts=0,seen=[];
const db={withMonthlyExportLock:async fn=>fn(db),prepare(sql){return{bind(...args){seen.push({sql,args});return{first:async()=>stored,run:async()=>{
 if(sql.startsWith('SELECT o.customer'))return{rows:args.length===3&&args[2]!=='test-a'?[]:rows};
 if(sql.startsWith('INSERT')){stored={file_bytes:args[3],source_hash:args[4]};inserts++;return{rowCount:1};}
 if(sql.startsWith('DELETE'))return{rowCount:0};
 throw Error('Unexpected SQL');
}}}}}};
assert.deepEqual(await downloadMonth(db,'test-a','2026-12',new Date('2026-12-31T05:00:00Z')),bytes);
assert.equal(seen[0].args[2],'test-a');
await assert.rejects(downloadMonth(db,'test-b','2026-12',before),/NO_ORDERS/);
assert.deepEqual(await downloadMonth(db,'test-a','2026-12',before),bytes);
assert.equal(inserts,1);
assert.deepEqual(await runMonthlyArchive(db,before),{status:'ok',archived:1,changed:0,purged:0});
assert.equal(inserts,1);
await assert.rejects(downloadMonth(db,'test-a','2026-12',after),/MONTH_EXPIRED/);
assert.equal((await runMonthlyArchive(db,after)).archived,0);
assert.equal((await handleExcel(new Request('https://example.test/api/monthly-excel'))).status,401);
const authReq=new Request('https://example.test/api/monthly-excel?action=months',{headers:{cookie:'qv_session='+ 'a'.repeat(64)}});
const env=role=>async()=>({DB:{prepare(){return{bind(){return{first:async()=>({username:'test-a',role})}}}}}});
assert.equal((await handleExcel(authReq,env('admin'))).status,403);
assert.equal((await handleExcel(authReq,env('customer'))).status,200);
assert.equal(validCronAuth('Bearer abc','abc'),true);
assert.equal(validCronAuth('Bearer abc','abd'),false);
assert.equal((await handleArchiveCron(new Request('https://example.test/api/monthly-archive'),undefined,'abc')).status,401);
console.log('PASS monthly Excel: valid workbook, customer isolation, expiry boundary, archive idempotency, auth and cron');
const backupCalls=[],warnings=[];
const scheduleEnv=()=>({
 telegramEnv:{TELEGRAM_MANAGER_CHAT_ID:'123',TELEGRAM_GROUP_CHAT_ID:'-456'},
 googleRpc:async p=>{backupCalls.push(p.op);throw Error('private-value')},
 send:async(_,p)=>warnings.push(p)
});
const request08=new Request('https://example.test/api/monthly-archive',{headers:{authorization:'Bearer fixture'}});
const denied08=await handleArchiveCron(request08,scheduleEnv,'wrong');
assert.equal(denied08.status,401);
assert.equal(backupCalls.length,0);
const pending08=await handleArchiveCron(request08,scheduleEnv,'fixture');
assert.equal(pending08.status,503);
assert.deepEqual(backupCalls,['backup']);
assert.equal(warnings.length,1);
assert.equal(warnings[0].chat_id,'123');
assert.doesNotMatch(JSON.stringify(warnings)+await pending08.text(),/private-value/);
console.log('PASS private backup warning, cron auth, no purge on unverified backup');
