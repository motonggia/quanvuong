import assert from 'node:assert/strict';
import {handleOrders,validateOrder} from '../api/orders.js';
import {syncOrders} from '../server/order-sheet-sync.js';
const domain='https://local.invalid',id='11111111-1111-4111-8111-111111111111',reqId='22222222-2222-4222-8222-222222222222';
const body={requestId:reqId,receiving:'Tại cửa hàng',lines:[{sku:'QV01',quantity:2}],total:1,customer:'fake'};
assert.deepEqual(validateOrder(body).lines,[{sku:'QV01',quantity:2}]);
assert.equal(validateOrder({...body,lines:[{sku:'QV03',quantity:0.5}]}).lines[0].quantity,0.5);
for(const quantity of [0,-1,1.25,1000,'2'])assert.throws(()=>validateOrder({...body,lines:[{sku:'QV01',quantity}]}));
assert.throws(()=>validateOrder({...body,lines:[...body.lines,...body.lines]}));
let role='customer',placeCalls=0,seenQuery='';
const DB={prepare(sql){return {bind(...args){return {first:async()=>{
 if(sql.includes('FROM sessions'))return {role,username:'0900000001'};
 return null;
 },run:async()=>{seenQuery=sql;return {rows:[]}}}}}}};
const env={DB,googleRpc:async p=>{if(p.op==='place'){placeCalls++;assert.deepEqual(p.lines,body.lines);return {id,total:52000,duplicate:false}}return [[[]],[[]],[[]],[[]],[[]]]}};
const get=(action,cookie=true)=>handleOrders(new Request(domain+'/api/orders?action='+action,{headers:cookie?{cookie:'qv_session='+'a'.repeat(64)}:{}}),()=>env);
const post=(action,payload,origin=domain)=>handleOrders(new Request(domain+'/api/orders?action='+action,{method:'POST',headers:{origin,cookie:'qv_session='+'a'.repeat(64),'content-type':'application/json'},body:JSON.stringify(payload)}),()=>env);
assert.equal((await get('catalog',false)).status,401);assert.equal((await get('stock')).status,403);assert.equal((await post('sync',{})).status,403);assert.equal((await post('place',body,'https://foreign.invalid')).status,403);
let r=await post('place',{...body,lines:[{sku:'QV01',quantity:.25}]});assert.equal(r.status,400);assert.equal(placeCalls,0);
r=await post('place',body);assert.equal(r.status,201);const j=await r.json();assert.equal(j.order.total,52000);assert.equal(j.sheetSync,'ok');assert.equal(placeCalls,1);
await get('history');assert.equal(seenQuery,'');role='admin';assert.equal((await post('place',body)).status,403);assert.equal((await get('stock')).status,200);await get('history');assert.doesNotMatch(seenQuery,/WHERE o.customer=\?/);
const tabs={
DON_HANG:[['Mã đơn hàng','Thời gian đặt','Ngày đặt','Mã khách hàng','Tổng tiền (VND)','Trạng thái','Ghi chú','Mã yêu cầu chống trùng']],
CHI_TIET_DON_HANG:[['Mã đơn hàng','Mã sản phẩm','Tên sản phẩm','Đơn vị','Số lượng','Đơn giá (VND)','Thành tiền (VND)']],
NHAT_KY_KHO:[['Mã giao dịch','Thời gian','Mã chứng từ','Mã sản phẩm','Loại giao dịch','Số lượng thay đổi','Tồn sau giao dịch','Ghi chú']],
KHO_THANH_PHAM:[['Mã sản phẩm','Tên sản phẩm','Đơn vị','Tồn đầu','Tồn hiện tại','Cập nhật lúc'],['QV01','Xôi','kg',0,0,'2026-12-28'],['QV08','Hành phi','kg','','','2026-12-28']],
KHO_NGUYEN_LIEU:[['Mã nguyên liệu','Tên nguyên liệu','Đơn vị','Tồn đầu','Tồn hiện tại','Cập nhật lúc'],['QV07','Ruốc','kg',3,3,'2026-12-28']]
};
const at=new Date('2026-12-28T00:00:00Z');
const line=(sku,name,quantity,price,after)=>({order_id:id,sku,name,unit:'kg',quantity,unit_price:price,amount:quantity*price,balance_after:after});
const lines=[line('QV01','Xôi',2,26000,-2),line('QV08','Hành phi',1,135000,null),line('QV07','Ruốc',1,250000,2)];
let pending=true,writes=0;
const tx={prepare(sql){return {bind(){return {first:async()=>sql.includes('advisory')?{acquired:true}:{n:pending?1:0},run:async()=>{
 if(sql.startsWith('UPDATE')){pending=false;return {}}
 if(sql.includes('FROM qv_private.qv_orders WHERE'))return {rows:pending?[{id,customer:'0900000001',request_id:reqId,ordered_at:at,day:'2026-12-28',receiving:'Tại cửa hàng',total:437000}]:[]};
 if(sql.includes('FROM qv_private.qv_order_lines'))return {rows:lines};
 return {rows:[{sku:'QV01',name:'Xôi',unit:'kg',warehouse:'KHO_THANH_PHAM',opening:0,balance:-2,updated_at:at},{sku:'QV08',name:'Hành phi',unit:'kg',warehouse:'KHO_THANH_PHAM',opening:null,balance:null,updated_at:at},{sku:'QV07',name:'Ruốc',unit:'kg',warehouse:'KHO_NGUYEN_LIEU',opening:3,balance:2,updated_at:at}]}
 }}}}}};
