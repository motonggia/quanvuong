import assert from 'node:assert/strict';
import vm from 'node:vm';import fs from 'node:fs';import {createHash,createHmac,randomUUID} from 'node:crypto';
const code=fs.readFileSync(new URL('../backend-reference/apps-script/Code.gs',import.meta.url),'utf8');
const values=[[],[],[],[],[],[],[]],marks=new Set();let writes=0,locked=false;
const secret='test-only';
const properties=new Map([['QV_BRIDGE_SECRET',secret],['QV_SHEETS_ID','test-sheet']]);
const c=vm.createContext({console,Utilities:{DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(_,s)=>Array.from(createHash('sha256').update(s).digest()),computeHmacSha256Signature:(s,k)=>Array.from(createHmac('sha256',k).update(s).digest()),getUuid:()=>randomUUID(),formatDate:()=> '2026-12-28T10:00:00+07:00'},PropertiesService:{getScriptProperties:()=>({getProperty:k=>properties.get(k)||null,getProperties:()=>Object.fromEntries(properties),setProperty:(k,v)=>properties.set(k,v),deleteProperty:k=>properties.delete(k)})},ContentService:{MimeType:{JSON:1},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},LockService:{getScriptLock:()=>({tryLock:()=>{if(locked)return false;locked=true;return true},hasLock:()=>locked,releaseLock:()=>{locked=false}})},SpreadsheetApp:{flush:()=>{},openById:()=>({getSheetByName:n=>{const i=['DON_HANG','CHI_TIET_DON_HANG','NHAT_KY_KHO','KHO_THANH_PHAM','KHO_NGUYEN_LIEU','NHAP_KHO','HOA_DON'].indexOf(n);return{getSheetId:()=>i,getLastRow:()=>values[i].length,getRange:(row,col,nr,nc)=>({getValues:()=>structuredClone(values[i].slice(row-1,row-1+nr).map(r=>r.slice(col-1,col-1+nc))),setValues:(data)=>{data.forEach((r,j)=>{values[i][row-1+j]??=[];r.forEach((v,k)=>values[i][row-1+j][col-1+k]=v)})}})}}})},Sheets:{Spreadsheets:{batchUpdate:(req,id)=>{
 assert.equal(id,'test-sheet');const decode=r=>r.values.map(v=>v.userEnteredValue.numberValue??v.userEnteredValue.stringValue);const a=req.requests;
 const marker=a.find(x=>x.addNamedRange).addNamedRange.namedRange.name;assert(!marks.has(marker));marks.add(marker);writes++;
 for(const q of a){if(q.appendCells){const v=q.appendCells;values[v.sheetId].push(...v.rows.map(decode))}else if(q.updateCells){const v=q.updateCells;values[v.start.sheetId][v.start.rowIndex].splice(v.start.columnIndex,2,...decode(v.rows[0]))}}
}}}});
vm.runInContext(code,c);const headers=vm.runInContext('HEAD',c);headers.forEach((h,i)=>values[i].push(Array.from(h)));
values[3].push(['QV01','Xôi chín (gạo nếp cái)','kg',0,0,''],['QV08','Hành phi','kg','','','']);values[4].push(['QV07','Ruốc','kg',3,3,''],['NL02','Hành khô','kg',8,8,'']);values[5].push(Array.from(vm.runInContext('IN_HEAD',c)));values[6].push(Array.from(vm.runInContext('INVOICE_HEAD',c)));
const body={op:'place',customer:'test-a',requestId:'22222222-2222-4222-8222-222222222222',receiving:'Tại cửa hàng',lines:[{sku:'QV01',name:'Xôi chín (gạo nếp cái)',unit:'kg',price:26000,quantity:2},{sku:'QV08',name:'Hành phi',unit:'kg',price:135000,quantity:1},{sku:'QV07',name:'Ruốc',unit:'kg',price:250000,quantity:1}]};
function invoke(payload,k=secret,ts=Date.now()){const s=JSON.stringify(payload);return c.doPost({postData:{contents:JSON.stringify({ts,body:s,sig:createHmac('sha256',k).update(ts+'.'+s).digest('hex')})}})}
assert.equal(invoke(body,'wrong').error,'UNAUTHORIZED');assert.equal(invoke(body,secret,Date.now()-600000).error,'UNAUTHORIZED');assert.equal(writes,0);
const r=invoke(body);assert.equal(r.ok,true);assert.equal(r.result.total,437000);assert.equal(values[3][1][4],-2);assert.equal(values[3][2][4],'');assert.equal(values[4][1][4],2);assert.equal(values[0].length,2);assert.equal(values[1].length,4);assert.equal(values[2].length,4);
assert.equal(invoke(body).result.duplicate,true);assert.equal(writes,1);assert.equal(invoke({...body,lines:[{...body.lines[0],quantity:3}]}).error,'REQUEST_CONFLICT');assert.equal(writes,1);assert.equal(locked,false);
assert.equal(c.expires('2026-12'),Date.parse('2027-01-07T17:00:00Z'));console.log('PASS Apps Script bridge: HMAC, stale request rejection, atomic order/ledger/stock batch, duplicate prevention, unknown and negative stock, expiry');

