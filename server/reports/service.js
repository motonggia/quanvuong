import {getStock,dataView} from '../google-data.js';
import {metrics} from './metrics.js';
import {render} from './templates.js';
import {catalog} from './catalog.js';
import {configOf} from './config.js';
import {money,unknown} from './format.js';
export const menu=Object.values(catalog).map(({code,name,approved})=>[code,code+' · '+name+(approved?'':' (nháp)')]);
const date=t=>new Date(t+25200000).toISOString().slice(0,10);
const qty=(n,u)=>n==null?unknown:String(n).replace('.',',')+(u==='kg'?'':' ')+u;
export function inventory(stock){
 const m={};
 const display=x=>(x.current==null?'⚪ ':x.current<=0?'🔴 ':'▪ ')+(x.shortName||x.name)+': '+qty(x.current,x.unit);
 if(stock.length){
  m.inventory=stock.map(display);
  m.finished=stock.filter(x=>x.warehouse==='KHO_THANH_PHAM').map(display);
  m.raw=stock.filter(x=>x.warehouse==='KHO_NGUYEN_LIEU').map(display);
  m.items=String(stock.length);
  m.zero=stock.filter(x=>x.current===0).length;
  m.negative=stock.filter(x=>x.current<0).length;
  m.missing=String(stock.filter(x=>x.current==null).length);
  m.stockWarnings=stock.filter(x=>x.current==null||x.current<=0).map(display);
 }
 return m;
}
export function operations(rows,at,items){
 const names=items&&new Map(items.map(i=>[i.sku,i]));
 const stock=getStock(rows).filter(x=>!names||names.has(x.sku)).map(x=>({...x,...names?.get(x.sku)}));
 const m=inventory(stock),day=date(at);
 const orders=dataView(rows).filter(x=>x.day===day);
 m.orders=String(orders.length);
 const confirmed=orders.filter(o=>o.status==='CONFIRMED');
 m.confirmed=String(confirmed.length);
 m.cancelled=orders.filter(o=>o.status==='Đã hủy').length;
 const moves=rows[2].slice(1).filter(r=>r[0]&&Number.isFinite(Date.parse(r[1]))&&date(Date.parse(r[1]))===day);
 function group(lines){
  const sums=new Map();
  for(const [sku,n] of lines){
   if(!Number.isSafeInteger(Math.round(n*1000))||!Number.isFinite(n))throw Error('INVALID_QUANTITY');
   sums.set(sku,(sums.get(sku)||0)+Math.round(n*1000));
  }
  return [...sums].map(([sku,n])=>{
   const x=stock.find(i=>i.sku===sku);
   return x?'▪ '+x.name+': '+qty(n/1000,x.unit):'⚪ '+sku+': '+unknown;
  });
 }
 for(const [key,types] of [['in',['NHẬP KHO','NHẬP SẢN XUẤT']],['out',['XUẤT ĐƠN','XUẤT BÙ','XUẤT SẢN XUẤT','XUẤT NGUYÊN LIỆU']]]){
  const events=moves.filter(r=>types.includes(r[4]));
  m[key+'Count']=String(new Set(events.map(r=>r[2])).size);
  m[key+'puts']=group(events.map(r=>[r[3],Math.abs(r[5])]));
 }
 m.actual=group(moves.filter(r=>r[4]==='NHẬP SẢN XUẤT').map(r=>[r[3],r[5]]));
 const lines=confirmed.flatMap(o=>o.lines);
 m.products=[...new Set(lines.map(x=>x.sku))].map(sku=>{
  const items=lines.filter(x=>x.sku===sku);
  return '▪ '+items[0].name+': '+money(items.reduce((s,x)=>s+x.amount,0));
 });
 if(orders.length===confirmed.length){
  m.unconfirmed='0';
  m.orderValue=orders.reduce((s,o)=>s+o.amount,0);
  if(orders.length&&m.orderValue%orders.length===0)m.average=m.orderValue/orders.length;
 }
 return m;
}
export async function preview(rpc,db,user,code,now,analyze){
 if(!user?.owner)throw Error('FORBIDDEN');
 if(!Object.hasOwn(catalog,code))throw Error('UNKNOWN_REPORT');
 const m=metrics(db,now);
 if(['BC01','BC02','BC03','BC04','BC05','BC06','BC07','BC08','BC15'].includes(code)){
  const {rows,items}=await rpc({op:'stock'});
  const extra=operations(rows,now,items);
  if(extra.orderValue!==m.sales)delete extra.products;
  Object.assign(m,extra);
 }
 if(analyze)m.analysis=await analyze(m);
 let text=render(code,m,now,configOf(db).thresholds);
 if(['BC01','BC02','BC03'].includes(code)){
  const {receipts}=await import('./receipts.js');
  const summary=receipts(db,now);
  text=text.replace(/(?=■ \d+ \| (?:CẢNH BÁO|PHÂN TÍCH AI) ■)/,()=>summary.text+'\n\n');
  return {code,approved:catalog[code].approved,text};
 }
 return {code,approved:catalog[code].approved,text};
}
