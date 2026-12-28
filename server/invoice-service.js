import {invoiceNumber} from './invoice-number.js';
import { createHash } from 'node:crypto';
import { paymentConfig } from './invoice-payment.js';
import { buildInvoiceArtifacts } from './invoice-render.js';
import { googleRpc,confirmedOrder } from './google-data.js';
import {zaloEnabled,sendZaloPhoto} from './zalo.js';

export function invoiceEnabled(env=process.env){return env.QV_INVOICE_ENABLED==='true'}
export async function authenticatedUser(request,DB){
 const token=(request.headers.get('cookie')||'').match(/(?:^|;\s*)qv_session=([a-f0-9]{64})(?:;|$)/)?.[1];
 if(!token)return null;
 const hash=createHash('sha256').update(token).digest('hex');
 return DB.prepare('SELECT a.username,a.role FROM sessions s JOIN accounts a ON a.username=s.username WHERE s.token_hash=? AND s.expires_at>? AND a.active=1').bind(hash,Date.now()).first();
}
export async function customerDeliveryProfile(DB,user){
 if(user.role!=='customer')return null;
 const p=await DB.prepare('SELECT display_name,address FROM accounts WHERE username=? AND active=1 AND role=?').bind(user.username,'customer').first();
 return {name:String(p?.display_name??''),phone:user.username,address:String(p?.address??'')};
}
export async function loadInvoice(rpc,id,user){
 const invoice=await rpc({op:'invoice_get',id,customer:user.role==='admin'?null:user.username});
 if(!invoice||user.role!=='admin'&&invoice.customer!==user.username)return null;
 return invoice;
}
// Rebuild pre-invoice orders on demand without replaying the order or changing stock.
export async function viewInvoice(rpc,id,user,DB){
 const stored=await loadInvoice(rpc,id,user);
 if(stored)return stored;
 const customer=user.role==='admin'?null:user.username;
 const order=confirmedOrder(await rpc({op:'snapshot'}),id,customer);
 if(!order)return null;
 const code='QV'+order.day.replaceAll('-','')+'-'+order.orderCode.split(' ')[2];
 const invoices=await rpc({op:'invoice_list',customer:null});
 if(invoices.some(v=>v.id===id||v.code===code))return null;
 const profile=await DB.prepare('SELECT display_name FROM accounts WHERE username=? AND role=?').bind(order.customer,'customer').first();
 const name=String(profile?.display_name||'').trim().replace(/\s+/g,' ').slice(0,56)||'—';
 return {id,code,customer:order.customer,day:order.day,lines:order.lines,total:order.amount,legacy:true,
  delivery:{name,phone:/^0\d{9}$/.test(order.customer)?order.customer:'—',address:order.receiving==='Tại cửa hàng'?'Nhận tại cửa hàng':'—',time:'—'}};
}
// A deliberate admin resend is separate from the automatic delivery ledger.
export async function resendInvoice(invoice,{env=process.env,render=buildInvoiceArtifacts,request=fetch}={}){
 const targets=photoTargets(env);
 if(!targets.length)return {status:'not_configured'};
 const {png}=await render(invoice,{env,formats:['png']});
 const states=Object.fromEntries(await Promise.all(targets.map(async t=>[t,await sendInvoicePhoto(t,invoice,png,{env,request})])));
 return {status:Object.values(states).every(v=>v==='sent')?'sent':'partial',states};
}
export function photoTargets(env=process.env){
 const list=[];
 if(/^\d+:[A-Za-z0-9_-]+$/.test(env.TELEGRAM_BOT_TOKEN??'')){
  if(/^[1-9]\d{0,18}$/.test(env.TELEGRAM_MANAGER_CHAT_ID??''))list.push('manager');
  if(/^-[1-9]\d{0,18}$/.test(env.TELEGRAM_GROUP_CHAT_ID??''))list.push('group');
 }
 if(zaloEnabled(env))list.push('zalo');
 return list;
}
export async function sendInvoicePhoto(target,invoice,png,{env=process.env,request=fetch}={}){
 if(!photoTargets(env).includes(target))return 'failed';
 if(target==='zalo')return sendZaloPhoto(invoice,png,{env,request});
 const token=env.TELEGRAM_BOT_TOKEN;
 const chat=target==='manager'?env.TELEGRAM_MANAGER_CHAT_ID:env.TELEGRAM_GROUP_CHAT_ID;
 const base='https://api.telegram.org';
 const f=new FormData();f.append('chat_id',chat);f.append('caption',(invoice.test===true?'KIỂM THỬ — KHÔNG THANH TOÁN — ':'HÓA ĐƠN ĐẶT HÀNG — ')+invoiceNumber(invoice.code));
 f.append('photo',new Blob([png],{type:'image/png'}),invoiceNumber(invoice.code)+'.png');
 try{
  const res=await request(base+'/bot'+token+'/sendPhoto',{method:'POST',body:f,redirect:'error',signal:AbortSignal.timeout(15000)});
  const j=await res.json();if(res.ok&&j?.ok===true&&j.result?.message_id)return 'sent';
  if(res.status===429||Number(j?.error_code)===429)return 'retry';
  return res.status>=400&&res.status<500?'failed':'unknown';
 }catch{return 'unknown'}
}
// Render before claiming so a temporary renderer failure does not lose a notification.
// An ambiguous send is never automatically repeated (would risk duplicate messages).
export async function notifyInvoiceSafely(id,{rpc=googleRpc,env=process.env,render=buildInvoiceArtifacts,request=fetch}={}){
 const targets=photoTargets(env);if(!targets.length)return {status:'not_configured'};
 try{
  const invoice=await loadInvoice(rpc,id,{role:'admin'});if(!invoice)return {status:'not_found'};
  const {png}=await render(invoice,{env,formats:['png']});
  const claim=await rpc({op:'invoice_claim',id,targets});
  if(!claim?.targets?.length)return {status:'already_claimed'};
  if(claim.targets.some(t=>!targets.includes(t)))throw Error('INVOICE_TARGET_INVALID');
  const states=Object.fromEntries(await Promise.all(claim.targets.map(async t=>[t,await sendInvoicePhoto(t,invoice,png,{env,request})])));
  await rpc({op:'invoice_finish',id,states});
  return {status:Object.values(states).every(v=>v==='sent')?'sent':'partial',states};
 }catch{console.warn('QV_INVOICE_DELIVERY_PENDING');return {status:'pending'}}
}
export function assertInvoiceReady(env=process.env){return paymentConfig(env)}
