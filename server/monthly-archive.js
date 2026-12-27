import { createHash } from 'node:crypto';
import { createMonthlyWorkbook } from './monthly-xlsx.js';
const H7=7*3600000;
export function monthPolicy(now=new Date()){
 const local=new Date(+now+H7),year=local.getUTCFullYear(),month=local.getUTCMonth(),day=local.getUTCDate();
 const format=d=>d.toISOString().slice(0,7);
 const current=format(new Date(Date.UTC(year,month,1))),previous=format(new Date(Date.UTC(year,month-1,1)));
 return {current,previous,previousAllowed:day<=7,cutoff:new Date(Date.UTC(year,month,8)-H7)};
}
export function monthBounds(month){
 if(typeof month!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))throw Error('INVALID_MONTH');
 const [y,m]=month.split('-').map(Number);
 return {start:month+'-01',end:new Date(Date.UTC(y,m,1)).toISOString().slice(0,10),expires:new Date(Date.UTC(y,m,8)-H7)};
}
export function availableMonths(now=new Date()){
 const p=monthPolicy(now);return p.previousAllowed?[p.current,p.previous]:[p.current];
}
function allowed(month,now){
 monthBounds(month);
 const p=monthPolicy(now);
 if(month!==p.current&&!(month===p.previous&&p.previousAllowed))throw Error('MONTH_EXPIRED');
 return month===p.current?'current':'archive';
}
async function rowsFor(DB,month,customer){
 const {start,end}=monthBounds(month);
 const sql='SELECT o.customer,o.order_date::text AS day,l.sku,l.name,l.unit,l.unit_price,sum(l.quantity)::text AS quantity,sum(l.amount)::text AS amount FROM qv_private.qv_orders o JOIN qv_private.qv_order_lines l ON l.order_id=o.id WHERE o.status=\'CONFIRMED\' AND o.order_date>=?::date AND o.order_date<?::date'+(customer?' AND o.customer=?':'')+' GROUP BY o.customer,o.order_date,l.sku,l.name,l.unit,l.unit_price ORDER BY o.customer,o.order_date,l.sku,l.unit_price,l.name,l.unit';
 return (await DB.prepare(sql).bind(start,end,...(customer?[customer]:[])).run()).rows;
}
function hash(rows){return createHash('sha256').update(JSON.stringify(rows)).digest('hex')}
async function archiveOne(DB,customer,month,rows){
 const b=monthBounds(month),source=hash(rows);
 const current=await DB.prepare('SELECT source_hash,file_bytes FROM qv_private.qv_monthly_exports WHERE customer=? AND month_start=?::date AND expires_at>clock_timestamp()').bind(customer,b.start).first();
 if(current?.source_hash===source)return {bytes:current.file_bytes,changed:false};
 const bytes=createMonthlyWorkbook(rows,'KH-'+customer);
 const result=await DB.prepare('INSERT INTO qv_private.qv_monthly_exports AS a(customer,month_start,expires_at,file_bytes,source_hash) SELECT ?,?::date,?::timestamptz,?,? WHERE clock_timestamp()<?::timestamptz ON CONFLICT(customer,month_start) DO UPDATE SET file_bytes=EXCLUDED.file_bytes,source_hash=EXCLUDED.source_hash,expires_at=EXCLUDED.expires_at,created_at=CURRENT_TIMESTAMP WHERE a.source_hash<>EXCLUDED.source_hash').bind(customer,b.start,b.expires.toISOString(),bytes,source,b.expires.toISOString()).run();
 if(result.rowCount!==1)throw Error('MONTH_EXPIRED');
 return {bytes,changed:true};
}
export async function downloadMonth(DB,customer,month,now=new Date()){
 const kind=allowed(month,now);
 if(kind==='current'){
  const rows=await rowsFor(DB,month,customer);if(!rows.length)throw Error('NO_ORDERS');
  return createMonthlyWorkbook(rows,'KH-'+customer);
 }
 const r=await DB.withMonthlyExportLock(async tx=>{
  const rows=await rowsFor(tx,month,customer);if(!rows.length)throw Error('NO_ORDERS');
  const result=await archiveOne(tx,customer,month,rows);
  return {status:'ok',bytes:result.bytes};
 });
 if(r.status!=='ok')throw Error('ARCHIVE_BUSY');
 return r.bytes;
}
export async function runMonthlyArchive(DB,now=new Date()){
 const p=monthPolicy(now);
 return DB.withMonthlyExportLock(async tx=>{
  const removed=await tx.prepare('DELETE FROM qv_private.qv_monthly_exports WHERE expires_at<=clock_timestamp()').bind().run();
  if(!p.previousAllowed)return {status:'ok',archived:0,changed:0,purged:removed.rowCount};
  const rows=await rowsFor(tx,p.previous),customers=new Map();
  for(const r of rows){if(!customers.has(r.customer))customers.set(r.customer,[]);customers.get(r.customer).push(r)}
  let changed=0;
  for(const [customer,lines] of customers)if((await archiveOne(tx,customer,p.previous,lines)).changed)changed++;
  return {status:'ok',archived:customers.size,changed,purged:removed.rowCount};
 });
}
