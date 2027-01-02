// QUAN VUONG: signed private RPC, Google Sheets + Drive. No credentials in source.
const TABS=['DON_HANG','CHI_TIET_DON_HANG','NHAT_KY_KHO','KHO_THANH_PHAM','KHO_NGUYEN_LIEU'];
const WIDTH=[8,7,8,6,6];
const HEAD=[['Mã đơn hàng','Thời gian đặt','Ngày đặt','Mã khách hàng','Tổng tiền (VND)','Trạng thái','Ghi chú','Mã yêu cầu chống trùng'],['Mã đơn hàng','Mã sản phẩm','Tên sản phẩm','Đơn vị','Số lượng','Đơn giá (VND)','Thành tiền (VND)'],['Mã giao dịch','Thời gian','Mã chứng từ','Mã sản phẩm','Loại giao dịch','Số lượng thay đổi','Tồn sau giao dịch','Ghi chú'],['Mã sản phẩm','Tên sản phẩm','Đơn vị','Tồn đầu','Tồn hiện tại','Cập nhật lúc'],['Mã nguyên liệu','Tên nguyên liệu','Đơn vị','Tồn đầu','Tồn hiện tại','Cập nhật lúc']];
function props(){return PropertiesService.getScriptProperties()}
function hex(a){return a.map(x=>('0'+(x&255).toString(16)).slice(-2)).join('')}
function sha(s){return hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8))}
function mac(s,k){return hex(Utilities.computeHmacSha256Signature(s,k,Utilities.Charset.UTF_8))}
function same(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0}
function reply(o){return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON)}
function doGet(){return reply({ok:false,error:'UNAUTHORIZED'})}
function doPost(e){let lock;try{const raw=e.postData.contents;if(raw.length>8000000)return reply({ok:false,error:'TOO_LARGE'});const m=JSON.parse(raw),key=props().getProperty('QV_BRIDGE_SECRET');if(!key||typeof m.body!=='string'||!Number.isSafeInteger(m.ts)||Math.abs(Date.now()-m.ts)>300000||!same(m.sig,mac(m.ts+'.'+m.body,key)))return reply({ok:false,error:'UNAUTHORIZED'});const p=JSON.parse(m.body);lock=LockService.getScriptLock();if(!lock.tryLock(20000))return reply({ok:false,error:'BUSY'});return reply({ok:true,result:operate(p)});}catch(e){const msg=String(e.message||e);return reply({ok:false,error:/^[A-Z_]{3,40}$/.test(msg)?msg:'BRIDGE_ERROR'});}finally{if(lock&&lock.hasLock())lock.releaseLock()}}
function setup(){const p=props();if(!p.getProperty('QV_SHEETS_ID'))p.setProperty('QV_SHEETS_ID',SpreadsheetApp.getActiveSpreadsheet().getId());if(!p.getProperty('QV_ARCHIVE_FOLDER')){const f=DriveApp.createFolder('QUAN_VUONG_HOA_DON');f.setSharing(DriveApp.Access.PRIVATE,DriveApp.Permission.NONE);p.setProperty('QV_ARCHIVE_FOLDER',f.getId());}return 'READY'}
function snapshot(){const id=props().getProperty('QV_SHEETS_ID');if(!id)throw Error('NOT_READY');const book=SpreadsheetApp.openById(id),sheets=TABS.map(n=>book.getSheetByName(n));if(sheets.some(s=>!s))throw Error('MISSING_TAB');const rows=sheets.map((s,i)=>s.getRange(1,1,Math.max(1,s.getLastRow()),WIDTH[i]).getValues().map(r=>r.map(v=>v instanceof Date?v.toISOString():v)));rows.forEach((r,i)=>{if(JSON.stringify(r[0])!==JSON.stringify(HEAD[i]))throw Error('HEADER_CONFLICT')});return {id,ids:sheets.map(s=>s.getSheetId()),rows}}
function val(v){return {userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:String(v)}}}
function row(v){return {values:v.map(val)}}
function localString(d){return Utilities.formatDate(d,'Asia/Ho_Chi_Minh',"yyyy-MM-dd'T'HH:mm:ssXXX")}
function validMonth(m){return typeof m==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(m)}
function expires(m){const a=m.split('-').map(Number);return Date.UTC(a[0],a[1],8)-25200000}
function previous(m){const a=m.split('-').map(Number);return new Date(Date.UTC(a[0],a[1]-2,1)).toISOString().slice(0,7)}
function monthNow(){return Utilities.formatDate(new Date(),'Asia/Ho_Chi_Minh','yyyy-MM')}
function archiveName(p){if(!validMonth(p.month)||typeof p.customer!=='string'||!p.customer||p.customer.length>100)throw Error('INVALID_ARCHIVE');return 'QV_'+p.month+'_'+sha(p.customer)+'.xlsx'}
function archiveFolder(){const id=props().getProperty('QV_ARCHIVE_FOLDER');if(!id)throw Error('NOT_READY');const f=DriveApp.getFolderById(id);if(f.getSharingAccess()!==DriveApp.Access.PRIVATE)throw Error('FOLDER_NOT_PRIVATE');return f}
function removeFile(f){Drive.Files.remove(f.getId())}
function purge(){const folder=archiveFolder(),all=folder.getFiles();let n=0;while(all.hasNext()){const f=all.next(),m=f.getName().match(/^QV_(20\d{2}-(?:0[1-9]|1[0-2]))_[a-f0-9]{64}\.xlsx$/);if(m&&Date.now()>=expires(m[1])){removeFile(f);n++}}return {purged:n}}
function operate(p){if(p.op==='probe'){const s=snapshot();archiveFolder();return {tabs:TABS,counts:s.rows.map(r=>r.slice(1).filter(x=>x[0]!=='').length),driveReady:true}}if(p.op==='snapshot'){return snapshot().rows}
if(p.op==='qr_capability')return {version:1};
if(p.op==='pos_menu'||p.op==='pos_kitchen'){
 const {data,version}=master(),branch=data.branches.find(b=>b.id===p.branch&&b.active);
 if(!branch||data.branch!==p.branch)throw Error('POS_BRANCH');
 if(p.op==='pos_menu')return {version,branch:branch.name,products:catalog(data)};
 if(!/^0[0-9]{9}$/.test(p.phone)||!p.address||!p.actor||!p.service||typeof p.service!=='string'||p.service.length>50)throw Error('POS_INPUT');
 return place({customer:'pos:'+p.branch+':'+p.actor,requestId:p.requestId,lines:p.lines,receiving:'Tại cửa hàng'},p);
}
if(p.op==='place')return place(p);
if(p.op==='invoice_capabilities'){invoiceTab();return {version:1}}
if(p.op==='invoice_setup')return setupInvoiceLedger();
if(p.op==='invoice_list')return invoiceList(p);
if(p.op==='invoice_get')return invoiceGet(p);
if(p.op==='invoice_claim')return invoiceClaim(p);
if(p.op==='invoice_finish')return invoiceFinish(p);
if(['comp_preview','comp_commit'].includes(p.op))return compensation(p);
if(p.op==='stock_count')return stockCount(p);
if(['finance','finance_add','audit_list'].includes(p.op))return businessRecords(p);
if(p.op==='tg_book_version')return 1;
if(p.op==='tg_book_state')return bookState(p);
if(p.op==='tg_book_pair'){
 const v=p.event;
 if(!v||v.type!=='expense'||v.source!=='telegram'||v.id!==p.ref||v.actor!==p.actor||!v.bankRef||!v.document||!v.from||!/^[a-f0-9]{32}$/.test(v.id))throw Error('INVALID_ENTRY');
 return saveExpensePair(p,v);
}
if(p.op==='expense_album')return expenseAlbumState(p);
if(p.op==='voucher_pair')return saveExpensePair(p);
if(['voucher_save','voucher_get','voucher_list'].includes(p.op))return voucherStore(p);
if(p.op==='f11_read'||p.op==='f11_append')return financeJournal(p);
if(p.op==='ops_status')return operationsStatus();
if(p.op==='backup')return verifiedCopy();
if(['batch_preview','batch_commit'].includes(p.op))return productionBatch(p);
if(p.op==='master')return master();
if(p.op==='batch_lots'){
 const {data}=master(),i=data.items.find(v=>v.active&&v.sku===p.sku&&v.lotSource);
 if(!i)throw Error('INVALID_BATCH');
 return productionLots(data.branch,i.lotSource);
}
if(p.op==='save_master')return saveMaster(p);
if(p.op==='catalog')return catalog(master().data);
if(p.op==='stock'){
 const items=activeItems(master().data);
 return {rows:snapshot().rows,items:items.map(({sku,shortName,decimals,aliases})=>({sku,shortName,decimals,aliases}))};
}
if(p.op==='schedule'){const {slots,targets}=master().data;return {slots,targets}}
if(p.op==='inbound_quote')return inboundQuote(p);
if(p.op==='inbound_prepare')return inboundPrepare(p);
if(p.op==='inbound_commit')return inboundCommit(p);
if(p.op==='inbound_cancel')return inboundCancel(p);
if(p.op==='stock_report_capabilities')return {version:1};
if(p.op==='zalo_capabilities')return {version:1};
if(p.op==='zalo_inbound_claim')return claimZaloInbound(p);
if(p.op==='zalo_inbound_finish')return finishZaloInbound(p);
if(p.op==='stock_report_claim')return claimStockReport(p);
if(p.op==='stock_report_finish')return finishStockReport(p);
if(p.op==='inbound_capabilities'){const s=snapshot();importTab(s);return {version:1,features:[47,48,51]}}
if(p.op==='purge')return purge();
if(p.op==='put'||p.op==='get'){const name=archiveName(p),now=Date.now();if(p.month!==previous(monthNow())||now>=expires(p.month))throw Error('MONTH_EXPIRED');const folder=archiveFolder(),iter=folder.getFilesByName(name),files=[];while(iter.hasNext())files.push(iter.next());if(p.op==='get'){const f=files[0];return f?{base64:Utilities.base64Encode(f.getBlob().getBytes()),hash:f.getDescription()}:null}if(!/^[a-f0-9]{64}$/.test(p.hash||'')||typeof p.base64!=='string'||p.base64.length>7000000)throw Error('INVALID_ARCHIVE');if(files.length===1&&files[0].getDescription()===p.hash)return {changed:false};const bytes=Utilities.base64Decode(p.base64);if(bytes[0]!==80||bytes[1]!==75)throw Error('INVALID_ARCHIVE');const f=folder.createFile(Utilities.newBlob(bytes,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',name));f.setDescription(p.hash);files.forEach(removeFile);return {changed:true}}
throw Error('UNKNOWN_OP')}
function place(p,pos){if(typeof p.customer!=='string'||!p.customer||p.customer.length>100||!(/^[a-f0-9-]{36}$/i.test(p.requestId||''))||!['Tại cửa hàng','Giao tận nơi'].includes(p.receiving)||!Array.isArray(p.lines)||p.lines.length<1||p.lines.length>18)throw Error('INVALID_ORDER');const s=snapshot(),r=s.rows,customer='KH-'+p.customer,req=p.requestId.toLowerCase(),delivery=pos?{name:pos.service,phone:pos.phone,address:pos.address,time:''}:p.invoice===undefined?null:invoiceDelivery(p.invoice),inv=delivery?invoiceTab():null;const old=r[0].slice(1).filter(x=>x[3]===customer&&String(x[7]).toLowerCase()===req);const clean=p.lines.slice().sort((a,b)=>a.sku.localeCompare(b.sku));if(old.length>1)throw Error('DUPLICATE_ROW');if(old.length){const o=old[0],lines=r[1].slice(1).filter(x=>x[0]===o[0]).sort((a,b)=>String(a[1]).localeCompare(String(b[1])));if(o[6]!==p.receiving||JSON.stringify(lines.map(x=>[x[1],x[4]]))!==JSON.stringify(clean.map(x=>[x.sku,x.quantity])))throw Error('REQUEST_CONFLICT');const result={id:o[0],total:o[4],date:o[2],duplicate:true};if(delivery){const m=invoiceRow(inv,o[0]);if(!m||pos&&m[4]!==pos.service||!pos&&JSON.stringify(m.slice(4,8))!==JSON.stringify([delivery.name,delivery.phone,delivery.address,delivery.time]))throw Error('REQUEST_CONFLICT');result.invoiceCode=m[1];Object.assign(result,invoiceMeta().get(o[0]))}return result}if(p.lookupOnly===true)return {missing:true};const ids=new Set(),d=new Date(),at=localString(d),day=at.slice(0,10),id=Utilities.getUuid(),details=[],events=[],requests=[];const {version,data}=master(),items=activeItems(data);
if(pos){
 if(data.branch!==pos.branch||version!==pos.version||day!==pos.day)throw Error('POS_STALE');
 delivery.time=at.slice(11,16);
}
let financeDay=day;
if(data.branch){
 const log=dynamicTab('QV_AUDIT');
 const past=log.getRange(1,1,log.getLastRow(),7).getValues().slice(1).filter(x=>x[3]==='finance11'&&x[4]===data.branch).map(x=>JSON.parse(x[6]));
 const policy=past.filter(x=>x.type==='policy'&&x.effective<=day).sort((a,b)=>a.effective.localeCompare(b.effective)).pop();
 if(policy){
  const wall=Utilities.formatDate(d,policy.zone,"yyyy-MM-dd'T'HH:mm");
  const key=wall.slice(11)<policy.cutoff?new Date(Date.parse(wall.slice(0,10))-86400000).toISOString().slice(0,10):wall.slice(0,10);
  if(past.some(x=>x.type==='close'&&x.day===key))throw Error('DAY_CLOSED');
  financeDay=key;
 }
}
let total=0;
for(const l of clean){
 const item=items.find(i=>i.kind==='product'&&i.sku===l.sku);
 if(!item)throw Error('PRODUCT_UNAVAILABLE');
 Object.assign(l,{name:item.name,unit:item.unit,price:item.price});
 if(ids.has(l.sku)||typeof l.quantity!=='number'||!Number.isSafeInteger(l.quantity/(item.step??1))||l.quantity<=0||!Number.isSafeInteger(l.quantity*l.price)||l.quantity>999||!Number.isSafeInteger(l.price)||l.price<1||typeof l.name!=='string'||typeof l.unit!=='string')throw Error('INVALID_ORDER');ids.add(l.sku);const found=[];for(let t=3;t<=4;t++)for(let i=1;i<r[t].length;i++)if(r[t][i][0]===l.sku)found.push({t,i,v:r[t][i]});if(found.length!==1)throw Error('STOCK_UNAVAILABLE');const {t,i,v}=found[0];if(v[1]!==l.name||v[2]!==l.unit)throw Error('STOCK_CONFLICT');if(v[4]!==''&&typeof v[4]!=='number')throw Error('STOCK_CONFLICT');const balance=v[4]===''?'':Math.round((v[4]-l.quantity)*1000)/1000,amount=l.price*l.quantity;total+=amount;details.push([id,l.sku,l.name,l.unit,l.quantity,l.price,amount]);events.push([id+':'+l.sku,at,id,l.sku,'XUẤT ĐƠN',-l.quantity,balance,'']);requests.push({updateCells:{start:{sheetId:s.ids[t],rowIndex:i,columnIndex:4},rows:[row([balance,at])],fields:'userEnteredValue'}})}
if(pos&&total!==pos.total)throw Error("POS_TOTAL");
const waitQR=!!delivery&&(pos||p).waitQR===true;
if(waitQR){events.length=0;requests.length=0}
const costing=[],cost=waitQR?null:consumeMaterials(s,items,details,events,requests,id,at,costing);
const append=(t,rows)=>({appendCells:{sheetId:s.ids[t],rows:rows.map(row),fields:'userEnteredValue'}});requests.push(append(0,[[id,at,day,customer,total,'Đã xác nhận',p.receiving,req]]),append(1,details),...(events.length?[append(2,events)]:[]));let invoiceCode=null;if(delivery){invoiceCode=nextInvoiceCode(inv.rows,day);requests.push(appendTo(inv.id,[[id,invoiceCode,day,customer,delivery.name,delivery.phone,delivery.address,delivery.time,total,'pending','pending','pending']]))}if(!Number.isSafeInteger(total))throw Error('INVALID_ORDER');
const invoiceDisplay=delivery?{...(waitQR?{waitQR:true}:{}),issuedAt:at,invoicePrefix:data.branches.find(b=>b.id===data.branch)?.invoicePrefix||'QV'}:null;
requests.push(audit(pos?pos.actor:p.customer,pos?'pos':'website','place',id,null,{...(pos?{posFund:pos.fundId,posService:pos.service}:{}),version,branch:data.branch,invoiceDisplay,financeDay,details,total,cost,costing},'order',req));
const marker='QV_REQ_'+sha(p.customer+':'+req);requests.push({addNamedRange:{namedRange:{name:marker,range:{sheetId:s.ids[0],startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}}}});Sheets.Spreadsheets.batchUpdate({requests},s.id);return {id,total,date:day,duplicate:false,...(invoiceCode?{invoiceCode,...invoiceDisplay}:{})}}

function selfTest(){setup();const s=snapshot();const check=Sheets.Spreadsheets.get(s.id,{fields:"spreadsheetId"});if(check.spreadsheetId!==s.id)throw Error("SHEETS_API_FAILED");const f=archiveFolder().createFile("QV_BRIDGE_TEST_"+Utilities.getUuid(),"test",MimeType.PLAIN_TEXT);try{if(f.getBlob().getDataAsString()!=="test")throw Error("DRIVE_READ_FAILED")}finally{removeFile(f)}console.log("PASS Sheets and Drive create/read/delete; tab counts: "+JSON.stringify(s.rows.map(r=>r.slice(1).filter(x=>x[0]!=="").length)));}

// Stock imports: use the same signed RPC, lock and atomic Sheets batch as order deductions.
const IN_HEAD=['Mã phiếu nhập','Thời gian','Mã sản phẩm','Số lượng','Đơn vị','Người nhập','Ghi chú'];
function importTab(s){
 const t=SpreadsheetApp.openById(s.id).getSheetByName('NHAP_KHO');
 if(!t)throw Error('MISSING_TAB');
 const h=t.getRange(1,1,1,7).getValues()[0];
 if(JSON.stringify(h)!==JSON.stringify(IN_HEAD))throw Error('HEADER_CONFLICT');
 return t.getSheetId();
}
function findStock(s,sku){
 const found=[];
 for(let t=3;t<=4;t++)for(let i=1;i<s.rows[t].length;i++)if(s.rows[t][i][0]===sku)found.push({t,i,v:s.rows[t][i]});
 if(found.length!==1)throw Error('STOCK_UNAVAILABLE');
 const a=found[0];
 if(!a.v[2]||!(a.v[4]===''||typeof a.v[4]==='number'&&Number.isFinite(a.v[4])))throw Error('STOCK_CONFLICT');
 return a;
}
function updateBalance(s,a,balance,at){return {updateCells:{start:{sheetId:s.ids[a.t],rowIndex:a.i,columnIndex:4},rows:[row([balance,at])],fields:'userEnteredValue'}}}
function appendTo(id,rows){return {appendCells:{sheetId:id,rows:rows.map(row),fields:'userEnteredValue'}}}
function requestMarker(s,name){return {addNamedRange:{namedRange:{name,range:{sheetId:s.ids[2],startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}}}}}
function roundStock(n){return Math.round(n*1000)/1000}
function balanceOK(v,unit){return typeof v==='number'&&quantityOK(Math.abs(v),unit,true)}
function quantityOK(v,unit,zero){return typeof v==='number'&&Number.isFinite(v)&&v>=(zero?0:0.001)&&v<=1000000&&roundStock(v)===v&&(Number(v.toFixed(unit))===v)}
function draftKey(p){
 if(!/^[a-f0-9]{32}$/.test(p.id||'')||!/^\d+$/.test(p.actor||'')||!(/^-?\d+$/.test(p.chat||'')))throw Error('INVALID_INBOUND');
 return 'QV_IN_'+p.id;
}
function pruneDrafts(){
 const ps=props(),all=ps.getProperties(),now=Date.now();
 let count=0;
 for(const k of Object.keys(all))if(k.startsWith('QV_IN_')){
  let d;try{d=JSON.parse(all[k])}catch{}
  if(!d||d.expires<now)ps.deleteProperty(k);else count++;
 }
 if(count>=50)throw Error('TOO_MANY_DRAFTS');
}
function inboundPrepare(p){
 const key=draftKey(p);
 if(!Array.isArray(p.lines)||!p.lines.length||p.lines.length>100)throw Error('INVALID_INBOUND');
 const s=snapshot(),{version,data}=master(),items=activeItems(data);importTab(s);
 const clean=p.lines.slice().sort((a,b)=>String(a.sku).localeCompare(String(b.sku))),seen=new Set(),lines=[];
 for(const l of clean){
  const item=items.find(i=>i.sku===l?.sku);
  if(!item||seen.has(l.sku))throw Error('INVALID_INBOUND');
  seen.add(l.sku);
  const a=findStock(s,l.sku),v=a.v,known=v[4]!=='';
  if(!quantityOK(l.quantity,item.decimals,false))throw Error('INVALID_INBOUND');
  const provided=l.counted!==undefined&&l.counted!==null;
  if(!known&&!provided)throw Error('COUNT_REQUIRED');
  if(known&&provided)throw Error('COUNT_NOT_ALLOWED');
  if(!known&&!quantityOK(l.counted,item.decimals,true))throw Error('INVALID_COUNT');
  const before=known?v[4]:l.counted,after=roundStock(before+l.quantity);
  lines.push({sku:l.sku,name:v[1],unit:v[2],quantity:l.quantity,counted:known?null:l.counted,before,after,expected:v[4],updated:String(v[5])});
 }
 const signature=sha(JSON.stringify({actor:p.actor,chat:p.chat,lines:clean}));
 const prior=props().getProperty(key);
 if(prior){const d=JSON.parse(prior);if(d.signature!==signature||d.actor!==p.actor||d.chat!==p.chat)throw Error('REQUEST_CONFLICT');if(d.expires<Date.now())throw Error('DRAFT_EXPIRED');return inboundResult(p,d,data);}
 pruneDrafts();
 const d={priced:p.priced===true,actor:p.actor,chat:p.chat,signature,lines,version,expires:Date.now()+data.minutes*60000};props().setProperty(key,JSON.stringify(d));
 return inboundResult(p,d,data);
}
// The opaque request ID stays in ledger event IDs and the atomic named-range marker.
 // Only the human-readable receipt number changes, preserving retries of legacy receipts.
function committedInbound(s,id){
 const request='NK-'+id;
 const old=s.rows[2].slice(1).filter(r=>r[4]==='NHẬP KHO'&&r[0]===request+':'+r[3]);
 if(old.some(r=>r[2]!==old[0][2]))throw Error('REQUEST_CONFLICT');
 return old;
}
function nextInboundReceipt(s,at){
 const prefix='NK-'+at.slice(0,10).replace(/-/g,'')+'-';
 if(!/^NK-\d{8}-$/.test(prefix))throw Error('INVALID_DATE');
 let max=0;
 for(const r of s.rows[2].slice(1)){
  const id=String(r[2]);
  if(r[4]!=='NHẬP KHO'||!id.startsWith(prefix))continue;
  const suffix=id.slice(prefix.length);
  if(!/^\d{3,}$/.test(suffix)||!Number.isSafeInteger(Number(suffix)))throw Error('REQUEST_CONFLICT');
  max=Math.max(max,Number(suffix));
 }
 if(!Number.isSafeInteger(max+1))throw Error('REQUEST_CONFLICT');
 return prefix+String(max+1).padStart(3,'0');
}
function inboundCancel(p){
 const key=draftKey(p),raw=props().getProperty(key);
 const s=snapshot();if(committedInbound(s,p.id).length)return {cancelled:false,committed:true};
 if(raw){const d=JSON.parse(raw);if(d.actor!==p.actor||d.chat!==p.chat)throw Error('REQUEST_CONFLICT');props().deleteProperty(key);}
 return {cancelled:true};
}
function inboundResult(p,d,data){
 const result={id:p.id,lines:d.lines,expires:d.expires};
 if(!d.priced)return result;
 const parties=data.suppliers.filter(x=>x.active).map(x=>x.name);
 for(const r of financeJournal({op:'f11_read'}).inbound)
  if(r.branch===data.branch&&r.purchase)parties.push(r.purchase.party);
 return {...result,parties:[...new Set(parties)]};
}
function inboundQuote(p){
 const key=draftKey(p),d=JSON.parse(props().getProperty(key)||'null');
 if(!d?.priced||d.actor!==p.actor||d.chat!==p.chat||d.expires<Date.now())throw Error('DRAFT_EXPIRED');
 const {data,version}=master(),branch=data.branch;
 if(version!==d.version||!data.branches.some(b=>b.active&&b.id===branch))throw Error('STOCK_CHANGED');
 if(!p.input)return {...inboundResult(p,d,data),purchase:d.purchase,token:d.token};
 const db=financeJournal({op:'f11_read'}),{party,prices,mode,paid,total}=p.input;
 if(typeof party!=='string'||!party.trim()||party.length>80||/[\r\n|]/.test(party)||!['debt','none'].includes(mode)||!Number.isSafeInteger(paid)||paid<0||mode==='none'&&paid)throw Error('INVALID_PRICE');
 const norm=x=>x.trim().replace(/\s+/g,' ').normalize('NFC').toLowerCase();
 const matches=data.suppliers.filter(x=>norm(x.name)===norm(party));
 if(matches.length>1||matches[0]?.active===false)throw Error('INVALID_PRICE');
 const partyId=matches[0]?.id||'s'+sha(norm(party)).slice(0,24);
 if(total!=null?(d.lines.length!==1||!Number.isSafeInteger(total)||total<=0):(!Array.isArray(prices)||prices.length!==d.lines.length))throw Error('INVALID_PRICE');
 let amount=0;
 const lines=d.lines.map((l,i)=>{
  const price=total!=null?total/l.quantity:prices[i],subtotal=total??Math.round(price*l.quantity);
  if(!(price>0)||total==null&&(!Number.isSafeInteger(price)||Math.abs(subtotal-price*l.quantity)>1e-6)||!Number.isSafeInteger(subtotal)||subtotal<=0)throw Error('INVALID_PRICE');
  amount+=subtotal;return {...l,price,subtotal};
 });
 if(!Number.isSafeInteger(amount)||paid>amount)throw Error('INVALID_PRICE');
 const rows=db.journal.filter(e=>e.branch===branch);
 const old=rows.filter(e=>e.type==='bill'&&(e.partyId===partyId||!matches.length&&e.party&&norm(e.party)===norm(party))).reduce((s,b)=>s+Math.max(0,b.amount-(b.paid||0)-rows.filter(e=>e.type==='payment'&&e.ref===b.id).reduce((t,e)=>t+e.amount,0)),0);
 const purchase={party:matches[0]?.name||party.trim(),partyId,amount,mode,paid,old,branch,revision:db.revision,billId:sha('bill:'+p.id).slice(0,32)};
 const token=sha(JSON.stringify([purchase,lines])).slice(0,16);
 if(p.verify&&p.verify!==token)throw Error('STOCK_CHANGED');
 props().setProperty(key,JSON.stringify({...d,lines,purchase,token}));
 return {purchase,token,lines};
}
function inboundFinance(p,d,receipt,at,s,requests){
 const q=d.purchase;
 if(!q||p.token!==d.token||dynamicTab('QV_AUDIT').getLastRow()!==q.revision)throw Error('STOCK_CHANGED');
 if(q.mode==='none')return;
 const bill={type:'bill',id:q.billId,branch:q.branch,source:'telegram',actor:'tg:'+p.actor,day:at.slice(0,10),at:Date.now(),amount:q.amount,partyId:q.partyId,party:q.party,document:receipt,inbound:receipt,note:q.party+' · '+receipt};
 const events=[bill];
 if(q.paid){
  const w=p.wire;
  if(w?.type!=='wireRequest'||w.branch!==q.branch||w.actor!==bill.actor||w.plan?.type!=='payment'||w.plan.ref!==bill.id||w.plan.amount!==q.paid||w.input?.revision!==q.revision||w.kind!=='PC')throw Error('INVALID_ENTRY');
  events.push(w);
 }
 for(const v of events)requests.push(audit(v.actor,v.source,'finance11',v.branch,null,v,v.type,v.id),requestMarker(s,'QV_F11_'+sha(v.id)));
}
function inboundCommit(p){
 const key=draftKey(p),s=snapshot(),tab=importTab(s);
 const request='NK-'+p.id,raw=props().getProperty(key);
 const old=committedInbound(s,p.id);
 if(old.length){return {id:old[0][2],duplicate:true,lines:old.map(r=>({sku:r[3],quantity:r[5],after:r[6]}))};}
 if(!raw)throw Error('DRAFT_NOT_FOUND');
 const d=JSON.parse(raw);
 if(d.actor!==p.actor||d.chat!==p.chat)throw Error('REQUEST_CONFLICT');
 if(d.expires<Date.now())throw Error('DRAFT_EXPIRED');
 const {version,data}=master();
 if(version!==d.version)throw Error('STOCK_CHANGED');
 const at=localString(new Date()),receipt=nextInboundReceipt(s,at),requests=[],events=[],receipts=[];
 for(const l of d.lines){
  const a=findStock(s,l.sku),v=a.v;
  if(v[1]!==l.name||v[2]!==l.unit||v[4]!==l.expected||String(v[5])!==l.updated)throw Error('STOCK_CHANGED');
  if(l.counted!==null)events.push([request+':'+l.sku+':COUNT',at,receipt,l.sku,'KIỂM KÊ',0,l.counted,'Quản lý xác nhận tồn thực tế trước khi nhập; tồn trước chưa xác định']);
  events.push([request+':'+l.sku,at,receipt,l.sku,'NHẬP KHO',l.quantity,l.after,'Telegram quản lý']);
  receipts.push([receipt,at,l.sku,l.quantity,l.unit,'Quản lý Telegram',l.counted===null?'':'Kiểm kê trước nhập: '+l.counted+' '+l.unit]);
  requests.push(updateBalance(s,a,l.after,at));
 }
 if(d.priced)inboundFinance(p,d,receipt,at,s,requests);
 requests.push(audit(p.actor,"telegram","inbound",receipt,null,{version,branch:data.branch,lines:d.lines,purchase:d.purchase},"confirm",request),appendTo(tab,receipts),appendTo(s.ids[2],events),requestMarker(s,'QV_IN_'+p.id));
 Sheets.Spreadsheets.batchUpdate({requests},s.id);
 props().deleteProperty(key);
 return {id:receipt,duplicate:false,lines:d.lines.map(l=>({sku:l.sku,name:l.name,unit:l.unit,quantity:l.quantity,before:l.before,after:l.after}))};
}

// Scheduled stock report delivery ledger: one reservation per day/slot/recipient.
// These metadata-only writes use the signed RPC's existing script lock, not inventory rows.
const REPORT_TARGETS=['manager','group','zalo'];
function reportKey(p){
 if(!/^20\d{6}-([01]\d|2[0-3])([03]0)?$/.test(p.slot||''))throw Error('INVALID_REPORT_SLOT');
 return 'QV_REPORT_'+p.slot;
}
function claimStockReport(p){
 const key=reportKey(p),ps=props(),now=Date.now(),all=ps.getProperties();
 for(const k of Object.keys(all))if(k.startsWith('QV_REPORT_')&&k!==key){
  let old;try{old=JSON.parse(all[k])}catch{}
  if(old&&typeof old.at==='number'&&now-old.at>7*86400000)ps.deleteProperty(k);
 }
 const old=ps.getProperty(key),d=old?JSON.parse(old):{at:now,states:{}};
 const requested=p.targets===undefined?['manager','group']:p.targets;
 if(!Array.isArray(requested)||!requested.length||new Set(requested).size!==requested.length||requested.some(t=>!REPORT_TARGETS.includes(t)))throw Error('INVALID_REPORT_TARGETS');
 const targets=requested.filter(t=>!d.states[t]||d.states[t]==='retry');
 for(const t of targets)d.states[t]='claimed';
 if(targets.length)ps.setProperty(key,JSON.stringify(d));
 return {targets};
}
function finishStockReport(p){
 const key=reportKey(p),ps=props(),raw=ps.getProperty(key);
 if(!raw||!p.states||typeof p.states!=='object'||Array.isArray(p.states))throw Error('INVALID_REPORT_RESULT');
 const d=JSON.parse(raw),entries=Object.entries(p.states);
 if(!entries.length||entries.some(([t,v])=>!REPORT_TARGETS.includes(t)||!['sent','retry','unknown','failed'].includes(v)||d.states[t]!=='claimed'))throw Error('INVALID_REPORT_RESULT');
 for(const [t,v] of entries)d.states[t]=v;
 ps.setProperty(key,JSON.stringify(d));
 return {recorded:true};
}


// Zalo receipt delivery claim uses the committed stock ledger as proof.
// Never retry ambiguous deliveries; explicit rate limits alone may retry.
function zaloInboundKey(p){
 if(!/^[a-f0-9]{32}$/.test(p.id||''))throw Error('INVALID_INBOUND');
 return 'QV_ZALO_NK_'+p.id;
}
function claimZaloInbound(p){
 const key=zaloInboundKey(p),ps=props(),s=snapshot(),events=committedInbound(s,p.id);
 if(!events.length)throw Error('DRAFT_NOT_FOUND');
 const now=Date.now(),at=Date.parse(events[0][1]);
 if(!Number.isFinite(at)||at>now+300000||now-at>7*86400000)return {state:'expired'};
 const all=ps.getProperties();
 for(const k of Object.keys(all))if(k.startsWith('QV_ZALO_NK_')&&k!==key){
  let old;try{old=JSON.parse(all[k])}catch{}
  if(old&&typeof old.at==='number'&&now-old.at>7*86400000)ps.deleteProperty(k);
 }
 const raw=ps.getProperty(key),previous=raw?JSON.parse(raw):null;
 if(previous&&previous.state!=='retry')return {state:previous.state==='claimed'?'unknown':previous.state};
 const receipt={id:events[0][2],lines:events.map(e=>{
  const item=findStock(s,e[3]).v;
  return {name:item[1],unit:item[2],quantity:e[5],after:e[6]}
 })};
 ps.setProperty(key,JSON.stringify({state:'claimed',at}));return {state:'claimed',receipt};
}
function finishZaloInbound(p){
 const key=zaloInboundKey(p),ps=props();
 const raw=ps.getProperty(key),d=raw?JSON.parse(raw):null;
 if(!d||d.state!=='claimed'||!['sent','retry','unknown','failed'].includes(p.state))throw Error('INVALID_REPORT_RESULT');
 ps.setProperty(key,JSON.stringify({...d,state:p.state}));return {recorded:true};
}

// Invoice ledger. Each newly issued number and customer snapshot are committed in
// the same Sheets batch as the order and stock movements, under the existing script lock.
const INVOICE_HEAD=['Mã đơn hàng','Mã hóa đơn','Ngày','Mã khách hàng','Tên khách hàng','Điện thoại','Địa chỉ nhận','Giờ nhận','Tổng tiền','Telegram quản lý','Telegram nhóm','Zalo nhóm'];
const INVOICE_TARGETS={manager:9,group:10,zalo:11};
function setupInvoiceLedger(){
 const book=SpreadsheetApp.openById(props().getProperty('QV_SHEETS_ID'));
 let sheet=book.getSheetByName('HOA_DON');
 if(!sheet){sheet=book.insertSheet('HOA_DON');sheet.getRange(1,1,1,INVOICE_HEAD.length).setValues([INVOICE_HEAD]);sheet.setFrozenRows(1);SpreadsheetApp.flush()}
 invoiceTab();return {version:1,ready:true};
}
function invoiceTab(){
 const book=SpreadsheetApp.openById(props().getProperty('QV_SHEETS_ID')),sheet=book.getSheetByName('HOA_DON');
 if(!sheet)throw Error('INVOICE_NOT_READY');
 const rows=sheet.getRange(1,1,Math.max(1,sheet.getLastRow()),INVOICE_HEAD.length).getValues().map(r=>r.map(v=>v instanceof Date?Utilities.formatDate(v,'Asia/Ho_Chi_Minh','yyyy-MM-dd'):v));
 if(JSON.stringify(rows[0])!==JSON.stringify(INVOICE_HEAD))throw Error('HEADER_CONFLICT');
 return {id:sheet.getSheetId(),sheet,rows};
}
function invoiceDelivery(p){
 if(!p||typeof p!=='object')throw Error('INVALID_INVOICE');
 const names=['name','phone','address','time'],limits=[56,16,104,5],d={};
 for(let i=0;i<names.length;i++){const k=names[i],v=p[k];if(typeof v!=='string'||!v.trim()||v.trim().length>limits[i]||/[\x00-\x1f\x7f]/.test(v))throw Error('INVALID_INVOICE');d[k]=v.trim().replace(/\s+/g,' ')}
 if(!/^0\d{9}$/.test(d.phone)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time))throw Error('INVALID_INVOICE');
 return d;
}
function nextInvoiceCode(rows,day){
 const prefix='QV'+day.replace(/-/g,'')+'-';
 if(!/^QV20\d{6}-$/.test(prefix))throw Error('INVALID_DATE');
 let max=0;const seen=new Set();
 for(const row of rows.slice(1)){const id=String(row[1]);if(!id.startsWith(prefix))continue;const n=id.slice(prefix.length);
 if(!/^\d{3,}$/.test(n)||!Number.isSafeInteger(Number(n))||seen.has(id))throw Error('INVOICE_CONFLICT');seen.add(id);max=Math.max(max,Number(n))}
 if(!Number.isSafeInteger(max+1))throw Error('INVOICE_CONFLICT');
 return prefix+String(max+1).padStart(3,'0');
}
function invoiceRow(inv,id){const matches=inv.rows.slice(1).filter(r=>r[0]===id);if(matches.length>1)throw Error('INVOICE_CONFLICT');return matches[0]||null}
function invoiceAuthorized(row,customer){return row&&(customer===null||row[3]==='KH-'+customer)}
function invoiceMeta(){
 const tab=dynamicTab('QV_AUDIT'),byId=new Map();
 for(const r of tab.getRange(1,1,tab.getLastRow(),7).getValues()){
  if(r[3]!=='place')continue;
  const meta=JSON.parse(r[6]).invoiceDisplay;
  if(meta)byId.set(r[4],{...(meta.waitQR?{waitQR:true}:{}),issuedAt:meta.issuedAt,invoicePrefix:meta.invoicePrefix});
 }
 return byId;
}
function invoiceList(p){const meta=invoiceMeta();if(p.customer!==null&&typeof p.customer!=='string')throw Error('INVALID_INVOICE');return invoiceTab().rows.slice(1).filter(r=>invoiceAuthorized(r,p.customer)).map(r=>({id:r[0],code:r[1],...meta.get(r[0]),states:{manager:r[9],group:r[10],zalo:r[11]}}))}
function invoiceGet(p){
 if(typeof p.id!=='string'||(p.customer!==null&&typeof p.customer!=='string'))throw Error('INVALID_INVOICE');
 const row=invoiceRow(invoiceTab(),p.id);if(!invoiceAuthorized(row,p.customer))return null;
 const s=snapshot(),o=s.rows[0].slice(1).filter(r=>r[0]===p.id);
 if(o.length!==1||o[0][3]!==row[3]||o[0][4]!==row[8]||String(o[0][2]).slice(0,10)!==row[2])throw Error('INVOICE_CONFLICT');
 const lines=s.rows[1].slice(1).filter(r=>r[0]===p.id).map(r=>({sku:r[1],name:r[2],unit:r[3],qty:r[4],price:r[5],amount:r[6]}));
 return {id:p.id,...invoiceMeta().get(p.id),code:row[1],day:row[2],customer:row[3].slice(3),delivery:{name:row[4],phone:row[5],address:row[6],time:row[7]},total:row[8],lines};
}
function invoiceClaim(p){
 if(!Array.isArray(p.targets)||p.targets.some(t=>!Object.prototype.hasOwnProperty.call(INVOICE_TARGETS,t)))throw Error('INVALID_INVOICE');
 const inv=invoiceTab(),row=invoiceRow(inv,p.id);if(!row)throw Error('INVOICE_NOT_FOUND');
 const targets=[...new Set(p.targets)].filter(t=>['pending','retry'].includes(row[INVOICE_TARGETS[t]]));
 for(const t of targets)row[INVOICE_TARGETS[t]]='sending';
 if(targets.length)invoiceWriteStates(inv,row);
 return {targets};
}
function invoiceFinish(p){
 if(!p.states||typeof p.states!=='object')throw Error('INVALID_INVOICE');
 const inv=invoiceTab(),row=invoiceRow(inv,p.id);if(!row)throw Error('INVOICE_NOT_FOUND');
 for(const t of Object.keys(p.states)){if(!Object.prototype.hasOwnProperty.call(INVOICE_TARGETS,t)||!['sent','retry','failed','unknown'].includes(p.states[t])||row[INVOICE_TARGETS[t]]!=='sending')throw Error('INVOICE_CONFLICT');row[INVOICE_TARGETS[t]]=p.states[t]}
 invoiceWriteStates(inv,row);return {recorded:true};
}
function invoiceWriteStates(inv,row){
 const i=inv.rows.findIndex(r=>r[0]===row[0]);
 if(i<1)throw Error('INVOICE_CONFLICT');
 inv.sheet.getRange(i+1,10,1,3).setValues([row.slice(9,12)]);SpreadsheetApp.flush();
}

// Run manually on a verified clean workbook only. Never called by doPost.
function initializeDynamic(){
 const s=snapshot(), book=SpreadsheetApp.openById(s.id);
 if(book.getSheetByName('QV_MASTER')||book.getSheetByName('QV_AUDIT')||
   s.rows.some(rows=>rows.length!==1)||invoiceTab().rows.length!==1||
   book.getSheetByName('NHAP_KHO').getLastRow()!==1)throw Error('NOT_EMPTY');
 const initial={units:[],items:[],branches:[],suppliers:[],employees:[],categories:[],promotions:[],
   branch:null,minutes:20,slots:['06:00','14:00','22:00'],targets:['manager','group','zalo']};
 book.insertSheet('QV_MASTER').appendRow(['version','data']).appendRow([1,JSON.stringify(initial)]);
 book.insertSheet('QV_AUDIT').appendRow(['at','actor','source','action','id','before','after','reason','transaction']);
}
function dynamicTab(name){
 const tab=SpreadsheetApp.openById(props().getProperty('QV_SHEETS_ID')).getSheetByName(name);
 if(!tab)throw Error('MASTER_NOT_READY');
 return tab;
}
function master(){
 const tab=dynamicTab('QV_MASTER'),[version,json]=tab.getRange(tab.getLastRow(),1,1,2).getValues()[0];
 return {version,data:JSON.parse(json)};
}
function audit(actor,source,action,id,before,after,reason,tx){
 return appendTo(dynamicTab('QV_AUDIT').getSheetId(),[[localString(new Date()),JSON.stringify(actor),source,action,id,
 JSON.stringify(before),JSON.stringify(after),JSON.stringify(reason),tx]]);
}
function validMaster(d){
 const check=ok=>{if(!ok)throw Error('INVALID_MASTER')};
 const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
 const label=s=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=100&&!/[<>\r\n]/.test(s);
 const code=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(s);
 check(d&&JSON.stringify(d).length<45000&&!/secret|password|token|private_key/i.test(JSON.stringify(d)));
 check(Number.isInteger(d.minutes)&&d.minutes>0&&d.minutes<=1440);
 check(unique(d.slots)&&d.slots.every(x=>/^([01]\d|2[0-3]):[03]0$/.test(x)));
 check(unique(d.targets)&&d.targets.every(x=>REPORT_TARGETS.includes(x)));
 for(const k of ['branches','suppliers','employees','categories','promotions']){
  check(Array.isArray(d[k])&&unique(d[k].map(x=>x.id)));
  for(const x of d[k])check(code(x.id)&&label(x.name)&&typeof x.active==='boolean');
 }
 const prefixes=d.branches.map(b=>b.invoicePrefix).filter(p=>p!=null&&p!=='');
 check(unique(prefixes)&&prefixes.every(p=>typeof p==='string'&&/^[A-Z][A-Z0-9]{1,5}$/.test(p)));
 check(d.branch===null||d.branches.some(x=>x.id===d.branch&&x.active));
 check(Array.isArray(d.units)&&unique(d.units.map(u=>u.name)));
 for(const u of d.units)check(label(u.name)&&u.name.length<=12&&Number.isInteger(u.decimals)&&u.decimals>=0&&u.decimals<=3&&Array.isArray(u.aliases)&&u.aliases.every(label));
 check(Array.isArray(d.items)&&unique(d.items.map(i=>i.sku.toUpperCase())));
 for(const i of d.items){
  check(code(i.sku)&&label(i.name)&&i.name.length<=64&&(!i.shortName||label(i.shortName))&&typeof i.active==='boolean'&&d.units.some(u=>u.name===i.unit));
  check(['product','material'].includes(i.kind)&&(!i.menu||['chao','xoi'].includes(i.menu)));
  if(i.kind==='product')check(Number.isSafeInteger(i.price)&&i.price>0&&i.price<=1e8&&[0.5,1,5,10].includes(i.step??1)&&Number.isSafeInteger(i.price*(i.step??1)));
  if(i.batchMode!=null)check(typeof i.batchMode==='boolean'&&(!i.batchMode||i.kind==='product'&&(i.recipe?.length>0||!!i.lotSource)));
  if(i.lotSource)check(i.kind==='product'&&i.batchMode&&d.items.some(m=>m.sku===i.lotSource&&m.active&&m.kind==='material'&&m.unit==='kg')&&!i.recipe?.some(l=>l.sku===i.lotSource));
  if(i.freeStep!=null)check(i.kind==='product'&&quantityOK(i.freeStep,d.units.find(u=>u.name===i.unit).decimals,false));
  if(i.cost!=null)check(Number.isFinite(i.cost)&&i.cost>=0);
  if(i.promotion)check(d.promotions.some(x=>x.id===i.promotion&&x.active));
  if(i.recipe)check(i.kind==='product'&&Array.isArray(i.recipe)&&unique(i.recipe.map(l=>l.sku))&&i.recipe.every(l=>d.items.some(m=>m.sku===l.sku&&m.kind==='material'&&m.active&&quantityOK(l.quantity,d.units.find(u=>u.name===m.unit).decimals,false)&&quantityOK(roundStock(l.quantity*(i.step||1)),d.units.find(u=>u.name===m.unit).decimals,false)&&Math.abs(roundStock(l.quantity*(i.step||1))-l.quantity*(i.step||1))<1e-8)));
 }
}
function activeItems(d){
 return d.items.filter(i=>i.active).map(i=>{
  const u=d.units.find(u=>u.name===i.unit);
  return {...i,decimals:u.decimals,aliases:u.aliases};
 });
}
function catalog(d){
 return activeItems(d).filter(i=>i.kind==='product').map(({sku,name,unit,price,menu,active,step=1})=>({sku,name,unit,price,menu,active,step}));
}
function saveMaster(p){
 const old=master(),d=p.data;
 if(old.version!==p.version)throw Error('VERSION_CONFLICT');
 if(!p.actor||typeof p.reason!=='string'||!p.reason.trim()||p.reason.length>200)throw Error('INVALID_MASTER');
 validMaster(d);
 const s=snapshot(),requests=[],at=localString(new Date()),version=old.version+1;
 for(const prev of old.data.items){
  const i=d.items.find(x=>x.sku===prev.sku),a=findStock(s,prev.sku);
  if(!i){
   if(s.rows[2].some(r=>r[3]===prev.sku)||s.rows[1].some(r=>r[1]===prev.sku))throw Error('ITEM_USED');
  }else if(i.kind!==prev.kind||i.unit!==prev.unit)throw Error('IMMUTABLE_UNIT');
  if(!i||i.name!==prev.name)requests.push({updateCells:{start:{sheetId:s.ids[a.t],rowIndex:a.i,columnIndex:0},
   rows:[row(i?[i.sku,i.name,i.unit,...a.v.slice(3,5),at]:['','','','','',''])],fields:'userEnteredValue'}});
 }
 for(const i of d.items)if(!old.data.items.some(x=>x.sku===i.sku)){
  if(s.rows.slice(3).some(rows=>rows.some(r=>r[0]===i.sku)))throw Error('STOCK_CONFLICT');
  requests.push(appendTo(s.ids[i.kind==='product'?3:4],[[i.sku,i.name,i.unit,'','',at]]));
 }
 requests.push(appendTo(dynamicTab('QV_MASTER').getSheetId(),[[version,JSON.stringify(d)]]),
  audit(p.actor,'portal','master',String(version),old.data,d,p.reason,Utilities.getUuid()));
 Sheets.Spreadsheets.batchUpdate({requests},s.id);
 return {version};
}
function stockCount(p){
 const s=snapshot(),{version,data}=master(),item=activeItems(data).find(i=>i.sku===p.sku);
 if(!item||!(p.free===true?balanceOK(p.after,item.decimals):quantityOK(p.after,item.decimals,true))||!p.actor||!/^[a-f0-9]{32}$/.test(p.id))throw Error('INVALID_COUNT');
 const a=findStock(s,p.sku),before=a.v[4],at=localString(new Date()),id='KK_'+p.id;
 if(s.rows[2].some(r=>r[0]===id))return {duplicate:true};
 if(p.version!==version||before!==p.before||String(a.v[5])!==p.updated)throw Error('STOCK_CHANGED');
 if(p.free){
  if(!item.freeStep||before===''||roundStock(before-p.after)!==item.freeStep)throw Error('INVALID_COUNT');
 }
 const delta=before===''?0:roundStock(p.after-before);
 const event=[id,at,id,p.sku,p.free?'CẤP BÙ MIỄN PHÍ':'KIỂM KÊ',delta,p.after,'Telegram quản lý'];
 const requests=[updateBalance(s,a,p.after,at),appendTo(s.ids[2],[event]),audit(p.actor,'telegram',p.free?'free':'count',p.sku,{before},{after:p.after},p.free?'Cấp bù '+item.freeStep+' '+item.unit+', 0đ':'Kiểm kê',id)];
 Sheets.Spreadsheets.batchUpdate({requests},s.id);
 return {after:p.after};
}

// Read append-only financial events under the same lock as orders and stock.
// The before/after audit rows are the ledger; no second mutable balance.
function businessRecords(p){
 const auditText=v=>{try{return String(JSON.parse(v))}catch{return String(v)}};
 const tab=dynamicTab('QV_AUDIT'),rows=tab.getRange(1,1,Math.max(1,tab.getLastRow()),9).getValues().slice(1);
 if(p.op==='audit_list')return rows.slice(Math.max(0,rows.length-(p.offset||0)-200),Math.max(0,rows.length-(p.offset||0))).reverse().map(r=>({at:r[0],actor:auditText(r[1]),source:r[2],action:r[3],id:r[4],reason:auditText(r[7]),tx:r[8],before:r[5],after:r[3]==='voucher'?'null':r[6]}));
 const s=snapshot(),inv=new Map(invoiceTab().rows.slice(1).map(r=>[r[0],r[1]]));
 const sales=s.rows[0].slice(1).filter(r=>r[0]&&r[5]==='Đã xác nhận').map(r=>({id:r[0],code:inv.get(r[0])||'',day:String(r[2]).slice(0,10),customer:String(r[3]).slice(3),amount:r[4],paid:0,cost:null}));
 const byId=new Map(sales.map(o=>[o.id,o])),events=[],bills=[];
 for(const r of rows){
  if(['place','paidKitchen'].includes(r[3])&&byId.has(r[4]))byId.get(r[4]).cost=JSON.parse(r[6]).cost??null;
  if(r[3]!=='finance')continue;
  const v=JSON.parse(r[6]);
  if(v.type==='receipt'){
   const order=byId.get(v.ref);if(!order)throw Error('LEDGER_CONFLICT');
   order.paid+=v.amount;
  }
  if(v.type==='bill')bills.push({...v,paid:0});
  if(v.type==='supplier'){
   const bill=bills.find(b=>b.id===v.ref);if(!bill)throw Error('LEDGER_CONFLICT');
   bill.paid+=v.amount;
  }
  events.push(v);
 }
 if(!p.raw11)for(const r of rows){
  if(r[3]!=='finance11')continue;
  const v=JSON.parse(r[6]);
  if(v.type==='payment'&&byId.has(v.ref)){
   const o=byId.get(v.ref);o.paid=Math.min(o.amount,o.paid+v.amount);
  }
 }
 if(p.op==='finance')return {sales,bills,events};
 if(rows.some(r=>r[3]==='finance11'&&JSON.parse(r[6]).type==='policy'))throw Error('USE_FINANCE11');
 const x=p.entry;
 if(!x||!p.actor||!['portal','telegram'].includes(p.source)||!x.confirmed||x.confirmed!==true||!/^[a-f0-9-]{32,36}$/.test(x.id||'')||
 !['receipt','bill','supplier','income','expense'].includes(x.type)||!Number.isSafeInteger(x.amount)||x.amount<1||x.amount>1e12||
 !(x.type==='bill'?x.method==='credit':['cash','bank'].includes(x.method))||typeof x.note!=='string'||!x.note.trim()||x.note.length>160||/[<>\r\n]/.test(x.note))throw Error('INVALID_ENTRY');
 const fields={id:x.id,type:x.type,ref:String(x.ref||''),amount:x.amount,method:x.method,note:x.note.trim(),bankRef:String(x.bankRef||'').trim().toUpperCase()};
 const duplicate=events.find(v=>v.id===x.id);
 if(duplicate){
  if(Object.keys(fields).some(k=>duplicate[k]!==fields[k]))throw Error('REQUEST_CONFLICT');
  return {duplicate:true,id:x.id};
 }
 if(x.method==='bank'&&!fields.bankRef)throw Error('BANK_CONFLICT');
 if(fields.bankRef&&(x.method!=='bank'||!/^[A-Z0-9._/-]{2,80}$/.test(fields.bankRef)||events.some(v=>v.bankRef===fields.bankRef)))throw Error('BANK_CONFLICT');
 let before=null;
 if(['receipt','supplier'].includes(x.type)){
  const target=(x.type==='receipt'?sales:bills).find(v=>v.id===fields.ref);
  if(!target||target.amount-target.paid!==x.expected||x.amount>x.expected)throw Error('BALANCE_CHANGED');
  before=x.expected;
 }else if(x.type==='bill'){
  const vendor=master().data.suppliers.find(v=>v.active&&v.id===fields.ref);
  if(!vendor)throw Error('INVALID_ENTRY');
  fields.vendor=vendor.name;
 }else if(fields.ref)throw Error('INVALID_ENTRY');
 const at=localString(new Date()),event={...fields,at,day:at.slice(0,10)};
 const requests=[audit(p.actor,p.source,'finance',fields.ref||x.id,{balance:before},event,x.note,x.id),requestMarker(s,'QV_FIN_'+sha(x.id))];
 Sheets.Spreadsheets.batchUpdate({requests},s.id);
 return {id:x.id,remaining:before===null?null:before-x.amount};
}

// Record cost and consume recipe materials in the same batch as the order.
// Trace the current stock back to a known zero. Mixed costs require an explicit allocation policy.
function batchCost(s,sku,qty,batches){
 let remaining=findStock(s,sku).v[4],unit=null;
 const refs=[];
 if(!Number.isFinite(remaining)||remaining<qty)return null;
 for(let k=s.rows[2].length-1;k>0&&remaining>0;k--){
  const r=s.rows[2][k];
  if(r[3]!==sku)continue;
  if(r[6]!==remaining||!Number.isFinite(r[5]))return null;
  remaining=roundStock(remaining-r[5]);
  if(['XUẤT ĐƠN','XUẤT BÙ'].includes(r[4])&&r[5]<0)continue;
  if(r[4]!=='NHẬP SẢN XUẤT'||r[5]<=0)return null;
  const batch=batches.get(r[0]);
  if(!batch||batch.sku!==sku||batch.qty!==r[5]||!Number.isSafeInteger(batch.cost))return null;
  const rate=batch.cost/batch.qty;
  if(unit!==null&&unit!==rate)return null;
  unit=rate;refs.push(r[0]);
 }
 return remaining===0&&unit!==null?{sku,qty,unit,refs,cost:qty*unit}:null;
}
function consumeMaterials(s,items,details,events,requests,id,at,costing=[]){
 let batches;
 const usage=new Map();let known=true,cost=0;
 for(const line of details){
  const i=items.find(x=>x.sku===line[1]),qty=line[4];
  if(i.batchMode){
   if(!batches){
    const log=dynamicTab('QV_AUDIT');
    batches=new Map(log.getRange(1,1,log.getLastRow(),9).getValues().slice(1).filter(r=>r[3]==='production').map(r=>[r[8],JSON.parse(r[6])]));
   }
   const result=batchCost(s,i.sku,qty,batches);
   costing.push(result||{sku:i.sku,qty,cost:null});
   if(result)cost+=result.cost;else known=false;
   continue;
  }
  if(!i.recipe?.length){
   costing.push({sku:i.sku,qty,unit:i.cost??null});
   if(i.cost==null)known=false;else cost+=qty*i.cost;
   continue;
  }
  for(const part of i.recipe){
   const material=items.find(x=>x.sku===part.sku&&x.kind==='material');
   if(!material)throw Error('INVALID_RECIPE');
   const amount=part.quantity*qty;
   if(Math.abs(roundStock(amount)-amount)>1e-8||!quantityOK(roundStock(amount),material.decimals,false))throw Error('INVALID_RECIPE');
   costing.push({sku:i.sku,material:material.sku,qty:amount,unit:material.cost??null});
   usage.set(material.sku,roundStock((usage.get(material.sku)||0)+amount));
   if(material.cost==null)known=false;else cost+=amount*material.cost;
  }
 }
 for(const [sku,quantity] of usage){
  const a=findStock(s,sku),before=a.v[4],after=before===''?'':roundStock(before-quantity);
  events.push([id+':MAT:'+sku,at,id,sku,'XUẤT NGUYÊN LIỆU',-quantity,after,'Theo định lượng']);
  requests.push(updateBalance(s,a,after,at));
 }
 return known&&Number.isSafeInteger(Math.round(cost))?Math.round(cost):null;
}

// Admin-only status via the signed bridge. Never return Drive IDs or tokens.
function operationsStatus(){
 const ps=props(),all=ps.getProperties();
 const reports=Object.keys(all).filter(k=>/^QV_REPORT_\d{8}-\d{2,4}$/.test(k)).sort().reverse().slice(0,48)
  .map(k=>({slot:k.slice(10),states:JSON.parse(all[k]).states}));
 return {reports,backup:JSON.parse(all.QV_LAST_CHECKED_COPY||'null')};
}
function checkPrivateCopy(f){
 if(f.getSharingAccess()!==DriveApp.Access.PRIVATE||f.getEditors().length||f.getViewers().length)throw Error('BACKUP_PERMISSIONS');
}
function workbookManifest(id){
 const book=SpreadsheetApp.openById(id);
 const tabs=book.getSheets().map(tab=>{
  const range=tab.getDataRange();
  return [tab.getName(),sha(JSON.stringify(range.getValues())),sha(JSON.stringify(range.getFormulas()))];
 });
 const markers=book.getNamedRanges().map(named=>{
  const r=named.getRange();
  return [named.getName(),r.getSheet().getName(),r.getA1Notation()];
 }).sort((a,b)=>a[0].localeCompare(b[0]));
 if(!tabs.length)throw Error('EMPTY_BACKUP');
 return {tabs:tabs.length,markers:markers.length,digest:sha(JSON.stringify([tabs,markers]))};
}
function verifiedCopy(){
 const ps=props(),day=localString(new Date()).slice(0,10);
 const folder=archiveFolder(),id=ps.getProperty('QV_SHEETS_ID');
 checkPrivateCopy(folder);
 const last=JSON.parse(ps.getProperty('QV_LAST_CHECKED_COPY')||'null');
 const index=JSON.parse(ps.getProperty('QV_COPY_INDEX')||'null');
 if(last?.day===day&&last.verified&&index?.day===day&&index.source===id&&index.file!==id&&last.digest===index.digest){
  const saved=DriveApp.getFileById(index.file);
  checkPrivateCopy(saved);
  if(!saved.isTrashed()&&workbookManifest(index.file).digest===last.digest)return {...last,duplicate:true};
 }
 const original=workbookManifest(id);
 const backup=DriveApp.getFileById(id).makeCopy('QV_DATA_'+day+'_'+Date.now(),folder);
 const file=backup.getId();
 if(!file||file===id)throw Error('BACKUP_NOT_ISOLATED');
 try{
  checkPrivateCopy(backup);
  if(workbookManifest(file).digest!==original.digest)throw Error('BACKUP_MISMATCH');
 }catch(e){backup.setTrashed(true);throw e}
 const restored=backup.makeCopy('QV_RESTORE_CHECK_'+Date.now(),folder);
 const temp=restored.getId();
 if(!temp||temp===id||temp===file)throw Error('RESTORE_NOT_ISOLATED');
 try{
  checkPrivateCopy(restored);
  if(workbookManifest(temp).digest!==original.digest)throw Error('RESTORE_MISMATCH');
 }finally{restored.setTrashed(true)}
 const result={day,at:localString(new Date()),...original,verified:true};
 Sheets.Spreadsheets.batchUpdate({requests:[audit('system','cron','backup',day,null,result,'Sao lưu và đối chiếu bản khôi phục','BACKUP_'+day)]},id);
 ps.setProperty('QV_COPY_INDEX',JSON.stringify({day,source:id,file,digest:original.digest}));
 ps.setProperty('QV_LAST_CHECKED_COPY',JSON.stringify(result));
 return result;
}
function productionLots(branch,sku){
 const t=dynamicTab('QV_AUDIT'),lots=new Map();
 for(const row of t.getRange(1,1,t.getLastRow(),9).getValues().slice(1)){
  if(!['inbound','production'].includes(row[3]))continue;
  const v=JSON.parse(row[6]);
  if(v.branch!==branch)continue;
  if(row[3]==='inbound'&&v.purchase){
   const l=v.lines.find(x=>x.sku===sku);
   if(l)lots.set(row[4],{id:row[4],sku,party:v.purchase.party,quantity:l.quantity,left:l.quantity,subtotal:l.subtotal});
  }
  if(row[3]==='production')for(const a of v.lots||[]){
   if(a.sku!==sku)continue;
   const l=lots.get(a.id);
   if(!l||l.left<a.used)throw Error('BATCH_STOCK');
   l.left=roundStock(l.left-a.used);
  }
 }
 return [...lots.values()].filter(l=>l.left>0);
}
function productionBatch(p){
 const {version,data}=master(),items=activeItems(data),s=snapshot();
 const item=items.find(i=>i.sku===p.sku&&i.kind==='product'&&i.batchMode===true);
 if(!item||(!item.lotSource&&!item.recipe?.length)||!quantityOK(p.qty,item.decimals,false)||p.qty>100000||!p.actor||!['portal','telegram'].includes(p.source))throw Error('INVALID_BATCH');
 const at=localString(new Date()),id='SX_'+p.id;
 if(!/^[a-f0-9-]{32,36}$/.test(p.id))throw Error('INVALID_BATCH');
 if(s.rows[2].some(r=>r[0]===id))return {duplicate:true};
 const changes=[],requests=[],events=[];
 function change(i,delta){
  const a=findStock(s,i.sku),before=a.v[4],after=roundStock(before+delta);
  if(!balanceOK(before,i.decimals)||!balanceOK(after,i.decimals)||Math.abs(after-before-delta)>1e-8)throw Error('BATCH_STOCK');
  changes.push({sku:i.sku,name:i.name,unit:i.unit,before,after,updated:String(a.v[5])});
  requests.push(updateBalance(s,a,after,at));
  events.push([delta>0?id:id+'_'+i.sku,at,id,i.sku,delta>0?'NHẬP SẢN XUẤT':'XUẤT SẢN XUẤT',delta,after,'Định lượng phiên bản '+version]);
 }
 let cost=0;
 const lots=[];
 if(item.lotSource){
  const available=productionLots(data.branch,item.lotSource),m=items.find(i=>i.sku===item.lotSource&&i.kind==='material');
  if(!m||!Array.isArray(p.lots)||!p.lots.length||p.lots.length>50)throw Error('INVALID_BATCH');
  for(const a of p.lots){
   const l=available.find(x=>x.id===a.id);
   if(!l||lots.some(x=>x.id===a.id)||!quantityOK(a.used,m.decimals,false)||a.used>l.left)throw Error('BATCH_STOCK');
   const value=Math.round(l.subtotal*l.left/l.quantity)-Math.round(l.subtotal*roundStock(l.left-a.used)/l.quantity);
   lots.push({...l,used:a.used,cost:value});cost+=value;
  }
  change(m,-roundStock(lots.reduce((s,l)=>s+l.used,0)));
 }else if(p.lots!=null)throw Error('INVALID_BATCH');
 for(const part of item.recipe||[]){
  const m=items.find(i=>i.kind==='material'&&i.sku===part.sku);
  if(!m)throw Error('INVALID_BATCH');
  const used=part.quantity*p.qty;
  change(m,-used);
  if(m.cost==null)cost=null;else if(cost!=null)cost+=used*m.cost;
 }
 change(item,p.qty);
 const preview={version,branch:data.branch,sku:item.sku,qty:p.qty,changes,
  ...(lots.length?{lots,yieldRatio:p.qty/roundStock(lots.reduce((s,l)=>s+l.used,0))}:{}),
  materials:[...lots.map(l=>({sku:l.sku,qty:l.used,unit:l.subtotal/l.quantity,lot:l.id})),...(item.recipe||[]).map(part=>({sku:part.sku,qty:roundStock(part.quantity*p.qty),unit:items.find(m=>m.sku===part.sku).cost??null}))],
  cost:cost==null||!Number.isSafeInteger(Math.round(cost))?null:Math.round(cost)},revision=sha(JSON.stringify(preview));
 if(p.op==='batch_preview')return {...preview,revision};
 if(p.confirmed!==true||p.revision!==revision)throw Error('STOCK_CHANGED');
 requests.push(appendTo(s.ids[2],events),audit(p.actor,p.source,'production',item.sku,null,preview,'Sản xuất theo định lượng',id),requestMarker(s,id.replace(/-/g,'')));
 Sheets.Spreadsheets.batchUpdate({requests},s.id);
 return {id,...preview};
}

// V1.1 uses the existing signed RPC and script lock. One immutable row per command.
function financeJournal(p){
 const t=dynamicTab('QV_AUDIT'),revision=t.getLastRow();
 if(p.op==='f11_read'){
  const rows=t.getRange(1,1,revision,9).getValues().slice(1);
  const ledger=businessRecords({op:'finance',raw11:true}),m=master();
  const byOrder=new Map(rows.filter(r=>r[3]==='place').map(r=>[r[4],JSON.parse(r[6])]));
  for(const o of ledger.sales){
   const x=byOrder.get(o.id)||{};
   if(x.invoiceDisplay?.waitQR)o.kitchen=rows.some(r=>r[3]==='paidKitchen'&&r[4]===o.id)?'released':'waiting';
   if(x.posService)o.pos={fundId:x.posFund,service:x.posService,display:x.invoiceDisplay,items:x.details.map(l=>l[2]+' × '+l[4]+' '+l[3]).join(', ')};
   o.branch=x.branch||null;o.day=x.financeDay||o.day;o.singleSku=x.details?.length===1?x.details[0][1]:null;
  }
  return {revision,inbound:rows.filter(r=>r[3]==='inbound').map(r=>{const x=JSON.parse(r[6]);return {id:r[4],branch:x.branch,purchase:x.purchase,lines:(x.lines||[]).map(({sku,name,quantity,unit})=>({sku,name,quantity,unit}))}}),branches:m.data.branches,categories:m.data.categories,ledger,
    journal:rows.filter(r=>r[3]==='finance11').map(r=>JSON.parse(r[6]))};
 }
 if(revision!==p.revision)throw Error('VERSION_CONFLICT');
 const v=p.event;
 if(!v||!v.actor||!v.type||!v.branch||!/^[a-f0-9-]{32,36}$/.test(v.id)||JSON.stringify(v).length>40000)throw Error('INVALID_ENTRY');
 const s=snapshot();
 const requests=[audit(v.actor,v.source,'finance11',v.branch,null,v,v.type,v.id),requestMarker(s,'QV_F11_'+sha(v.id))];
 if(v.type==='payment'&&v.to&&v.ref&&v.amount===v.expected){
  const rows=t.getRange(1,1,revision,9).getValues().slice(1);
  const order=rows.find(r=>r[3]==='place'&&r[4]===v.ref);
  const x=order&&JSON.parse(order[6]);
  if(x&&x.invoiceDisplay&&x.invoiceDisplay.waitQR){
   if(rows.some(r=>r[3]==='paidKitchen'&&r[4]===v.ref))throw Error('KITCHEN_RELEASED');
   if(x.branch!==(v.saleBranch||v.branch)||x.posFund&&v.source==='bank'&&x.posFund!==v.to)throw Error('POS_BRANCH');
   const at=localString(new Date()),items=master().data.items,events=[],costing=[];
   const r=s.rows,id=v.ref;
   for(const line of x.details){
    const l={sku:line[1],quantity:line[4],name:line[2],unit:line[3]};
    const found=[];
    for(let t=3;t<=4;t++)for(let i=1;i<r[t].length;i++)if(r[t][i][0]===l.sku)found.push({t,i,v:r[t][i]});
    if(found.length!==1)throw Error('STOCK_UNAVAILABLE');
    const {t,i,v:stock}=found[0];
    if(stock[2]!==l.unit||typeof stock[4]!=='number')throw Error('STOCK_CONFLICT');
    const balance=Math.round((stock[4]-l.quantity)*1000)/1000;
    events.push([id+':'+l.sku,at,id,l.sku,'XUẤT ĐƠN',-l.quantity,balance,'']);
    requests.push({updateCells:{start:{sheetId:s.ids[t],rowIndex:i,columnIndex:4},rows:[row([balance,at])],fields:'userEnteredValue'}});
   }
   const cost=consumeMaterials(s,items,x.details,events,requests,id,at,costing);
   requests.push(appendTo(s.ids[2],events),audit(v.actor,v.source,'paidKitchen',id,null,{cost,costing,payment:v.id},'paid',v.id),requestMarker(s,'QV_PAID_'+sha(id)));
  }
 }
 Sheets.Spreadsheets.batchUpdate({requests},s.id);
 return {revision:revision+(requests.length>2?2:1),id:v.id};
}

// Private evidence. The signed bridge holds the script lock for each request.
function voucherStore(p){
 checkPrivateCopy(archiveFolder());
 const t=dynamicTab('QV_AUDIT'),n=t.getLastRow();
 const rows=n>1?t.getRange(2,1,n-1,9).getValues():[];
 const docs=rows.filter(r=>r[3]==='voucher').map(r=>JSON.parse(r[6])).reverse();
 if(p.op==='voucher_list')return docs.map(({id,at,kind,ref,label,size,format})=>({id,at,kind,ref,label,size,format}));
 const digest=b=>hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,b));
 if(p.op==='voucher_get'){
  const doc=docs.find(d=>d.id===p.id);
  if(!doc)throw Error('NOT_FOUND');
  const file=DriveApp.getFileById(doc.file);
  checkPrivateCopy(file);
  if(file.isTrashed())throw Error('NOT_FOUND');
  const bytes=file.getBlob().getBytes();
  if(digest(bytes)!==doc.digest)throw Error('INVALID_IMAGE');
  return {format:doc.format,data:Utilities.base64Encode(bytes)};
 }
 if(!['inbound','order','income','expense'].includes(p.kind)||!p.ref||!p.actor||!p.label||
  !/^[a-f0-9]{64}$/.test(p.sourceHash)||!['jpeg','png','webp'].includes(p.format)||!p.data||p.data.length>4000000)throw Error('INVALID_ENTRY');
 const bytes=Utilities.base64Decode(p.data),sum=digest(bytes);
 const prev=docs.find(d=>d.sourceHash===p.sourceHash||d.digest===sum);
 if(prev){
  if(prev.kind!==p.kind||prev.ref!==p.ref)throw Error('DUPLICATE_VOUCHER');
  const saved=DriveApp.getFileById(prev.file);
  checkPrivateCopy(saved);
  if(saved.isTrashed()||digest(saved.getBlob().getBytes())!==prev.digest)throw Error('INVALID_IMAGE');
  return {id:prev.id,duplicate:true};
 }
 const at=localString(new Date()),id=Utilities.getUuid();
 let folder=archiveFolder();
 checkPrivateCopy(folder);
 for(const name of ['CHUNG_TU',...at.slice(0,10).split('-')]){
  const found=folder.getFoldersByName(name);
  folder=found.hasNext()?found.next():folder.createFolder(name);
  checkPrivateCopy(folder);
 }
 const file=folder.createFile(Utilities.newBlob(bytes,'image/'+p.format,id+'.'+p.format));
 let submitted=false;
 try{
  checkPrivateCopy(file);
  if(digest(file.getBlob().getBytes())!==sum)throw Error('INVALID_IMAGE');
  const doc={id,at,kind:p.kind,ref:p.ref,label:p.label,size:bytes.length,format:p.format,file:file.getId(),sourceHash:p.sourceHash,digest:sum};
  const entry=audit(p.actor,'telegram','voucher',p.ref,null,doc,'Lưu chứng từ',id);
  submitted=true;
  Sheets.Spreadsheets.batchUpdate({requests:[entry]},t.getParent().getId());
  return {id};
 }catch(e){
  if(!submitted||t.getLastRow()===n)file.setTrashed(true);
  throw e;
 }
}

