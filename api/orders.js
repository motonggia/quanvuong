import {readPos,reason} from '../server/pos/read.js';
import {finance11} from '../server/f11/service.js';
import {batch,statusText} from '../server/business.js';
import {financeView,postEntry} from '../server/finance.js';
import {invoiceLabel} from '../server/invoice-number.js';
import { createHash } from 'node:crypto';
import {invoiceEnabled,customerDeliveryProfile,notifyInvoiceSafely,assertInvoiceReady} from '../server/invoice-service.js';
import {validateInvoiceDelivery} from '../server/invoice-v1_16.js';
import { getEnvironment } from '../server/db.js';
import {notifyOrderSafely,fromGoogleSnapshot} from '../server/telegram.js';
import {googleRpc,orderEnabled,getHistory,getStock,placeGoogle} from '../server/google-data.js';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const fail=(error,status)=>json({error},status);
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
import {deliveryDay,vietnamDay} from '../server/delivery-day.js';
export function validateOrder(body){
 if(!body||typeof body!=='object'||!idPattern.test(body.requestId||'')||!['Tại cửa hàng','Giao tận nơi'].includes(body.receiving)||!Array.isArray(body.lines)||body.lines.length<1||body.lines.length>18)throw Error('INVALID_ORDER');
 const day=deliveryDay(body.requestId);
 if((body.delivery?.day??null)!==day)throw Error('INVALID_DATE');
 const seen=new Set();
 const lines=body.lines.map(l=>{
  if(!l||typeof l.sku!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(l.sku)||seen.has(l.sku)||typeof l.quantity!=='number'||!Number.isInteger(l.quantity*2)||l.quantity<=0||l.quantity>999)throw Error('INVALID_ORDER');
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
 const u=new URL(request.url);
 const page=request.method==='GET'&&(u.pathname==='/pos'||u.searchParams.get('action')==='pos-page');
 const action=page?'pos':u.searchParams.get('action')||'catalog';
 async function unauthorized(){
  if(!page)return fail('Vui lòng đăng nhập.',401);
  // Verify the same deployed asset before asking the owner to sign in.
  try{await import('../server/pos/template.js')}
  catch(error){
   console.error('QV_POS_TEMPLATE_ERROR',error.code||error.name);
   return new Response('Không tải được giao diện POS. Vui lòng thử lại sau.',{status:503,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}});
  }
  const {login}=await import('../server/portal.js');
  return login('',200,false,true);
 }
 if(!['GET','POST'].includes(request.method))return fail('Phương thức không hợp lệ.',405);
 if(request.method==='POST'&&(request.headers.get('origin')!==u.origin))return fail('Yêu cầu không hợp lệ.',403);
 if(request.method==='GET'&&action==='menu'){
  try{
   const env=await loadEnv();
   if(!env)return fail('Chưa có thực đơn.',503);
   const items=await (env.googleRpc||googleRpc)({op:'catalog'});
   return json({items:items.filter(i=>i.menu).map(({menu,name,price})=>({menu,name,price}))});
  }catch{return fail('Chưa tải được thực đơn.',503)}
 }
 if(!(request.headers.get('cookie')||'').includes('qv_session='))return unauthorized();
 try{
  const env=await loadEnv();if(!env)return fail('Chưa kết nối được cơ sở dữ liệu.',503);
  const DB=env.DB,user=action==='pos'?await readPos('session',()=>session(request,DB)):await session(request,DB);if(!user)return unauthorized();
   const rpc=env.googleRpc||googleRpc;
   if(action==='pos'){
    const {pos}=await import('../server/pos/live.js');
    return await pos(request,user,rpc,order=>Promise.all([
     order.waitQR?null:notifyOrderSafely({...order,orderCode:invoiceLabel(order.invoiceCode,order.invoicePrefix)},async id=>fromGoogleSnapshot(await rpc({op:'snapshot'}),id)),
     notifyInvoiceSafely(order.id,{rpc})
    ]));
   }
   if(process.env.QV_FINANCE11==='true'&&['finance','audit','operations'].includes(action)&&(!process.env.QV_FINANCE11_OWNER||user.username!==process.env.QV_FINANCE11_OWNER))return fail('Không có quyền.',403);
   if(action==='vouchers'||action==='voucher'||action==='slip-resend'){
    if(user.role!=='admin'||!process.env.QV_FINANCE11_OWNER||user.username!==process.env.QV_FINANCE11_OWNER)return fail('Không có quyền.',403);
    if(action==='slip-resend'){
     if(request.method!=='POST'||request.headers.get('x-qv-confirm')!=='1')return fail('Chưa xác nhận.',403);
     const id=u.searchParams.get('id');
     if(!idPattern.test(id||''))return fail('Mã không hợp lệ.',400);
     const {resendSlip}=await import('../server/slip-jobs.js');
     return json({status:await resendSlip(rpc,id,process.env)});
    }
    if(request.method!=='GET')return fail('Chỉ được xem.',405);
    if(action==='vouchers')return json(await rpc({op:'voucher_list'}));
    const id=u.searchParams.get('id');
    if(!idPattern.test(id||''))return fail('Mã không hợp lệ.',400);
    const file=await rpc({op:'voucher_get',id});
    if(!['webp','jpeg','png'].includes(file.format))return fail('Ảnh không hợp lệ.',409);
    return new Response(Buffer.from(file.data,'base64'),{headers:{
     'cache-control':'private, no-store','content-type':'image/'+file.format,'x-content-type-options':'nosniff',
     'content-disposition':(u.searchParams.get('download')==='1'?'attachment':'inline')+'; filename="QV-'+id+'.'+file.format+'"'
    }});
   }
   if(action==='finance11'){
    if(process.env.QV_FINANCE11!=='true')return fail('Chưa bật Finance V1.1.',404);
    if(user.role!=='admin')return fail('Không có quyền.',403);
    const write=request.method==='POST';
    if(write&&request.headers.get('x-qv-confirm')!=='1')return fail('Chưa xác nhận.',400);
    try{
     const raw=write?await request.text():'';
     if(raw.length>16000)return fail('Phiếu quá lớn.',413);
     const owner=!!process.env.QV_FINANCE11_OWNER&&user.username===process.env.QV_FINANCE11_OWNER;
     return json(await finance11(rpc,{id:'web:'+user.username,owner},'portal',write?JSON.parse(raw):Object.fromEntries(u.searchParams),write));
    }catch(e){
     const code=/^[A-Z_]{3,40}$/.test(e.message)?e.message:'INVALID_REQUEST';
     return fail(code,code==='FORBIDDEN'?403:409);
    }
   }
   if(action==='operations'||action==='batch'||action==='lots'){
    if(action==='lots'&&user.role==='admin'&&request.method==='POST')return json(await rpc({op:'batch_lots',sku:(await request.json()).sku}));
    if(user.role!=='admin')return fail('Không có quyền truy cập.',403);
    if(action==='operations'&&request.method==='GET')return json({text:statusText(await rpc({op:'ops_status'}))});
    if(action!=='batch'||request.method!=='POST')return fail('Phương thức không hợp lệ.',405);
    const input=await request.json();
    if(!input||input.confirmed===true&&request.headers.get('x-qv-confirm')!=='1')return fail('Chưa xác nhận.',400);
    try{return json(await batch(rpc,user.username,'portal',input))}
    catch(e){return fail(e.message==='BATCH_STOCK'?'Thiếu tồn hoặc chưa kiểm kê.':e.message==='STOCK_CHANGED'?'Tồn kho đã thay đổi. Xem lại.':'Kiểm tra định lượng và nhật ký trước khi thử lại.',409)}
   }
   if(['finance','audit'].includes(action)){
    if(user.role!=='admin')return fail('Không có quyền truy cập.',403);
    if(action==='audit')return request.method==='GET'?json(await rpc({op:'audit_list',offset:Math.max(0,parseInt(u.searchParams.get('offset'),10)||0)})):fail('Chỉ đọc.',405);
    if(request.method==='GET')return json(financeView(await rpc({op:'finance'})));
    if(request.headers.get('x-qv-confirm')!=='1')return fail('Chưa xác nhận.',400);
    try{
     const raw=await request.text();
     if(raw.length>2048)return fail('Dữ liệu quá dài.',413);
     const entry=JSON.parse(raw);
     if(!idPattern.test(entry?.id||'')||entry.confirmed!==true)return fail('Phiếu không hợp lệ.',400);
     return json(await postEntry(rpc,user.username,'portal',entry));
    }catch(err){
     if(err.message==='BANK_CONFLICT')return fail('Mã ngân hàng sai hoặc đã ghi sổ.',409);
     if(['REQUEST_CONFLICT','BALANCE_CHANGED'].includes(err.message))return fail('Số dư đã đổi hoặc số tiền vượt mức. Tải lại trang.',409);
     if(err.message==='INVALID_ENTRY')return fail('Kiểm tra thông tin phiếu.',400);
     return fail('Chưa xác minh được. Hãy tải lại sổ trước khi ghi tiếp.',503);
    }
   }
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
   if(request.method==='GET'&&action==='history'){const customer=user.role==='admin'?null:user.username,orders=getHistory(await rpc({op:'snapshot'}),customer??undefined);if(invoiceEnabled()){const list=await rpc({op:'invoice_list',customer}),by=new Map(list.map(v=>[v.id,v]));for(const o of orders){const v=by.get(o.id);if(v){o.orderCode=o.invoiceCode=invoiceLabel(v.code,v.invoicePrefix);if(user.role==='admin')o.invoiceDelivery=v.states}}}return json({orders,invoiceEnabled:invoiceEnabled()})}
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
     if(body.delivery?.day&&body.delivery.day<vietnamDay()){
      body.lookupOnly=true;
     }
     const order=await placeGoogle(user.username,body,rpc);
     if(order?.missing&&body.delivery?.day)return fail('Ngày giao nhận đã qua. Vui lòng chọn lại ngày.',400);
     if(order?.missing)return fail('Vui lòng điền thông tin nhận hàng và giờ giao trước khi đặt đơn mới.',400);
     if(!order?.id)throw Error('ORDER_RESULT');
     if(active&&body.delivery&&!order.invoiceCode)throw Error('INVOICE_BRIDGE_NOT_READY');
     if(order.invoiceCode)order.orderCode=invoiceLabel(order.invoiceCode,order.invoicePrefix);
     else try{order.orderCode=getHistory(await rpc({op:'snapshot'})).find(o=>o.id===order.id)?.orderCode}catch{console.warn('QV_ORDER_CODE_UNAVAILABLE')}
     const [textDelivery,photoDelivery]=await Promise.all([order.waitQR?null:notifyOrderSafely(order,async id=>fromGoogleSnapshot(await rpc({op:'snapshot'}),id)),order.invoiceCode?notifyInvoiceSafely(order.id,{rpc}):Promise.resolve(null)]);
     return json({success:true,order:order.invoiceCode?{...order,invoiceCode:order.orderCode}:order,sheetSync:'ok',...(photoDelivery?{invoiceDelivery:photoDelivery.status}:{})},order.duplicate?200:201)
    }
    catch(e){const errors={INVALID_INVOICE:['Thông tin nhận hàng không hợp lệ.',400],INVALID_ORDER:['Mặt hàng hoặc số lượng không hợp lệ.',400],REQUEST_CONFLICT:['Mã yêu cầu đã dùng cho đơn khác.',409],ORDERS_DISABLED:['Hệ thống chưa mở nhận đơn.',503],PRODUCT_UNAVAILABLE:['Mặt hàng hiện chưa mở bán.',409],STOCK_UNAVAILABLE:['Chưa cấu hình kho mặt hàng.',503],BUSY:['Hệ thống đang xử lý đơn khác. Vui lòng thử lại.',503]};
    if(Object.hasOwn(errors,e.message))return fail(...errors[e.message]);throw e;}
   }
   return fail('Không tìm thấy chức năng.',404);
 }catch(e){
  if(action==='pos'){
   console.error('QV_POS_FAILURE',reason(e),String(e.stack||'').split('\n').slice(1).join(' ').match(/(?:live|orders|db|google-data|ledger|template|kitchen-status)\.js:\d+:\d+/)?.[0]||'unknown');
   if(page)return new Response('<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QUÁN VUÔNG · POS</title><main style="font:18px system-ui;margin:12vh auto;max-width:420px;padding:20px"><h2>QUÁN VUÔNG · POS</h2><p>Chưa tải được dữ liệu bán hàng.</p><a href="/pos">Tải lại POS</a></main></html>',{status:503,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}});
  }
  console.error('QV_ORDER_API_ERROR',String(e?.code||e?.name||'unknown').slice(0,40));return fail('Hệ thống chưa sẵn sàng. Vui lòng thử lại.',503);}
}
export async function GET(request){return handleOrders(request);}
export async function POST(request){return handleOrders(request);}