// Test approved merge and stock imports against a mocked atomic Sheets batch.
assert.equal(invoke({op:'merge_onion',actual:7}).error,'MERGE_CONFIRMATION_REQUIRED');
assert.equal(invoke({op:'merge_onion',actual:8}).result.current,8);
assert.equal(values[3][2][4],8);assert.equal(values[4][2][0],'');assert.equal(invoke({op:'merge_onion',actual:8}).result.duplicate,true);
assert.equal(writes,2);
values[3].push(['QV09','Xúc xích','kg','','','']);
const base={actor:'123',chat:'123',id:'a'.repeat(32)};
assert.equal(invoke({op:'inbound_capabilities'}).result.version,1);
assert.equal(invoke({op:'inbound_prepare',...base,lines:[{sku:'QV09',quantity:2,counted:null}]}).error,'COUNT_REQUIRED');
const draft=invoke({op:'inbound_prepare',...base,lines:[{sku:'QV08',quantity:2,counted:null},{sku:'QV09',quantity:1.5,counted:5}]});
assert.equal(draft.ok,true);assert.equal(draft.result.lines[0].before,8);assert.equal(draft.result.lines[1].after,6.5);assert.equal(writes,2);
assert.equal(invoke({op:'inbound_commit',...base,chat:'-1000'}).error,'REQUEST_CONFLICT');
const done=invoke({op:'inbound_commit',...base});assert.equal(done.ok,true);assert.equal(done.result.id,'NK-20261228-001');assert.equal(values[3][2][4],10);assert.equal(values[3][3][4],6.5);assert.equal(values[5].length,3);assert.equal(writes,3);
assert.equal(invoke({op:'inbound_commit',...base}).result.duplicate,true);assert.equal(invoke({op:'inbound_commit',...base}).result.id,'NK-20261228-001');assert.equal(invoke({op:'inbound_cancel',...base}).result.committed,true);assert.equal(values[5][1][0],'NK-20261228-001');assert.equal(values[5][2][0],'NK-20261228-001');assert.equal(writes,3);
const stale={...base,id:'b'.repeat(32)};
assert.equal(invoke({op:'inbound_prepare',...stale,lines:[{sku:'QV08',quantity:2,counted:null}]}).ok,true);
values[3][2][4]=9;assert.equal(invoke({op:'inbound_commit',...stale}).error,'STOCK_CHANGED');assert.equal(writes,3);
assert.equal(invoke({op:'inbound_cancel',...stale}).ok,true);assert.equal(invoke({op:'inbound_commit',...stale}).error,'DRAFT_NOT_FOUND');
console.log('PASS Apps Script stock: merge with approved count, preserved ledger, draft no write, count required, confirmation, atomic receipt, duplicate/stale/cancel guards.');