const request=async(path,opt)=>{
 if(path.startsWith('/values:batchGet'))return {valueRanges:Object.values(tabs).map(values=>({values:structuredClone(values)}))};
 const b=JSON.parse(opt.body);assert.equal(b.valueInputOption,'RAW');writes++;
 for(const d of b.data){const m=d.range.match(/^'(.+)'!([AE])(\d+):/),rows=tabs[m[1]],i=Number(m[3])-1,start=m[2]==='E'?4:0;rows[i]??=[];d.values[0].forEach((v,j)=>rows[i][start+j]=v)}
 return {};
};
const syncDB={withCustomerSyncLock:fn=>fn(tx)};
assert.equal((await syncOrders(syncDB,{request})).synced,1);assert.equal(tabs.DON_HANG.length,2);assert.equal(tabs.CHI_TIET_DON_HANG.length,4);assert.equal(tabs.NHAT_KY_KHO.length,4);assert.equal(tabs.KHO_THANH_PHAM[1][4],-2);assert.equal(tabs.KHO_THANH_PHAM[2][4],'');assert.equal(tabs.KHO_NGUYEN_LIEU[1][4],2);
pending=true;assert.equal((await syncOrders(syncDB,{request})).synced,1);assert.equal(writes,1);assert.equal(tabs.DON_HANG.length,2);
console.log('PASS: order validation, server price response, customer/admin scope, same-origin, pending mirror, negative/unknown/raw stock, idempotent Sheets retry.');

let op;
env.googleRpc=async p=>{
 op=p;
 if(p.op==='catalog')return [{menu:'xoi',name:'Món',price:123,cost:42},{name:'Private',price:321}];
 return {version:2};
};
role='customer';
assert.equal((await get('master')).status,403);
assert.equal((await post('master',{})).status,403);
assert.deepEqual(await (await get('menu',false)).json(),{items:[{name:'Món',menu:'xoi',price:123}]});
role='admin';
assert.equal((await post('master',{version:1,actor:'fake',reason:'edit',data:{}})).status,200);
assert.equal(op.actor,'0900000001');
assert.equal(op.op,'save_master');
console.log('PASS admin master access, trusted actor, public menu projection');

for(const path of ['/pos','/api/orders?action=pos-page']){
 for(const cookie of ['', 'qv_session=expired']){
  const r=await handleOrders(new Request(domain+path,{headers:{cookie}}),()=>env);
  assert.equal(r.status,200);
  assert.match(r.headers.get('content-type'),/text\/html/);
  assert.equal(r.headers.get('cache-control'),'no-store');
  assert.match(await r.text(),/name="next" value="pos"/);
 }
}
assert.equal((await get('pos',false)).status,401);
console.log('PASS POS page login for missing or expired cookies, API remains 401');
