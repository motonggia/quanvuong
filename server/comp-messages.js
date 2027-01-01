import {chatCache} from './assistant-cache.js';
import {createHmac} from 'node:crypto';

const header='🎁 Cấp bù hàng lỗi\n';
const expired='Phiếu đã thay đổi hoặc hết hạn. Mở lại Cấp bù.';
export async function compMessages({env,chatId,send,m,callback}){
 const reply=m?.reply_to_message;
 const answering=reply?.from?.is_bot&&String(reply.from.id)===env.TELEGRAM_BOT_TOKEN?.split(':')[0]&&reply.text?.startsWith(header);
 const tapping=/^q:(cbcart|cbpage|cbok):/.test(callback?.data);
 const key=id=>'cb-'+createHmac('sha256',env.TELEGRAM_WEBHOOK_SECRET).update(chatId+':'+id).digest('hex');
 const cache=()=>env.compCache||chatCache(env);
 const restore=async msg=>{
  if(!msg?.message_id||msg.text?.includes('\n{"'))return msg;
  const record=await cache()?.get(key(msg.message_id));
  if(!record||record.visible!==msg.text||record.until<Date.now())throw Error('STALE');
  return {...msg,text:record.original};
 };
 try{
  if(answering)m={...m,reply_to_message:await restore(reply)};
  if(tapping)callback={...callback,message:await restore(callback.message)};
 }catch{
  if(callback)await send('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{});
  await send('sendMessage',{chat_id:chatId,text:expired,reply_markup:{inline_keyboard:[[{text:'🎁 Cấp bù',callback_data:'q:xuatbu'}]]}});
  return null;
 }
 async function deliver(method,params){
  if(method!=='sendMessage')return send(method,params);
  const original=params.text;
  const question=/^QV · cb(qty|draft|search) · [\w-]+\n/.test(original);
  if(!question&&!params.entities?.some(x=>x.type==='spoiler'))return send(method,params);
  const visible=(question?header+original.slice(original.indexOf('\n')+1):original).replace(/\n\{".*\}$/,'').trim();
  const {entities,...clean}=params;
  const result=await send(method,{...clean,text:visible});
  const store=cache();
  if(!store||!result?.message_id)throw Error('NO_CACHE');
  await store.set(key(result.message_id),{visible,original,until:Date.now()+600000},{ttl:600,name:'qv-comp'});
  const confirm=clean.reply_markup?.inline_keyboard?.flat().find(b=>b.callback_data?.startsWith('q:cbok:'));
  if(confirm){
   const received=r=>r?.reply_markup?.inline_keyboard?.flat().some(b=>b.callback_data===confirm.callback_data);
   if(received(result))console.info('QV_CB_CONFIRM_DELIVERED');
   else{
    const updated=await send('editMessageReplyMarkup',{chat_id:clean.chat_id,message_id:result.message_id,reply_markup:clean.reply_markup}).catch(()=>null);
    console.info(received(updated)?'QV_CB_CONFIRM_RESTORED':'QV_CB_CONFIRM_UNVERIFIED');
   }
  }
  return result;
 }
 return {m,callback,deliver};
}
