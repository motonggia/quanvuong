const apiBase='https://api.telegram.org';
const chatIdPattern=/^-?[1-9]\d{0,18}$/;
const money=n=>Number(n).toLocaleString('vi-VN')+'đ';
const number=n=>Number(n).toLocaleString('vi-VN',{maximumFractionDigits:3});
const isMissing=v=>v===null||v===undefined||v==='';
function config(env=process.env){
 const token=env.TELEGRAM_BOT_TOKEN;
 const ids=[env.TELEGRAM_GROUP_CHAT_ID,env.TELEGRAM_MANAGER_CHAT_ID].map(v=>String(v||'').trim());
 return {token,ids,ready:!!token&&ids.every(x=>chatIdPattern.test(x))&&ids[0].startsWith('-')&&!ids[1].startsWith('-')};
}
// Never output raw Telegram responses or exceptions: a request URL may contain the token.
export async function telegramCall(method,payload={}, {token=process.env.TELEGRAM_BOT_TOKEN,request=fetch}={}){
 if(typeof token!=='string'||!/^\d+:[A-Za-z0-9_-]+$/.test(token))throw Error('TELEGRAM_TOKEN_INVALID');
 if(!['getMe','getChatMember','sendPhoto','sendDocument','getFile','editMessageText','getUpdates','getChat','sendMessage','setWebhook','getWebhookInfo','setMyCommands','getMyCommands','editMessageReplyMarkup','answerCallbackQuery'].includes(method))throw Error('TELEGRAM_METHOD_INVALID');
 let r;
 try{
  if(method==='sendPhoto'&&Buffer.isBuffer(payload.png)){
   const body=new FormData();
   if(payload.protect_content)body.append('protect_content','true');body.append('chat_id',payload.chat_id);body.append('caption',payload.caption);
   body.append('photo',new Blob([payload.png],{type:'image/png'}),'phieu.png');
   r=await request(apiBase+'/bot'+token+'/'+method,{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(12000)});
  }else r=await request(apiBase+'/bot'+token+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(6000)});
  const data=await r.json();
  if(!r.ok||data?.ok!==true)throw Error('TELEGRAM_HTTP_'+(Number(data?.error_code)||r.status||0));
  return data.result;
 }catch(e){
  if(/^TELEGRAM_HTTP_\d+$/.test(e?.message||''))throw Error(e.message);
  throw Error('TELEGRAM_CONNECTION_ERROR');
 }
}
export function discoverChats(updates,botId){
 if(!Array.isArray(updates))throw Error('TELEGRAM_RESPONSE');
 const chats=new Map();
 for(const u of updates){
  const m=u?.message,member=u?.my_chat_member;
  const isStart=typeof m?.text==='string'&&/^\/start(?:@[a-z0-9_]+)?(?:\s|$)/i.test(m.text);
  const isAdded=member?.new_chat_member?.user?.id===botId&&['member','administrator'].includes(member?.new_chat_member?.status);
  const c=isStart?m.chat:isAdded?member.chat:null;
  if(!c||!['private','group','supergroup'].includes(c.type)||!chatIdPattern.test(String(c.id)))continue;
  if(c.type==='private'&&!isStart)continue;
  const label=c.type==='private'?[c.first_name,c.last_name].filter(Boolean).join(' '):c.title;
  chats.set(String(c.id),{id:String(c.id),type:c.type,label:String(label||'').replace(/[\r\n\t]/g,' ').slice(0,120)});
 }
 return [...chats.values()];
}
export async function inspectTelegram(options={}){
 const me=await telegramCall('getMe',{},options);
 if(me?.is_bot!==true||String(me.id)!==String(options.token||process.env.TELEGRAM_BOT_TOKEN).split(':')[0])throw Error('TELEGRAM_BOT_MISMATCH');
 // No offset is supplied: setup discovery does not acknowledge or consume updates.
 const updates=await telegramCall('getUpdates',{limit:100,timeout:0},options);
 return {username:me.username,candidates:discoverChats(updates,me.id)};
}
export function fromGoogleSnapshot(raw,id){
 if(!Array.isArray(raw)||raw.length!==5)throw Error('TELEGRAM_ORDER_DATA');
 const matches=raw[0].slice(1).filter(r=>r[0]===id);
 if(matches.length!==1)throw Error('TELEGRAM_ORDER_DATA');
 const o=matches[0];
 const lines=raw[1].slice(1).filter(l=>l[0]===id).map(l=>{
  const events=raw[2].slice(1).filter(e=>e[0]===id+':'+l[1]&&e[2]===id&&e[3]===l[1]&&e[4]==='XUẤT ĐƠN'&&Number(e[5])===-Number(l[4]));
  if(events.length!==1)throw Error('TELEGRAM_ORDER_DATA');
  return {sku:l[1],name:l[2],unit:l[3],quantity:l[4],unit_price:l[5],amount:l[6],balance_after:events[0][6]};
 });
 return {id,ordered_at:o[1],receiving:o[6],total:o[4],lines};
}
export async function fromDatabase(DB,id){
 const o=await DB.prepare('SELECT id,ordered_at,receiving,total FROM qv_private.qv_orders WHERE id=?::uuid').bind(id).first();
 if(!o)throw Error('TELEGRAM_ORDER_DATA');
 const lines=(await DB.prepare('SELECT sku,name,unit,quantity,unit_price,amount,balance_after FROM qv_private.qv_order_lines WHERE order_id=?::uuid ORDER BY sku').bind(id).run()).rows;
 return {...o,lines};
}
export function formatOrder(order){
 if(!order?.id||!Array.isArray(order.lines)||order.lines.length<1||order.lines.length>9)throw Error('TELEGRAM_ORDER_DATA');
 const date=new Date(order.ordered_at);
 if(!Number.isFinite(+date))throw Error('TELEGRAM_ORDER_DATA');
 const time=date.toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour12:false});
 const blocks=['🛒 ĐƠN HÀNG MỚI','Mã đơn: '+(order.orderCode||order.id),'Thời gian: '+time,'Nhận hàng: '+order.receiving,''];
 let sum=0; const shortages=[],unknown=[];
 for(const [i,l] of order.lines.entries()){
  const qty=Number(l.quantity),price=Number(l.unit_price),amount=Number(l.amount);
  if(!Number.isSafeInteger(qty*2)||qty<=0||!Number.isSafeInteger(amount)||qty>999||!Number.isSafeInteger(price)||price<=0||amount!==qty*price)throw Error('TELEGRAM_ORDER_DATA');
  const missing=isMissing(l.balance_after),balance=missing?null:Number(l.balance_after);
  if(balance!==null&&!Number.isFinite(balance))throw Error('TELEGRAM_ORDER_DATA');
  sum+=amount;
  blocks.push((i+1)+'. '+l.name,'   '+number(qty)+' '+l.unit+' × '+money(price)+' = '+money(amount),'   Tồn sau trừ: '+(missing?'Chưa xác định':number(balance)+' '+l.unit));
  if(missing)unknown.push(l.name);
  else if(balance<0)shortages.push(l.name+' ('+number(-balance)+' '+l.unit+' thiếu)');
 }
 if(sum!==Number(order.total))throw Error('TELEGRAM_ORDER_DATA');
 blocks.push('','TỔNG TIỀN: '+money(sum));
 if(shortages.length)blocks.push('⚠️ VƯỢT TỒN KHO: '+shortages.join('; '));
 if(unknown.length)blocks.push('⚠️ CHƯA XÁC ĐỊNH TỒN: '+unknown.join('; '));
 const text=blocks.join('\n');
 if(text.length>4096)throw Error('TELEGRAM_MESSAGE_TOO_LONG');
 return text;
}
// Only committed orders trigger this path, never browser pop-ups or duplicate submissions.
// Delivery failure must not reject or recreate an already committed order.
export async function notifyOrderSafely(order,load,{env=process.env,request=fetch}={}){
 const c=config(env);
 if(order?.duplicate)return {status:'duplicate'};
 if(!c.ready)return {status:'not_configured'};
 try{
  const details=await load(order.id);
  const text=formatOrder({...details,orderCode:order.orderCode||details.orderCode});
  const results=await Promise.allSettled(c.ids.map(chat_id=>telegramCall('sendMessage',{chat_id,text},{token:c.token,request})));
  const delivered=results.filter(v=>v.status==='fulfilled').length;
  if(delivered!==results.length)console.warn('QV_TELEGRAM_DELIVERY_INCOMPLETE');
  return {status:delivered===results.length?'ok':'partial_or_failed',delivered};
 }catch{console.warn('QV_TELEGRAM_ORDER_NOTIFICATION_FAILED');return {status:'failed'};}
}
