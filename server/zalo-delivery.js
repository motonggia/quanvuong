import {telegramCall} from './telegram.js';

// Only a definite rate-limit rejection is safe to repeat. A timeout may mean delivered.
export async function retryZalo(send,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 const state=await send();
 if(state!=='retry')return state;
 await wait(2500);
 return send();
}
export async function alertZalo(label,state,{env=process.env,send=telegramCall,id}={}){
 if(!state||state==='sent'||state==='not_configured'||!/^\d+$/.test(env.TELEGRAM_MANAGER_CHAT_ID||''))return;
 const reason=state==='retry'?'Zalo giới hạn tốc độ':state==='failed'?'Zalo từ chối gửi':'Chưa xác nhận được kết quả gửi Zalo';
 const text='⚠️ '+reason+' · '+label+'\nKiểm tra nhóm trước khi gửi lại để tránh trùng. Không tạo lại giao dịch.';
 const payload={chat_id:env.TELEGRAM_MANAGER_CHAT_ID,text};
 if(id&&/^[a-f0-9-]{36}$/i.test(id))payload.reply_markup={inline_keyboard:[[{text:'Gửi lại riêng Zalo',callback_data:'q:zreview:'+id}]]};
 try{await send('sendMessage',payload,{token:env.TELEGRAM_BOT_TOKEN})}
 catch{console.warn('QV_ZALO_ALERT_UNCONFIRMED')}
}
