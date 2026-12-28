import {invoiceNumber} from '../server/invoice-number.js';
import { createHash } from 'node:crypto';
import {invoiceEnabled,customerDeliveryProfile,notifyInvoiceSafely,assertInvoiceReady} from '../server/invoice-service.js';
import {validateInvoiceDelivery} from '../server/invoice-v1_16.js';
import { getEnvironment } from '../server/db.js';
import { syncOrdersSafely } from '../server/order-sheet-sync.js';
import {notifyOrderSafely,fromGoogleSnapshot,fromDatabase} from '../server/telegram.js';
import {googleEnabled,googleRpc,orderEnabled,getHistory,getStock,placeGoogle} from '../server/google-data.js';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const fail=(error,status)=>json({error},status);
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validateOrder(body){
 if(!body||typeof body!=='object'||!idPattern.test(body.requestId||'')||!['Tại cửa hàng','Giao tận nơi'].includes(body.receiving)||!Array.isArray(body.lines)||body.lines.length<1||body.lines.length>18)throw Error('INVALID_ORDER');
 const seen=new Set();
 const lines=body.lines.map(l=>{
  if(!l||typeof l.sku!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(l.sku)||seen.has(l.sku)||!Number.isInteger(l.quantity)||l.quantity<1||l.quantity>999)throw Error('INVALID_ORDER');
  seen.add(l.sku);return {sku:l.sku,quantity:l.quantity};
 });
 return {requestId:body.requestId,receiving:body.receiving,lines,...(body.delivery!==undefined?{delivery:validateInvoiceDelivery(body.delivery)}:{})};
}
async function session(request,DB){
 const token=(request.headers.get('cookie')||'').match(/(?:^|;\s*)qv_session=([a-f0-9]{64})(?:;|$)/)?.[1];
 if(!token)return null;
 const hash=createHash('sha256').update(token).digest('hex');
 return DB.prepare('SELECT a.username,a.role FROM sessions s JOIN accounts a ON a.username=s.username WHERE s.token_hash=? AND s.expires_at>? AND a.active=1').bind(hash,Date.now()).first();
}
export async function handleOrders(request,loadEnv=getEnvironment){
 const u=new URL(request.url),action=u.searchParams.get('action')||'catalog';
 if(!['GET','POST'].includes(request.method))return fail('Phương thức không hợp lệ.',405);
 if(request.method==='POST'&&(request.headers.get('origin')!==u.origin))return fail('Yêu cầu không hợp lệ.',403);
 if(request.method==='GET'&&action==='menu'){
  try{
   const env=await loadEnv();
   if(!googleEnabled(env))return fail('Chưa có thực đơn.',503);
   const items=await (env.googleRpc||googleRpc)({op:'catalog'});
   return json({items:items.filter(i=>i.menu).map(({menu,name,price})=>({menu,name,price}))});
  }catch{return fail('Chưa tải được thực đơn.',503)}
 }
 if(!(request.headers.get('cookie')||'').includes('qv_session='))return fail('Vui lòng đăng nhập.',401);
 try{
  const env=await loadEnv();if(!env)return fail('Chưa kết nối được cơ sở dữ liệu.',503);
  const DB=env.DB,user=await session(request,DB);if(!user)return fail('Vui lòng đăng nhập.',401);
  if(googleEnabled(env)){
   const rpc=env.googleRpc||googleRpc;
   if(action==='master'){
    if(user.role!=='admin')return fail('Không có quyền truy cập.',403);
    if(request.method==='GET')return json(await rpc({op:'master'}));
    try{
     const raw=await request.text();
     if(raw.length>50000)return fail('Dữ liệu quá lớn.',413);
     const {version,data,reason}=JSON.parse(raw);
     return json(await rpc({op:'save_master',actor:user.username,version,data,reason}));
    }catch(e){
     if(e.message==='VERSION_CONFLICT')return fail('Dữ liệu đã thay đổi. Tải lại trang.',409);
     if(e.message==='ITEM_USED')return fail('Mặt hàng đã giao dịch. Hãy ngừng bán.',409);
     return fail('Không lưu được. Kiểm tra dữ liệu và kết nối.',400);
    }
   }
   if(request.method==='GET'&&action==='catalog'){const active=invoiceEnabled();return json({products:await rpc({op:"catalog"}),enabled:orderEnabled(),invoiceEnabled:active,...(active?{profile:await customerDeliveryProfile(DB,user)}:{})})}
   if(request.method==='GET'&&action==='history'){const customer=user.role==='admin'?null:user.username,orders=getHistory(await rpc({op:'snapshot'}),customer??undefined);if(invoiceEnabled()){const list=await rpc({op:'invoice_list',customer}),by=new Map(list.map(v=>[v.id,v]));for(const o of orders){const v=by.get(o.id);if(v){o.orderCode=o.invoiceCode=invoiceNumber(v.code);if(user.role==='admin')o.invoiceDelivery=v.states}}}return json({orders,invoiceEnabled:invoiceEnabled()})}
   if(request.method==='GET'&&action==='stock'){
    if(user.role!=='admin')return fail('Không có quyền truy cập.',403);
    return json({stock:getStock(await rpc({op:'snapshot'}))});
   }
   if(request.method==='POST'&&action==='sync'){
    if(user.role!=='admin')return fail('Không có quyền truy cập.',403);
    await rpc({op:'probe'});return json({sheetSync:{status:'ok',synced:0}});
   }
   if(request.method==='POST'&&action==='place'){
    if(user.role!=='customer')return fail('Chỉ tài khoản khách hàng được đặt hàng.',403);
    if(Number(request.headers.get('content-length')||0)>4096)return fail('Yêu cầu quá dài.',413);
    let body;try{const raw=await request.text();if(Buffer.byteLength(raw)>4096)return fail('Yêu cầu quá dài.',413);body=validateOrder(JSON.parse(raw));}catch{return fail('Mặt hàng hoặc số lượng không hợp lệ.',400);}
    try{
     const active=invoiceEnabled();
     if(active){assertInvoiceReady();if(!body.delivery)body.lookupOnly=true}else delete body.delivery;
     const order=await placeGoogle(user.username,body,rpc);
     if(order?.missing)return fail('Vui lòng điền thông tin nhận hàng và giờ giao trước khi đặt đơn mới.',400);
     if(!order?.id)throw Error('ORDER_RESULT');
     if(active&&body.delivery&&!order.invoiceCode)throw Error('INVOICE_BRIDGE_NOT_READY');
     if(order.invoiceCode)order.orderCode=invoiceNumber(order.invoiceCode);
     else try{order.orderCode=getHistory(await rpc({op:'snapshot'})).find(o=>o.id===order.id)?.orderCode}catch{console.warn('QV_ORDER_CODE_UNAVAILABLE')}
     const [textDelivery,photoDelivery]=await Promise.all([notifyOrderSafely(order,async id=>fromGoogleSnapshot(await rpc({op:'snapshot'}),id)),order.invoiceCode?notifyInvoiceSafely(order.id,{rpc}):Promise.resolve(null)]);
     return json({success:true,order:order.invoiceCode?{...order,invoiceCode:order.orderCode}:order,sheetSync:'ok',...(photoDelivery?{invoiceDelivery:photoDelivery.status}:{})},order.duplicate?200:201)
    }
    catch(e){const errors={INVALID_INVOICE:['Thông tin nhận hàng không hợp lệ.',400],INVALID_ORDER:['Mặt hàng hoặc số lượng không hợp lệ.',400],REQUEST_CONFLICT:['Mã yêu cầu đã dùng cho đơn khác.',409],ORDERS_DISABLED:['Hệ thống chưa mở nhận đơn.',503],PRODUCT_UNAVAILABLE:['Mặt hàng hiện chưa mở bán.',409],STOCK_UNAVAILABLE:['Chưa cấu hình kho mặt hàng.',503],BUSY:['Hệ thống đang xử lý đơn khác. Vui lòng thử lại.',503]};
    if(Object.hasOwn(errors,e.message))return fail(...errors[e.message]);throw e;}
   }
   return fail('Không tìm thấy chức năng.',404);
  }
  if(request.method==='GET'&&action==='catalog'){
   const p=(await DB.prepare('SELECT sku,name,unit,price,active FROM qv_private.qv_products WHERE active=true ORDER BY sku').bind().run()).rows;
   const config=await DB.prepare('SELECT enabled FROM qv_private.qv_order_config WHERE singleton=true').bind().first();
   return json({products:p,enabled:config?.enabled===true});
  }
  if(request.method==='GET'&&action==='history'){
   const s='SELECT o.id,o.customer,o.order_date::text AS day,o.ordered_at AS date,o.receiving,o.total::text AS amount,o.status,o.sheet_synced_at IS NOT NULL AS synced,COALESCE(jsonb_agg(jsonb_build_object(\'sku\',l.sku,\'name\',l.name,\'unit\',l.unit,\'qty\',l.quantity,\'price\',l.unit_price) ORDER BY l.sku),\'[]\'::jsonb) AS lines FROM qv_private.qv_orders o JOIN qv_private.qv_order_lines l ON l.order_id=o.id';
   const where=user.role==='admin'?'':' WHERE o.customer=?';
   const result=await DB.prepare(s+where+' GROUP BY o.id ORDER BY o.ordered_at DESC,o.id DESC LIMIT 200').bind(...(user.role==='admin'?[]:[user.username])).run();
   return json({orders:result.rows.map(o=>({...o,amount:Number(o.amount)}))});
  }
  if(request.method==='GET'&&action==='stock'){
   if(user.role!=='admin')return fail('Không có quyền truy cập.',403);
   const r=await DB.prepare('SELECT sku,name,unit,warehouse,opening,movement,opening+movement AS current FROM qv_private.qv_inventory ORDER BY warehouse,sku').bind().run();
   return json({stock:r.rows.map(x=>({...x,opening:x.opening===null?null:Number(x.opening),movement:Number(x.movement),current:x.current===null?null:Number(x.current)}))});
  }
  if(request.method==='POST'&&action==='sync'){
   if(user.role!=='admin')return fail('Không có quyền truy cập.',403);
   return json({sheetSync:await syncOrdersSafely(env)});
  }
  if(request.method==='POST'&&action==='place'){
   if(user.role!=='customer')return fail('Chỉ tài khoản khách hàng được đặt hàng.',403);
   if(Number(request.headers.get('content-length')||0)>4096)return fail('Yêu cầu quá dài.',413);
   let body;try{const raw=await request.text();if(Buffer.byteLength(raw)>4096)return fail('Yêu cầu quá dài.',413);body=validateOrder(JSON.parse(raw));}catch{return fail('Mặt hàng hoặc số lượng không hợp lệ.',400);}
   let r;try{
    r=await DB.prepare('SELECT qv_private.qv_place_order(?,?::uuid,?::jsonb,?) AS result').bind(user.username,body.requestId,JSON.stringify(body.lines),body.receiving).first();
   }catch(e){
    const msg=String(e?.message||'');
    const errors={INVALID_ORDER:['Mặt hàng hoặc số lượng không hợp lệ.',400],CUSTOMER_FORBIDDEN:['Tài khoản không có quyền đặt hàng.',403],REQUEST_CONFLICT:['Mã yêu cầu đã dùng cho đơn khác.',409],ORDERS_DISABLED:['Hệ thống chưa mở nhận đơn.',503],PRODUCT_UNAVAILABLE:['Mặt hàng hiện chưa mở bán.',409],STOCK_UNAVAILABLE:['Chưa cấu hình kho mặt hàng.',503]};
    if(Object.hasOwn(errors,msg))return fail(...errors[msg]);
    throw e;
   }
   if(!r?.result?.id)throw Error('ORDER_RESULT');
   const [sheetSync]=await Promise.all([syncOrdersSafely(env),notifyOrderSafely(r.result,id=>fromDatabase(DB,id))]);
   return json({success:true,order:r.result,sheetSync:sheetSync.status},r.result.duplicate?200:201);
  }
  return fail('Không tìm thấy chức năng.',404);
 }catch(e){console.error('QV_ORDER_API_ERROR',String(e?.code||e?.name||'unknown').slice(0,40));return fail('Hệ thống chưa sẵn sàng. Vui lòng thử lại.',503);}
}
export async function GET(request){return handleOrders(request);}
export async function POST(request){return handleOrders(request);}