const next={...base,id:'c'.repeat(32)};
assert.equal(invoke({op:'inbound_prepare',...next,lines:[{sku:'QV08',quantity:1,counted:null}]}).ok,true);
assert.equal(invoke({op:'inbound_commit',...next}).result.id,'NK-20261228-002');
assert.equal(invoke({op:'inbound_commit',...next}).result.id,'NK-20261228-002');
assert.equal(writes,4);
const oldId='d'.repeat(32),oldReceipt='NK-'+oldId;
values[2].push([oldReceipt+':QV08','2026-12-28T09:00:00+07:00',oldReceipt,'QV08','NHẬP KHO',1,8,'Telegram quản lý']);
assert.equal(invoke({op:'inbound_commit',...base,id:oldId}).result.id,oldReceipt);
assert.equal(invoke({op:'inbound_cancel',...base,id:oldId}).result.committed,true);
assert.equal(c.nextInboundReceipt({rows:values},'2026-12-29T00:00:00+07:00'),'NK-20261229-001');
assert.equal(writes,4);
console.log('PASS Daily sequential receipt codes: one code per multi-line receipt, reset at Vietnam day boundary, legacy retry, duplicate prevention, no change on cancellation.');

const reportSlot='20261228-06';
assert.equal(invoke({op:'stock_report_capabilities'}).result.version,1);
assert.equal(invoke({op:'stock_report_claim',slot:'bad'}).error,'INVALID_REPORT_SLOT');
assert.equal(invoke({op:'stock_report_claim',slot:reportSlot},'wrong').error,'UNAUTHORIZED');
assert.deepEqual(Array.from(invoke({op:'stock_report_claim',slot:reportSlot}).result.targets),['manager','group']);
assert.equal(invoke({op:'stock_report_claim',slot:reportSlot}).result.targets.length,0);
assert.equal(invoke({op:'stock_report_finish',slot:reportSlot,states:{manager:'sent',group:'retry'}}).result.recorded,true);
assert.deepEqual(Array.from(invoke({op:'stock_report_claim',slot:reportSlot}).result.targets),['group']);
assert.equal(invoke({op:'stock_report_finish',slot:reportSlot,states:{group:'unknown'}}).result.recorded,true);
assert.equal(invoke({op:'stock_report_claim',slot:reportSlot}).result.targets.length,0);
assert.deepEqual(Array.from(invoke({op:'stock_report_claim',slot:'20261228-14'}).result.targets),['manager','group']);
assert.equal(writes,4); // No changes to stock, receipts or inventory ledger.
assert.equal(invoke({op:'zalo_capabilities'}).result.version,1);
const zaloSlot='20261228-22',zaloTargets=['manager','group','zalo'];
assert.equal(invoke({op:'stock_report_claim',slot:zaloSlot,targets:['bad']}).error,'INVALID_REPORT_TARGETS');
assert.deepEqual(Array.from(invoke({op:'stock_report_claim',slot:zaloSlot,targets:zaloTargets}).result.targets),zaloTargets);
assert.equal(invoke({op:'stock_report_finish',slot:zaloSlot,states:{manager:'sent',group:'sent',zalo:'retry'}}).result.recorded,true);
assert.deepEqual(Array.from(invoke({op:'stock_report_claim',slot:zaloSlot,targets:zaloTargets}).result.targets),['zalo']);
assert.equal(invoke({op:'stock_report_finish',slot:zaloSlot,states:{zalo:'unknown'}}).ok,true);
assert.equal(invoke({op:'stock_report_claim',slot:zaloSlot,targets:zaloTargets}).result.targets.length,0);
assert.equal(invoke({op:'zalo_inbound_claim',id:'b'.repeat(32)}).error,'DRAFT_NOT_FOUND');
assert.equal(invoke({op:'zalo_inbound_claim',id:base.id},'wrong').error,'UNAUTHORIZED');
for(const r of values[2])if(r[0]?.startsWith('NK-'+base.id+':'))r[1]=new Date().toISOString();
const zClaim=invoke({op:'zalo_inbound_claim',id:base.id}).result;
assert.equal(zClaim.state,'claimed');assert.equal(zClaim.receipt.id,done.result.id);assert.equal(zClaim.receipt.lines[0].name,'Hành phi');
assert.equal(invoke({op:'zalo_inbound_claim',id:base.id}).result.state,'unknown');
assert.equal(invoke({op:'zalo_inbound_finish',id:base.id,state:'retry'}).ok,true);
assert.equal(invoke({op:'zalo_inbound_claim',id:base.id}).result.state,'claimed');
assert.equal(invoke({op:'zalo_inbound_finish',id:base.id,state:'sent'}).ok,true);
assert.equal(invoke({op:'zalo_inbound_claim',id:base.id}).result.state,'sent');
assert.equal(writes,4);
console.log('PASS Zalo receipt and scheduled report claims: real committed ledger only, isolated target, retry and duplicate guards, no stock writes.');
console.log('PASS Scheduled report reservation: per-slot and per-recipient duplicate suppression, retry only unsent recipient, ambiguous result not resent, no stock writes.');

