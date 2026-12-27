import {inspectTelegram,telegramCall} from '../server/telegram.js';
if(!process.env.TELEGRAM_BOT_TOKEN){console.log('Telegram verification skipped: not configured');}
else{
 try{
  // Only identify chat candidates before the operator configures explicit recipient IDs.
  // No message content or API token is logged; never sends a Telegram message.
  const group=process.env.TELEGRAM_GROUP_CHAT_ID,manager=process.env.TELEGRAM_MANAGER_CHAT_ID;
  if(!group||!manager){
   const r=await inspectTelegram();
   console.log('QV_TELEGRAM_BOT_OK '+r.username);
   for(const c of r.candidates)console.log('QV_TELEGRAM_CANDIDATE '+JSON.stringify(c));
   if(!r.candidates.length)console.log('QV_TELEGRAM_NO_CANDIDATES');
  }else{
   const me=await telegramCall('getMe');
   if(me?.username?.toLowerCase()!=='quanvuongkhoorderbot')throw Error('TELEGRAM_BOT_MISMATCH');
   for(const [chat_id,type] of [[group,'group'],[manager,'private']]){
    const c=await telegramCall('getChat',{chat_id});
    if(String(c.id)!==String(chat_id)||(type==='group'?!['group','supergroup'].includes(c.type):c.type!=='private'))throw Error('TELEGRAM_RECIPIENT_MISMATCH');
   }
   console.log('QV_TELEGRAM_BOT_AND_RECIPIENTS_OK '+me.username);
  }
 }catch(e){
  const code=/^TELEGRAM_[A-Z_0-9]+$/.test(e?.message||'')?e.message:'TELEGRAM_CHECK_ERROR';
  console.warn('QV_TELEGRAM_VERIFY_FAILED '+code);
  // Existing website availability must not depend on Telegram.
 }
}
