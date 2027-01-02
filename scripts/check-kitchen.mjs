import {telegramCall} from '../server/telegram.js';
export async function verifyKitchen(env,call=telegramCall){
 const chat_id=env.TELEGRAM_KITCHEN_CHAT_ID;
 if(!/^-[1-9]\d+$/.test(chat_id)||chat_id===env.TELEGRAM_GROUP_CHAT_ID)throw Error('KITCHEN_DESTINATION');
 const me=await call('getMe',{});
 const chat=await call('getChat',{chat_id});
 if(String(chat?.id)!==chat_id||!['group','supergroup'].includes(chat.type))throw Error('KITCHEN_CHAT');
 const member=await call('getChatMember',{chat_id,user_id:me.id});
 if(member.user?.id!==me.id||!(member.status==='administrator'||member.status==='member'&&chat.permissions?.can_send_messages===true||member.status==='restricted'&&member.is_member&&member.can_send_messages))throw Error('KITCHEN_NOT_WRITABLE');
 console.log('QV_KITCHEN_BOT_VERIFIED');
}
