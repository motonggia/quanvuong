import {getCache,waitUntil} from '@vercel/functions';
import {createHmac,randomUUID} from 'node:crypto';
import {dataView,getStock} from './google-data.js';

export const businessDate=now=>new Date(now+25200000).toISOString().slice(0,10);
export const changesAssistant=p=>['pos_kitchen','save_master','inbound_commit','batch_commit','stock_count','comp_commit'].includes(p.op)||(p.op==='place'&&!p.lookupOnly);
export function snapshotForChat(master,rows,at){
 const day=businessDate(at);
 const products=master.data.items.filter(i=>i.kind==='product').map(({sku,name,shortName,price,unit,step=1,active})=>({sku,name,shortName,price,unit,step,active}));
 const stock=getStock(rows).map(({sku,name,unit,current})=>({sku,name,unit,current}));
 const orders=dataView(rows).filter(o=>o.day===day).map(({orderCode,amount,status})=>({orderCode,amount,status}));
 const revenue=orders.filter(o=>o.status==='CONFIRMED').reduce((sum,o)=>sum+o.amount,0);
 if(!Number.isSafeInteger(revenue)||products.some(i=>!i.sku||!i.name||!i.unit||!Number.isSafeInteger(i.price)||i.price<=0||!(i.step>0)||typeof i.active!=='boolean'))throw Error('INVALID_SNAPSHOT');
 return {at,day,products,stock,orders,revenue};
}
export function chatCache(env){
 if(!env.VERCEL||!env.QV_BRIDGE_SECRET)return null;
 // The Hobby runtime cache may be shared by projects. Scope keys to the source.
 const namespace=createHmac('sha256',env.QV_BRIDGE_SECRET).update('qv-chat-v1:'+env.QV_BRIDGE_URL).digest('hex');
 return getCache({namespace});
}
const opts={ttl:86400,name:'qv-assistant'};
export async function refreshChat(rpc,cache,at=Date.now()){
 const id=randomUUID();

 try{
  await cache?.set('head',{id},opts);
 }catch{cache=null}
 const [master,rows]=await Promise.all([rpc({op:'master'}),rpc({op:'snapshot'})]);
 const data=snapshotForChat(master,rows,at);
 try{
  if(cache){
   await cache.set('data:'+id,data,opts);
   if((await cache.get('head'))?.id!==id)return null;
   await cache.set('last',at,opts);
  }
 }catch{console.warn('QV_CHAT_CACHE_WRITE_FAILED')}
 return data;
}
export async function readChat(rpc,cache,now=Date.now()){
 let last;
 try{
  const head=await cache?.get('head');
  if(head){
   const data=await cache.get('data:'+head.id);
   if(data&&data.day===businessDate(now)&&now>=data.at&&now-data.at<1800000)return {data};
  }
  last=await cache?.get('last');
 }catch{}
 try{return {data:await refreshChat(rpc,cache,now),last}}catch{return {last}}
}
export function scheduleChat(rpc,env){
 if(!env.VERCEL||!env.QV_BRIDGE_SECRET||env.QV_FINANCE11!=='true')return;
 try{
  const cache=chatCache(env);
  if(cache)waitUntil(refreshChat(rpc,cache).then(v=>{if(v)console.log('QV_CHAT_REFRESHED')}).catch(()=>console.warn('QV_CHAT_REFRESH_FAILED')));
 }catch{console.warn('QV_CHAT_CACHE_UNAVAILABLE')}
}