// Invoice creation shares the order atomic batch and the same request-id lock.
assert.equal(invoke({op:'invoice_capabilities'}).result.version,1);
const invoiceInput={...body,requestId:randomUUID(),invoice:{name:'KH KIEM THU',phone:'0900000000',address:'Địa chỉ kiểm thử',time:'08:30'}};
const before=writes;
const a=invoke(invoiceInput);assert.equal(a.ok,true);assert.equal(a.result.invoiceCode,'QV20261228-001');assert.equal(writes,before+1);
const retry=invoke(invoiceInput);assert.equal(retry.result.invoiceCode,a.result.invoiceCode);assert.equal(retry.result.duplicate,true);assert.equal(writes,before+1);
assert.equal(invoke({...invoiceInput,invoice:{...invoiceInput.invoice,time:'09:00'}}).error,'REQUEST_CONFLICT');
assert.equal(invoke({...invoiceInput,requestId:randomUUID(),lookupOnly:true,invoice:undefined}).result.missing,true);
const b=invoke({...invoiceInput,requestId:randomUUID()});assert.equal(b.result.invoiceCode,'QV20261228-002');
assert.equal(c.nextInvoiceCode(values[6],'2026-12-29'),'QV20261229-001');
assert.equal(invoke({op:'invoice_get',id:a.result.id,customer:'different'}).result,null);
const stored=invoke({op:'invoice_get',id:a.result.id,customer:body.customer});assert.equal(stored.result.total,a.result.total);assert.equal(stored.result.delivery.time,'08:30');
assert.equal(invoke({op:'invoice_list',customer:'different'}).result.length,0);
assert.equal(invoke({op:'invoice_list',customer:body.customer}).result.length,2);
assert.deepEqual(Array.from(invoke({op:'invoice_claim',id:a.result.id,targets:['group','manager']}).result.targets),['group','manager']);
assert.equal(invoke({op:'invoice_claim',id:a.result.id,targets:['group','manager']}).result.targets.length,0);
assert.equal(invoke({op:'invoice_finish',id:a.result.id,states:{group:'sent',manager:'retry'}}).ok,true);
assert.deepEqual(Array.from(invoke({op:'invoice_claim',id:a.result.id,targets:['manager','group']}).result.targets),['manager']);
assert.equal(invoke({op:'invoice_finish',id:a.result.id,states:{manager:'unknown'}}).ok,true);
assert.equal(invoke({op:'invoice_claim',id:a.result.id,targets:['manager']}).result.targets.length,0);
assert.equal(writes,before+2);
console.log('PASS invoice: atomic order+invoice ledger, local date sequence, immutable delivery snapshot, duplicate guard, customer scope, notification claims');
