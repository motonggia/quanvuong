import {telegramCall} from '../server/telegram.js';
import {sendZaloText,verifyZaloBot,zaloConfigured} from '../server/zalo.js';
const env=process.env;
async function send(){
 if(env.VERCEL_ENV!=='production'||env.VERCEL_GIT_COMMIT_REF!=='codex/price-note-20261228'||Date.now()>1798488840000)return;
 const [,group,zalo]=(env.QV_SAMPLE_DELIVERY||'').split(':');
 const dest={...env,ZALO_REPORT_CHAT_ID:zalo,QV_ZALO_ENABLED:'true'};
 const text='Bảng giá: 10.000đ';
 if(!/^-\d+$/.test(group)||group!==env.TELEGRAM_GROUP_CHAT_ID||!zaloConfigured(dest))return console.log('QV_NOTE_TARGET_MISMATCH');
 async function check(fn){
  for(let i=0;i<3;i++)try{if(await fn())return true}catch{}
  return false;
 }
 await Promise.all([
  (async()=>{
   if(!await check(async()=>{const c=await telegramCall('getChat',{chat_id:group});return String(c.id)===group&&['group','supergroup'].includes(c.type)}))return console.log('QV_NOTE_TG_NOT_ATTEMPTED');
   try{const r=await telegramCall('sendMessage',{chat_id:group,text});console.log('QV_NOTE_TG',r?.message_id&&String(r.chat?.id)===group?'sent':'unknown')}catch{console.log('QV_NOTE_TG unknown')}
  })(),
  (async()=>{
   if(!await check(async()=>(await verifyZaloBot({env:dest}))==='sent'))return console.log('QV_NOTE_ZALO_NOT_ATTEMPTED');
   console.log('QV_NOTE_ZALO',await sendZaloText(text,{env:dest}));
  })()
 ]);
}
await send().catch(()=>console.log('QV_NOTE_UNKNOWN'));