function expenseAlbumState(p){
 const cache=CacheService.getScriptCache(),key='ea:'+p.actor+':'+p.id;
 const raw=cache.get(key),a=raw?JSON.parse(raw):{files:[],rev:Date.now()%100000000};
 const put=()=>{cache.put(key,JSON.stringify(a),3600);return a};
 if(p.add){
  if(a.files.some(f=>f.mid===p.add.mid)||a.cancelled||a.saved)return {skip:true};
  if(a.files.length>=2){a.invalid=true;return put()}
  a.files.push(p.add);a.files.sort((x,y)=>x.mid-y.mid);
  a.rev++;return put();
 }
 if(!raw||String(a.rev)!==String(p.rev)||a.invalid||a.cancelled||a.saved||a.files.length!==2)return {invalid:true};
 if(p.cancel){a.cancelled=true;return put()}
 if(p.amounts){
  if(p.amounts.length!==2||p.amounts.some(x=>x!==null&&(!Number.isSafeInteger(x)||x<=0)))throw Error('INVALID_ENTRY');
  a.amounts=p.amounts;a.manual=!!p.manual;a.rev++;return put();
 }
 if(p.done){a.saved=true;return put()}
 return a;
}
function saveExpensePair(p,event){
 const a=expenseAlbumState({id:p.id,actor:p.actor,rev:p.rev});
 if(!a.amounts||a.amounts.some(x=>!x)||p.kind!=='expense'||!p.ref||!p.label||p.images.length!==2)throw Error('INVALID_ENTRY');
 const t=dynamicTab('QV_AUDIT'),n=t.getLastRow();
 if(event&&(p.revision!==n||event.amount!==a.amounts[1]))throw Error('VERSION_CONFLICT');
 const docs=(n>1?t.getRange(2,1,n-1,9).getValues():[]).filter(r=>r[3]==='voucher').map(r=>JSON.parse(r[6]));
 const digest=b=>hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,b));
 const items=p.images.map(i=>{
  if(!/^[a-f0-9]{64}$/.test(i.sourceHash)||!['jpeg','webp','png'].includes(i.format)||!i.data||i.data.length>4000000)throw Error('INVALID_ENTRY');
  const bytes=Utilities.base64Decode(i.data);
  return {bytes,format:i.format,sourceHash:i.sourceHash,digest:digest(bytes)};
 });
 const same=(x,y)=>x.sourceHash===y.sourceHash||x.digest===y.digest;
 if(same(items[0],items[1])||items.some(i=>docs.some(d=>same(d,i))))throw Error('DUPLICATE_VOUCHER');
 const at=localString(new Date()),pair=Utilities.getUuid(),created=[];
 let folder=archiveFolder();
 checkPrivateCopy(folder);
 for(const name of ['CHUNG_TU',...at.slice(0,10).split('-')]){
  const found=folder.getFoldersByName(name);
  folder=found.hasNext()?found.next():folder.createFolder(name);
  checkPrivateCopy(folder);
 }
 let submitted=false;
 try{
  const [invoice,transfer]=a.amounts;
  const requests=items.map((item,index)=>{
   const id=Utilities.getUuid(),format=item.format;
   const file=folder.createFile(Utilities.newBlob(item.bytes,'image/'+format,id+'.'+format));
   created.push(file);checkPrivateCopy(file);
   if(digest(file.getBlob().getBytes())!==item.digest)throw Error('INVALID_IMAGE');
   const role=index?'Chuyển khoản':'Hóa đơn';
   const label=role+' · '+p.label+' · HĐ '+invoice+'đ · CK '+transfer+'đ · Lệch '+(transfer-invoice)+'đ';
   const doc={id,at,kind:'expense',ref:p.ref,label,size:item.bytes.length,format,file:file.getId(),sourceHash:item.sourceHash,digest:item.digest,pair,role,invoice,transfer,difference:transfer-invoice,manual:a.manual};
   return audit(p.actor,'telegram','voucher',p.ref,null,doc,'Lưu bộ chứng từ chi',id);
  });
  if(event){
   requests.push(audit(event.actor,'telegram','finance11',event.branch,null,event,event.type,event.id),
    requestMarker(snapshot(),'QV_F11_'+sha(event.id)));
  }
  submitted=true;
  Sheets.Spreadsheets.batchUpdate({requests},t.getParent().getId());
 }catch(e){
  if(!submitted||t.getLastRow()===n)created.forEach(f=>f.setTrashed(true));
  throw e;
 }
 expenseAlbumState({id:p.id,actor:p.actor,rev:p.rev,done:true});
 return {pair};
}

