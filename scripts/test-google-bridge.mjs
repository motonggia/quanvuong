import assert from 'node:assert/strict';
import vm from 'node:vm';import fs from 'node:fs';import {createHash,createHmac,randomUUID} from 'node:crypto';
const code=fs.readFileSync(new URL('../backend-reference/apps-script/Code.gs',import.meta.url),'utf8');
const values=[[],[],[],[],[]],marks=new Set();let writes=0,locked=false;
const secret='test-only';
const c=vm.createContext({console,Utilities:{DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(_,s)=>Array.from(createHash('sha256').update(s).digest()),computeHmacSha256Signature:(s,k)=>Array.from(createHmac('sha256',k).update(s).digest()),getUuid:()=>randomUUID(),formatDate:()=> '2026-12-28T10:00:00+07:00'},PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='QV_BRIDGE_SECRET'?secret:k==='QV_SHEETS_ID'?'test-sheet':null})},ContentService:{MimeType:{JSON:1},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},LockService:{getScriptLock:()=>({tryLock:()=>{if(locked)return false;locked=true;return true},hasLock:()=>locked,releaseLock:()=>{locked=false}})},SpreadsheetApp:{openById:()=>({getSheetByName:n=>{const i=['DON_HANG','CHI_TIET_DON_HANG','NHAT_KY_KHO','KHO_THANH_PHAM','KHO_NGUYEN_LIEU'].indexOf(n);return{getSheetId:()=>i,getLastRow:()=>values[i].length,getRange:()=>({getValues:()=>structuredClone(values[i])})}}})},Sheets:{Spreadsheets:{batchUpdate:(req,id)=>{
 assert.equal(id,'test-sheet');const decode=r=>r.values.map(v=>v.userEnteredValue.numberValue??v.userEnteredValue.stringValue);const a=req.requests;
 const marker=a.find(x=>x.addNamedRange).addNamedRange.namedRange.name;assert(!marks.has(marker));marks.add(marker);writes++;
 for(const q of a){if(q.appendCells){const v=q.appendCells;values[v.sheetId].push(...v.rows.map(decode))}else if(q.updateCells){const v=q.updateCells;values[v.start.sheetId][v.start.rowIndex].splice(v.start.columnIndex,2,...decode(v.rows[0]))}}
}}}});
vm.runInContext(code,c);const headers=vm.runInContext('HEAD',c);headers.forEach((h,i)=>values[i].push(Array.from(h)));
values[3].push(['QV01','Xôi chín (gạo nếp cái)','kg',0,0,''],['QV08','Hành phi','kg','','','']);values[4].push(['QV07','Ruốc','kg',3,3,'']);
const body={op:'place',customer:'test-a',requestId:'22222222-2222-4222-8222-222222222222',receiving:'Tại cửa hàng',lines:[{sku:'QV01',name:'Xôi chín (gạo nếp cái)',unit:'kg',price:26000,quantity:2},{sku:'QV08',name:'Hành phi',unit:'kg',price:135000,quantity:1},{sku:'QV07',name:'Ruốc',unit:'kg',price:250000,quantity:1}]};
function invoke(payload,k=secret,ts=Date.now()){const s=JSON.stringify(payload);return c.doPost({postData:{contents:JSON.stringify({ts,body:s,sig:createHmac('sha256',k).update(ts+'.'+s).digest('hex')})}})}
assert.equal(invoke(body,'wrong').error,'UNAUTHORIZED');assert.equal(invoke(body,secret,Date.now()-600000).error,'UNAUTHORIZED');assert.equal(writes,0);
const r=invoke(body);assert.equal(r.ok,true);assert.equal(r.result.total,437000);assert.equal(values[3][1][4],-2);assert.equal(values[3][2][4],'');assert.equal(values[4][1][4],2);assert.equal(values[0].length,2);assert.equal(values[1].length,4);assert.equal(values[2].length,4);
assert.equal(invoke(body).result.duplicate,true);assert.equal(writes,1);assert.equal(invoke({...body,lines:[{...body.lines[0],quantity:3}]}).error,'REQUEST_CONFLICT');assert.equal(writes,1);assert.equal(locked,false);
assert.equal(c.expires('2026-12'),Date.parse('2027-01-07T17:00:00Z'));console.log('PASS Apps Script bridge: HMAC, stale request rejection, atomic order/ledger/stock batch, duplicate prevention, unknown and negative stock, expiry');
