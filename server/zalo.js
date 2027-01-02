import {alertZalo,retryZalo} from './zalo-delivery.js';
import {invoiceNumber} from './invoice-number.js';
// Outbound-only Zalo Bot API. Never log request URLs, tokens, recipient IDs or raw responses.
const API='https://bot-api.zaloplatforms.com';
const tokenValid=t=>typeof t==='string'&&/^[A-Za-z0-9:._-]{10,256}$/.test(t);
const groupValid=c=>typeof c==='string'&&/^zgr-[A-Za-z0-9_-]{4,100}$/.test(c);
export function zaloConfigured(env=process.env){return tokenValid(env.ZALO_BOT_TOKEN)&&groupValid(env.ZALO_REPORT_CHAT_ID)}
export function zaloEnabled(env=process.env){return env.QV_ZALO_ENABLED==='true'&&zaloConfigured(env)}
export function zaloStockEnabled(env=process.env){
 return zaloEnabled(env)||(env.QV_ZALO_STOCK_ENABLED==='true'&&zaloConfigured(env));
}
async function call(method,body,{env=process.env,request=fetch}={}){
 if(!tokenValid(env.ZALO_BOT_TOKEN)||!['getMe','sendMessage','sendPhoto'].includes(method))return {state:'failed'};
 if(method==='sendMessage'&&!zaloStockEnabled(env)||method==='sendPhoto'&&!zaloEnabled(env))return {state:'failed'};
 const form=body instanceof FormData;
 try{
  const r=await request(API+'/bot'+env.ZALO_BOT_TOKEN+'/'+method,{method:'POST',...(form?{}:{headers:{'content-type':'application/json'}}),body:form?body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
  let data;try{data=await r.json()}catch{}
  if(r.ok&&data?.ok===true&&data.result){
   if(method==='getMe')return {state:'sent'};
   if(typeof data.result.message_id==='string'&&data.result.message_id.length>0)return {state:'sent'};
  }
  if(r.status===429||Number(data?.error_code)===429)return {state:'retry'};
  if(method==='sendPhoto'&&r.status===408)return {state:'unknown'};
  if(r.status>=400&&r.status<500||Number(data?.error_code)>=400&&Number(data?.error_code)<500)return {state:'failed'};
  return {state:'unknown'};
 }catch{return {state:'unknown'}}
}
export async function verifyZaloBot(options={}){return (await call('getMe',{},options)).state}
export async function sendZaloText(text,{env=process.env,request=fetch}={}){
 if(!zaloStockEnabled(env)||typeof text!=='string'||!text.trim()||text.length>2000)return 'failed';
 return (await call('sendMessage',{chat_id:env.ZALO_REPORT_CHAT_ID,text},{env,request})).state;
}
export async function sendZaloPhoto(invoice,png,{env=process.env,request=fetch}={}){
 if(!zaloEnabled(env)||!png||png.length>10*1024*1024||!/^QV\d{8}-\d{3,}$/.test(invoice?.code||''))return 'failed';
 const caption=invoice.test===true?'KIỂM THỬ — KHÔNG THANH TOÁN — '+invoiceNumber(invoice.code):(invoice.waitQR?'HÓA ĐƠN QR · Chỉ làm khi có lệnh bếp\n':'🛒 ĐƠN HÀNG MỚI\nHÓA ĐƠN ')+invoiceNumber(invoice.code)+'\nTổng tiền: '+Number(invoice.total).toLocaleString('vi-VN')+'đ';
 const f=new FormData();f.append('chat_id',env.ZALO_REPORT_CHAT_ID);f.append('caption',caption);f.append('photo',new Blob([png],{type:'image/png'}),invoiceNumber(invoice.code)+'.png');
 return (await call('sendPhoto',f,{env,request})).state;
}
// Only a confirmed, committed receipt can be claimed; no draft or rejected operation is sent.
export async function notifyZaloInbound(requestId,{rpc,env=process.env,send=sendZaloText,alert=alertZalo}={}){
 if(!zaloStockEnabled(env))return 'not_configured';
 try{
  const claim=await rpc({op:'zalo_inbound_claim',id:requestId});
  if(claim?.state!=='claimed')return claim?.state||'unknown';
  const receipt=claim.receipt;
  if(!receipt||!Array.isArray(receipt.lines)||!receipt.lines.length)throw Error('RECEIPT');
  const n=x=>Number(x).toLocaleString('vi-VN',{maximumFractionDigits:3});
  const text='✅ ĐÃ NHẬP KHO\nMã phiếu: '+receipt.id+'\n'+receipt.lines.map(l=>'• '+l.name+': +'+n(l.quantity)+' '+l.unit+' | Tồn '+n(l.after)+' '+l.unit).join('\n');
  const state=await retryZalo(()=>send(text,{env}));
  if(!['sent','retry','failed','unknown'].includes(state))throw Error('RECEIPT_RESULT');
  await rpc({op:'zalo_inbound_finish',id:requestId,state});
  if(state!=='sent')await alert('Phiếu '+receipt.id,state,{env});
  return state;
 }catch{console.warn('QV_ZALO_INBOUND_PENDING');await alert('Nhập kho','unknown',{env});return 'unknown'}
}

export async function sendZaloSlip(caption,png,{env,request}){
 if(!zaloEnabled(env)||!caption||!png)return 'failed';
 const f=new FormData();
 f.append('chat_id',env.ZALO_REPORT_CHAT_ID);f.append('caption',caption);
 f.append('photo',new Blob([png],{type:'image/png'}),'phieu.png');
 return (await call('sendPhoto',f,{env,request})).state;
}
