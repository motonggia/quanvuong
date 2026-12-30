import {retryZalo} from '../zalo-delivery.js';
import {chunks} from './format.js';

// After a partial delivery never retry the entire report.
export async function deliverReport(text,target,chatId,env,send,zalo,markup){
 const parts=chunks(text);
 for(const [index,part] of parts.entries()){
  let state;
  try{
   if(target==='zalo')state=await retryZalo(()=>zalo(part,{env}));
   else{
    const result=await send('sendMessage',{chat_id:chatId,text:part,...(index===parts.length-1?{reply_markup:markup}:{})});
    state=result?.message_id?'sent':'unknown';
   }
  }catch(e){
   state=e.message==='TELEGRAM_HTTP_429'?'retry':/^TELEGRAM_HTTP_4\d\d$/.test(e.message)?'failed':'unknown';
  }
  if(state!=='sent')return index?'unknown':state;
 }
 return 'sent';
}