// Short-lived prompts only. All mutations are serialized by the bridge lock.
function bookState(p){
 const cache=CacheService.getScriptCache(),key='book:'+p.actor+':'+p.key;
 const old=cache.get(key),previous=old?JSON.parse(old):null;
 if(p.read)return previous;
 if((previous?.step||0)!==p.expected)throw Error('STALE_PROMPT');
 const raw=JSON.stringify(p.next);
 if(raw.length>30000||p.next.step!==p.expected+1)throw Error('INVALID_ENTRY');
 cache.put(key,raw,600);
 return true;
}

function compensation(p){
 const s=snapshot(),{data,version}=master(),branch=data.branch,items=activeItems(data);
 if(!/^[a-f0-9]{32}$/.test(p.id)||!/^\d+$/.test(p.actor)||!branch||!data.branches.some(b=>b.active&&b.id===branch))throw Error('INVALID_COMP');
 const tx='CB_'+p.id,at=localString(new Date()),requests=[],events=[],lines=[];
 if(s.rows[2].some(r=>r[2]===tx))return {duplicate:true,id:p.id};
 const valid=x=>typeof x==='string'&&x.trim()&&x.length<=100&&!/[<>\r\n|]/.test(x);
 if(!valid(p.customer)||!valid(p.reason)||!Array.isArray(p.lines)||!p.lines.length||p.lines.length>8)throw Error('INVALID_COMP');
 if(p.original){
  const o=s.rows[0].slice(1).find(r=>r[0]===p.original&&r[5]==='Đã xác nhận');
  const inv=invoiceRow(invoiceTab(),p.original);
  if(!o||!inv||inv[3]!==o[3]||String(o[3])!=='KH-'+p.customer||inv[1]!==p.code)throw Error('INVALID_COMP');
 }
 let batches;
 for(const l of p.lines){
  const i=items.find(x=>x.kind==='product'&&x.sku===l.sku);
  if(!i||!Number.isSafeInteger(l.quantity)||l.quantity<1||l.quantity>1000000||lines.some(x=>x.sku===l.sku))throw Error('INVALID_COMP');
  const a=findStock(s,i.sku),before=a.v[4],after=roundStock(before-l.quantity);
  if(!balanceOK(before,i.decimals)||!balanceOK(after,i.decimals))throw Error('COMP_STOCK');
  let cost=i.recipe?.length?null:i.cost==null?null:i.cost*l.quantity;
  if(i.batchMode){
   if(!batches){
    const t=dynamicTab('QV_AUDIT');
    batches=new Map(t.getRange(1,1,t.getLastRow(),9).getValues().slice(1).filter(r=>r[3]==='production').map(r=>[r[8],JSON.parse(r[6])]));
   }
   cost=batchCost(s,i.sku,l.quantity,batches)?.cost??null;
  }
  lines.push({sku:i.sku,name:i.name,unit:i.unit,quantity:l.quantity,before,after,updated:String(a.v[5]),cost:Number.isSafeInteger(cost)?cost:null});
  events.push([tx+'_'+i.sku,at,tx,i.sku,'XUẤT BÙ',-l.quantity,after,'Bù · '+p.reason]);
  requests.push(updateBalance(s,a,after,at));
 }
 const cost=lines.every(l=>l.cost!=null)?lines.reduce((s,l)=>s+l.cost,0):null;
 const plan={version,branch,actor:p.actor,id:p.id,type:'free',compensation:true,customer:p.customer,reason:p.reason,original:p.original||null,code:p.original?p.code:null,amount:0,lines,cost:Number.isSafeInteger(cost)?cost:null};
 const revision=sha(JSON.stringify(plan));
 if(p.op==='comp_preview')return {...plan,revision};
 if(p.confirmed!==true||p.revision!==revision)throw Error('STOCK_CHANGED');
 const item={...plan,at:Date.now(),dispatchVersion:18};
 const v={type:'slipSource',slipVersion:1,id:p.id,branch,actor:p.actor,source:'telegram',at:item.at,item};
 requests.push(appendTo(s.ids[2],events),audit(p.actor,'telegram','finance11',branch,null,v,'XUẤT BÙ',p.id),requestMarker(s,'QV_F11_'+sha(p.id)));
 Sheets.Spreadsheets.batchUpdate({requests},s.id);
 return {id:p.id,duplicate:false};
}
