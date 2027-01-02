import {deliveryDay,invoiceClock} from './delivery-day.js';
import {markSlip} from './slip-delivery.js';
import {waitUntil} from '@vercel/functions';
import {changesAssistant,scheduleChat} from './assistant-cache.js';
import {invoiceNumber} from './invoice-number.js';
import {createHmac,createHash} from 'node:crypto';
import {createMonthlyWorkbook} from './monthly-xlsx.js';
import {availableMonths,monthBounds,monthPolicy} from './monthly-archive.js';
export function orderEnabled(){return process.env.QV_ORDERS_ENABLED!=='false'}
export async function googleRpc(payload,{url=process.env.QV_BRIDGE_URL,key=process.env.QV_BRIDGE_SECRET,request=fetch,now=Date.now()}={}){
 if(!url||!key)throw Error('BRIDGE_NOT_CONFIGURED');
 const u=new URL(url);if(u.protocol!=='https:'||u.hostname!=='script.google.com'||!/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u.pathname)||u.username||u.password||u.search||u.hash)throw Error('BRIDGE_URL');
 const slips=request===fetch&&url===process.env.QV_BRIDGE_URL&&process.env.VERCEL_ENV==='production'&&process.env.QV_FINANCE11==='true';
 const event=slips&&['f11_append','tg_book_pair'].includes(payload.op)&&payload.event;
 const issue=event&&['fund','capital','income','expense','purchase','payment','count','bill','receivable','close','accept','remit','adjust','transfer','orderEdit','orderCancel'].includes(event.type);
 if(issue)payload={...payload,event:markSlip(event)};
 const body=JSON.stringify(payload),ts=now,sig=createHmac('sha256',key).update(ts+'.'+body).digest('hex');
 let r=await request(u,{method:'POST',body:JSON.stringify({body,ts,sig}),headers:{'content-type':'application/json'},redirect:'manual',signal:AbortSignal.timeout(55000)});
 if([301,302,303].includes(r.status)){
  const next=new URL(r.headers.get('location')||'',u);if(next.protocol!=='https:'||next.hostname!=='script.googleusercontent.com')throw Error('BRIDGE_REDIRECT');
  r=await request(next,{method:'GET',redirect:'error',signal:AbortSignal.timeout(55000)});
 }
 if(!r.ok)throw Error('BRIDGE_HTTP');let data;try{data=await r.json()}catch{throw Error('BRIDGE_RESPONSE')}
 if(!data?.ok){const m=String(data?.error||'');throw Error(/^[A-Z_]{3,40}$/.test(m)?m:'BRIDGE_RESPONSE')}
 if(request===fetch&&url===process.env.QV_BRIDGE_URL&&changesAssistant(payload))scheduleChat(googleRpc,process.env);
 if(slips&&(issue||payload.op==='comp_commit'||['stock_count','inbound_commit','batch_commit'].includes(payload.op)&&!data.result?.duplicate)){
  try{
   waitUntil(import('./slip-jobs.js').then(async jobs=>{
    const only=issue?event.id:payload.op==='comp_commit'?payload.id:await jobs.enqueueStock(googleRpc,jobs.stockTx(payload));
    await jobs.processSlips(googleRpc,process.env,{only});
   }).catch(()=>console.warn('QV_SLIP_BACKGROUND_FAILED')));
  }catch{console.warn('QV_SLIP_BACKGROUND_UNAVAILABLE')}
 }
 if(payload.op==='invoice_get'&&data.result?.delivery){
  const rows=await googleRpc({op:'snapshot'},{url,key,request});
  const order=assertRows(rows)[0].find(r=>r[0]===payload.id);
  if(!order)throw Error('INVOICE_CONFLICT');
  const day=deliveryDay(order[7]);
  const clock=invoiceClock(data.result.issuedAt,data.result.day);
  if(clock)data.result.invoiceTime=clock;
  if(day)data.result.delivery.day=day;
 }
 return data.result;
}
const assertRows=rows=>{if(!Array.isArray(rows)||rows.length!==5||rows.some(r=>!Array.isArray(r)||!r.length))throw Error('BRIDGE_RESPONSE');return rows};
const dataRows=rows=>rows.slice(1).filter(r=>r[0]!=='');
const num=v=>{if(typeof v!=='number'||!Number.isFinite(v))throw Error('INVALID_NUMBER');return v};
const date=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}/.test(v))throw Error('INVALID_DATE');return v.slice(0,10)};
export function dataView(raw){
 const rows=assertRows(raw),orders=dataRows(rows[0]),details=dataRows(rows[1]),ids=new Map(),lines=new Map();
 for(const o of orders){if(ids.has(o[0])||!String(o[3]).startsWith('KH-'))throw Error('ORDER_CONFLICT');ids.set(o[0],o);}
 for(const l of details){if(!ids.has(l[0]))throw Error('ORPHAN_LINE');if(!lines.has(l[0]))lines.set(l[0],[]);const ls=lines.get(l[0]);if(ls.some(x=>x.sku===l[1]))throw Error('DUPLICATE_ROW');
 const qty=num(l[4]),price=num(l[5]),amount=num(l[6]);if(!Number.isSafeInteger(qty*2)||qty<=0||!Number.isSafeInteger(amount)||!Number.isSafeInteger(price)||qty*price!==amount)throw Error('INVALID_LINE_TOTAL');
 ls.push({sku:l[1],name:l[2],unit:l[3],qty,price,amount});}
 // Number legacy orders in ledger order, before customer filtering or pagination.
 const daily=new Map();
 return orders.map(o=>{
  const day=date(o[2]),sequence=(daily.get(day)||0)+1;
  daily.set(day,sequence);
  const orderCode=invoiceNumber('QV'+day.replaceAll('-','')+'-'+String(sequence).padStart(3,'0'));
  const ls=lines.get(o[0]);if(!ls?.length||ls.reduce((a,b)=>a+b.amount,0)!==num(o[4]))throw Error('ORDER_TOTAL_CONFLICT');
  return {id:o[0],...(deliveryDay(o[7])?{deliveryDay:deliveryDay(o[7])}:{}),orderCode,customer:String(o[3]).slice(3),day,date:o[1],receiving:o[6],amount:o[4],status:o[5]==='Đã xác nhận'?'CONFIRMED':String(o[5]),synced:true,lines:ls};
 });
}
export function confirmedOrder(raw,id,customer){
 return dataView(raw).find(o=>o.id===id&&o.status==='CONFIRMED'&&(customer===null||customer===o.customer))||null;
}
export function getHistory(raw,customer){return dataView(raw).filter(x=>customer===undefined||x.customer===customer).sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.id).localeCompare(String(a.id))).slice(0,200)}
export function getStock(raw){
 const rows=assertRows(raw),events=dataRows(rows[2]),seen=new Set(),stock=[];
 for(let i=3;i<5;i++)for(const r of dataRows(rows[i])){
  if(seen.has(r[0]))throw Error('DUPLICATE_ROW');seen.add(r[0]);
  const opening=r[3]===''?null:num(r[3]),current=r[4]===''?null:num(r[4]);
  const movement=opening===null||current===null?events.filter(e=>e[3]===r[0]).reduce((a,b)=>a+num(b[5]),0):Math.round((current-opening)*1000)/1000;
  stock.push({sku:r[0],name:r[1],unit:r[2],warehouse:i===3?'KHO_THANH_PHAM':'KHO_NGUYEN_LIEU',opening,current,movement});
 }
 return stock.sort((a,b)=>a.warehouse.localeCompare(b.warehouse)||a.sku.localeCompare(b.sku));
}
export function monthRows(raw,month,customer){
 const bounds=monthBounds(month),map=new Map();
 for(const o of dataView(raw))if(o.status==='CONFIRMED'&&o.day>=bounds.start&&o.day<bounds.end&&(customer===undefined||o.customer===customer)){
  for(const l of o.lines){const k=JSON.stringify([o.customer,o.day,l.sku,l.name,l.unit,l.price]);let a=map.get(k);if(!a){a={customer:o.customer,day:o.day,sku:l.sku,name:l.name,unit:l.unit,unit_price:l.price,quantity:0,amount:0};map.set(k,a)}a.quantity+=l.qty;a.amount+=l.amount;}
 }
 return [...map.values()].sort((a,b)=>a.customer.localeCompare(b.customer)||a.day.localeCompare(b.day)||a.sku.localeCompare(b.sku)||a.unit_price-b.unit_price||a.name.localeCompare(b.name));
}
export async function placeGoogle(user,body,rpc=googleRpc){
 if(!orderEnabled())throw Error('ORDERS_DISABLED');
 const lines=body.lines.map(({sku,quantity})=>({sku,quantity}));
 return rpc({op:'place',customer:user,requestId:body.requestId,receiving:body.receiving,lines,...(body.delivery?{invoice:body.delivery,waitQR:true}:{}),...(body.lookupOnly?{lookupOnly:true}:{})});
}
async function saveMonth(rpc,customer,month,rows){
 const hash=createHash('sha256').update(JSON.stringify(rows)).digest('hex'),bytes=createMonthlyWorkbook(rows,'KH-'+customer);
 const r=await rpc({op:'put',customer,month,hash,base64:bytes.toString('base64')});
 return {bytes,changed:r?.changed===true};
}
export async function downloadGoogleMonth(customer,month,now=new Date(),rpc=googleRpc){
 monthBounds(month);if(!availableMonths(now).includes(month))throw Error('MONTH_EXPIRED');
 const rows=monthRows(await rpc({op:'snapshot'}),month,customer);if(!rows.length)throw Error('NO_ORDERS');
 if(month===monthPolicy(now).current)return createMonthlyWorkbook(rows,'KH-'+customer);
 return (await saveMonth(rpc,customer,month,rows)).bytes;
}
export async function runGoogleArchive(now=new Date(),rpc=googleRpc){
 const p=monthPolicy(now),{purged}=await rpc({op:'purge'});
 if(!p.previousAllowed)return {status:'ok',archived:0,changed:0,purged};
 const rows=monthRows(await rpc({op:'snapshot'}),p.previous),by=new Map();for(const l of rows){if(!by.has(l.customer))by.set(l.customer,[]);by.get(l.customer).push(l)}
 let changed=0;for(const [customer,ls] of by)if((await saveMonth(rpc,customer,p.previous,ls)).changed)changed++;
 return {status:'ok',archived:by.size,changed,purged};
}
