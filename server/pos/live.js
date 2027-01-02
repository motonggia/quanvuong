import {readPos} from './read.js';
import {kitchenStatus} from '../kitchen-status.js';
import {collectionBank} from '../invoice-routing.js';
import {route,incomePayment} from '../income-switch.js';
import {createInvoicePayment} from '../invoice-payment.js';
import {invoiceLabel} from '../invoice-number.js';
import {project} from '../f11/ledger.js';
import {vietnamDay} from '../delivery-day.js';

export async function pos(request,user,rpc,notify,env=process.env){
 const headers={'cache-control':'private, no-store','x-frame-options':'DENY','referrer-policy':'no-referrer'};
 const json=(data,status=200)=>Response.json(data,{status,headers});
 const cfg=JSON.parse(env.QV_POS_CONFIG||'null');
 const ownerOnly=cfg?.ownerOnly===true;
 const allowed=ownerOnly
  ? user.role==='admin'&&!!env.QV_FINANCE11_OWNER&&user.username===env.QV_FINANCE11_OWNER
  : cfg?.branch&&cfg.operators?.some(u=>u.username===user.username&&u.role===user.role);
 if(!allowed)return json({error:'Chưa cấp quyền POS tại điểm bán.'},403);
 const current=ownerOnly&&cfg.branchSource==='stock';
 const branch=current?(await readPos('master',()=>rpc({op:'master'}))).data.branch:cfg.branch;
 if(!branch)return json({error:'Thiếu điểm bán.'},409);
 if(current&&request.method==='POST'&&request.headers.get('x-qv-branch')!==encodeURIComponent(branch))
  return json({error:'Điểm bán đã thay đổi. Kiểm tra lại đơn.'},409);
 const bank=route(env),day=vietnamDay();
 if(!bank||env.QV_FINANCE11!=='true'||env.QV_INVOICE_ENABLED!=='true'||env.QV_ORDERS_ENABLED==='false'||
    !(env.QV_MONA_INCOME_KEY?.length>=32)||!/^0\d{9}$/.test(cfg.phone))
  return json({error:'Chưa đủ cấu hình thu tiền.'},503);
 const tables=cfg.tables||[];

 const address=cfg.address?.trim();
 if(!address||address.length>104)return json({error:'Thiếu địa chỉ hợp lệ.'},503);
 let db=await readPos('f11_read',()=>rpc({op:'f11_read'}));
 const fund=db.journal.find(f=>f.id===bank.id&&f.type==='fund'&&f.kind==='bank'&&f.last4===bank.account.slice(-4));
 if(!fund||!db.branches.some(b=>b.id===fund.branch&&b.active)||fund.branch!==branch&&env.QV_MONA_SHARED_ACB!=='true')
  return json({error:'Chưa cấu hình quỹ ACB dùng chung.'},409);
 const url=new URL(request.url);
 let id=url.searchParams.get('id');
 if(request.method==='POST'){
  if(request.headers.get('origin')!==url.origin||request.headers.get('x-qv-confirm')!=='kitchen')return json({},403);
  const {requestId,service,lines,total,version,day:date}=await request.json();
  const label=service==='takeaway'?'Mang về':tables.find(t=>t.id===service)?.label;
  if(!label||!Number.isSafeInteger(total)||total<=0||!Array.isArray(lines)||!lines.length||lines.length>18||
   !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(requestId))return json({},400);
  let result;
  try{result=await rpc({op:'pos_kitchen',waitQR:true,fundId:bank.id,actor:user.username,branch,service:label,phone:cfg.phone,address,
   requestId,total,version,day:date,lines:lines.map(({sku,quantity})=>({sku,quantity}))})}
  catch(error){
   if(['POS_STALE','POS_TOTAL','PRODUCT_UNAVAILABLE','INVALID_ORDER','DAY_CLOSED'].includes(error.message))
    return json({rejected:true},409);
   throw error;
  }
  id=result.id;
  if(!id||!result.invoiceCode)throw Error('POS_RESULT');
  if(!result.duplicate)await notify(result);
  db=await readPos('f11_read',()=>rpc({op:'f11_read'}));
 }
 const sales=project(db,branch).obligations.filter(o=>o.type==='sale'&&o.pos);
 const info=o=>({id:o.id,day:o.day,branch,service:o.pos.service,items:o.pos.items,amount:o.amount,
  code:invoiceLabel(o.code,o.pos.display.invoicePrefix),payment:o.excess?'Kiểm tra thu dư':o.due===0?'Đã thanh toán':o.paid?'Thu một phần':'Chờ thanh toán',delivery:o.kitchen==='waiting'?'Chờ thanh toán':o.kitchen==='released'?(env.TELEGRAM_KITCHEN_CHAT_ID?'Đã trừ kho · '+kitchenStatus(db.journal,o.id):'Đã trừ kho'):'Đã chuyển chế biến'});
 if(id){
  const sale=sales.find(o=>o.id===id);
  if(!sale)return json({},404);
  const order=info(sale);
  if(sale.due===sale.amount&&sale.day===day&&url.searchParams.get('status')!=='1'){
   if(sale.pos.fundId!==fund.id)throw Error('POS_FUND_CHANGED');
   const dest=collectionBank(sale.id,bank);
   const qr=await createInvoicePayment(sale.code,sale.amount,incomePayment(dest));
   if(qr.account!==dest.account)throw Error('POS_ACCOUNT');
   Object.assign(order,{qr:qr.qrDataUri,memo:qr.memo});
  }
  return json(order);
 }
 const menu=await readPos('pos_menu',()=>rpc({op:'pos_menu',branch}));
 const model={...menu,operator:user.username,branchId:branch,day,tables,labels:{},live:true,orders:sales.filter(o=>o.day===day).map(info).reverse()};
 const {template}=await import('./template.js');
 const html=template.replace('Mẫu thử · Không ghi sổ','POS · ACB')
  .replace('/*MODEL*/null',()=>JSON.stringify(model).replaceAll('<','\\u003c'));
 return new Response(html,{headers:{...headers,'content-type':'text/html; charset=utf-8'}});
}
