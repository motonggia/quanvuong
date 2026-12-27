import { sheetsRequest } from './google-sheets.js';
const names=['DON_HANG','CHI_TIET_DON_HANG','NHAT_KY_KHO','KHO_THANH_PHAM','KHO_NGUYEN_LIEU'];
const widths=[8,7,8,6,6];
const headers=[
 ['Mã đơn hàng','Thời gian đặt','Ngày đặt','Mã khách hàng','Tổng tiền (VND)','Trạng thái','Ghi chú','Mã yêu cầu chống trùng'],
 ['Mã đơn hàng','Mã sản phẩm','Tên sản phẩm','Đơn vị','Số lượng','Đơn giá (VND)','Thành tiền (VND)'],
 ['Mã giao dịch','Thời gian','Mã chứng từ','Mã sản phẩm','Loại giao dịch','Số lượng thay đổi','Tồn sau giao dịch','Ghi chú'],
 ['Mã sản phẩm','Tên sản phẩm','Đơn vị','Tồn đầu','Tồn hiện tại','Cập nhật lúc'],
 ['Mã nguyên liệu','Tên nguyên liệu','Đơn vị','Tồn đầu','Tồn hiện tại','Cập nhật lúc']
];
const norm=(r,w)=>Array.from({length:w},(_,i)=>r?.[i]??'');
const eq=(a,b,w)=>JSON.stringify(norm(a,w))===JSON.stringify(norm(b,w));
const localTime=x=>new Date(+new Date(x)+7*3600000).toISOString().replace('Z','+07:00');
const range=(name,width)=>"'"+name+"'!A:"+String.fromCharCode(64+width);
const query='/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&'+names.map((n,i)=>'ranges='+encodeURIComponent(range(n,widths[i]))).join('&');
async function read(request){
 const r=await request(query);
 if(r.valueRanges?.length!==names.length)throw Error('SHEET_READ');
 const rows=r.valueRanges.map(v=>v.values||[]);
 for(let i=0;i<names.length;i++)if(!eq(rows[i][0],headers[i],widths[i]))throw Error('HEADER_CONFLICT');
 return rows;
}
function upserts(old,desired,key,tab,w,data,checks){
 const map=new Map();for(let i=1;i<old.length;i++){
  if(!old[i]?.[0])continue;let k=key(old[i]);if(map.has(k))throw Error('DUPLICATE_ROW');map.set(k,i);
 }
 let next=old.length;
 for(const row of desired){
  const k=key(row),found=map.get(k),index=found??next++;
  if(found!==undefined&&!eq(old[index],row,w))throw Error('ROW_CONFLICT');
  if(found===undefined){data.push({range:"'"+tab+"'!A"+(index+1)+":"+String.fromCharCode(64+w)+(index+1),values:[row]});}
  checks.push({tab,index,row,start:0,width:w});
 }
}
export async function syncOrders(DB,{request=sheetsRequest}={}){
 return DB.withCustomerSyncLock(async tx=>{
  const lock=await tx.prepare('SELECT pg_try_advisory_xact_lock(?) AS acquired').bind(815202605).first();
  if(!lock?.acquired)return {status:'pending'};
  const pending=(await tx.prepare('SELECT id,customer,request_id,ordered_at,order_date::text AS day,receiving,total FROM qv_private.qv_orders WHERE sheet_synced_at IS NULL ORDER BY ordered_at,id LIMIT 100').bind().run()).rows;
  if(!pending.length)return {status:'ok',synced:0};
  const lines=(await tx.prepare('SELECT l.order_id,l.sku,l.name,l.unit,l.quantity,l.unit_price,l.amount,l.balance_after FROM qv_private.qv_order_lines l JOIN qv_private.qv_orders o ON o.id=l.order_id WHERE o.id=ANY(?::uuid[]) ORDER BY l.order_id,l.sku').bind(pending.map(o=>o.id)).run()).rows;
  const stock=(await tx.prepare('SELECT sku,name,unit,warehouse,opening,opening+movement AS balance,updated_at FROM qv_private.qv_inventory ORDER BY sku').bind().run()).rows;
  const ordersById=new Map(pending.map(o=>[o.id,o])), old=await read(request),data=[],checks=[];
  const orderRows=pending.map(o=>[o.id,localTime(o.ordered_at),o.day,'KH-'+o.customer,Number(o.total),'Đã xác nhận',o.receiving,o.request_id]);
  const detailRows=lines.map(l=>[l.order_id,l.sku,l.name,l.unit,l.quantity,l.unit_price,Number(l.amount)]);
  const eventRows=lines.map(l=>[l.order_id+':'+l.sku,localTime(ordersById.get(l.order_id).ordered_at),l.order_id,l.sku,'XUẤT ĐƠN',-l.quantity,l.balance_after===null?'':Number(l.balance_after),'']);
  upserts(old[0],orderRows,r=>String(r[0]),names[0],8,data,checks);
  upserts(old[1],detailRows,r=>String(r[0])+':'+String(r[1]),names[1],7,data,checks);
  upserts(old[2],eventRows,r=>String(r[0]),names[2],8,data,checks);
  const touched=new Set(lines.map(l=>l.sku));
  for(const s of stock.filter(x=>touched.has(x.sku))){
   const tab=names.indexOf(s.warehouse);if(tab<3)throw Error('WAREHOUSE_CONFLICT');
   const matches=old[tab].map((v,i)=>v[0]===s.sku?i:-1).filter(i=>i>=1);
   if(matches.length!==1)throw Error('STOCK_ROW_CONFLICT');
   const i=matches[0],r=norm(old[tab][i],6);
   if(r[1]!==s.name||r[2]!==s.unit||r[3]!== (s.opening===null?'':Number(s.opening)))throw Error('STOCK_BASE_CONFLICT');
   const value=[s.balance===null?'':Number(s.balance),localTime(s.updated_at)];
   if(!eq(r.slice(4),value,2))data.push({range:"'"+s.warehouse+"'!E"+(i+1)+":F"+(i+1),values:[value]});
   checks.push({tab:s.warehouse,index:i,row:value,start:4,width:2});
  }
  if(data.length)await request('/values:batchUpdate',{method:'POST',body:JSON.stringify({valueInputOption:'RAW',data})});
  const after=data.length?await read(request):old;
  for(const c of checks)if(!eq(after[names.indexOf(c.tab)][c.index]?.slice(c.start),c.row,c.width))throw Error('VERIFY_FAILED');
  await tx.prepare('UPDATE qv_private.qv_orders SET sheet_synced_at=CURRENT_TIMESTAMP WHERE id=ANY(?::uuid[])').bind(pending.map(o=>o.id)).run();
  const remaining=await tx.prepare('SELECT count(*)::int AS n FROM qv_private.qv_orders WHERE sheet_synced_at IS NULL').bind().first();
  return {status:remaining.n?'pending':'ok',synced:pending.length};
 });
}
export async function syncOrdersSafely(env){
 try{return await (env.syncOrders?env.syncOrders(env.DB):syncOrders(env.DB));}
 catch{console.error('QV_ORDERS_SYNC_PENDING');return {status:'pending'};}
}
