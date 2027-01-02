import {interpretOwner} from '../server/owner-intent.js';
import {directory} from '../server/f11/directory.js';
import {wireAction} from '../server/f11/transfer-first.js';
import {intake} from '../server/f11/cash-intake.js';
import {photoMenu,albumWires} from '../server/f11/photo20.js';
import {topupBot} from '../server/f11/topup-bot.js';
import {privateChat} from '../server/private-chat.js';
import {groupBooks} from '../server/group-books.js';
import {groupBalance} from '../server/group-balance.js';
import {expenseAlbum} from "../server/expense-album.js";
import {voucher} from '../server/vouchers.js';
import {ownerPanel} from '../server/telegram-owner.js';
import {timingSafeEqual} from 'node:crypto';
import {telegramCall} from '../server/telegram.js';
import {processInbound} from '../server/telegram-inbound.js';
import {loadCurrentStock,formatStockReport,stockReportMarkup} from '../server/telegram-stock.js';
const reply=(status,code=200)=>Response.json({status},{status:code,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
function authorized(secret,provided){
 if(typeof secret!=='string'||!/^[-_A-Za-z0-9]{32,256}$/.test(secret)||typeof provided!=='string')return false;
 const a=Buffer.from(secret),b=Buffer.from(provided);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export async function handleTelegram(request,{env=process.env,loadStock=loadCurrentStock,send=telegramCall,rpc,modelFetch,read,ocr}={}){
 if(request.method!=='POST')return reply('method_not_allowed',405);
 if(!authorized(env.TELEGRAM_WEBHOOK_SECRET,request.headers.get('x-telegram-bot-api-secret-token')))return reply('unauthorized',401);
 if(Number(request.headers.get('content-length')||0)>65536)return reply('invalid',413);
 let update;
 try{
  const raw=await request.text();
  if(Buffer.byteLength(raw)>65536)return reply('invalid',413);
  update=JSON.parse(raw);
 }catch{return reply('invalid',400)}
 let m=update?.message,callback=update?.callback_query;
 if(!!m===!!callback||m?.sender_chat)return reply('ignored');
 const chat=m?.chat||callback?.message?.chat,sender=m?.from||callback?.from;
 if(callback?.data?.startsWith?.('bep:')){
  const {kitchenClick}=await import('../server/kitchen-status.js');
  return reply(await kitchenClick(callback,env,rpc||(await import('../server/google-data.js')).googleRpc,send));
 }
 const manager=String(env.TELEGRAM_MANAGER_CHAT_ID||''),group=String(env.TELEGRAM_GROUP_CHAT_ID||'');
 const chatId=String(chat?.id??''),from=String(sender?.id??'');
 if(!/^[1-9]\d{0,18}$/.test(manager)||!/^-[1-9]\d+$/.test(group)||from!==manager||sender?.is_bot!==false||!((chatId===manager&&chat?.type==='private')||(chatId===group&&['group','supergroup'].includes(chat?.type)))){
  // Group report buttons are visible to everyone, but only the owner may open stock input.
  if(callback?.data==='nk:menu'&&chatId===group&&['group','supergroup'].includes(chat?.type)&&sender?.is_bot===false&&from!==manager&&typeof callback.id==='string'){
   try{await send('answerCallbackQuery',{callback_query_id:callback.id,text:'Chỉ chủ quán được phép nhập kho.',show_alert:true});}catch{}
  }
  return reply('ignored');
 }
 const ownerPrivate=chat.type==='private';
 // Only the authenticated manager in the configured group can request a private menu.
 const groupMenu=chatId===group&&env.QV_FINANCE11==='true'&&m?.text?.trim().match(/^\/menu(?:@(\w+))?$/i);
 if(groupMenu){
  try{
   if(groupMenu[1]){
    const username=env.TELEGRAM_BOT_USERNAME||(await send('getMe',{})).username;
    if(groupMenu[1].toLowerCase()!==username.toLowerCase())return reply('ignored');
   }
   const sent=await ownerPanel({m:{text:'/help'},chatId:manager,env,send});
   if(!sent?.message_id)return reply('delivery_pending',503);
   console.log('QV_GROUP_OWNER_MENU_PRIVATE',sent.reply_markup?.inline_keyboard?.flat().length??'unverified');
   return reply('sent');
  }catch{return reply('delivery_pending',503)}
 }
 if(ownerPrivate&&env.QV_FINANCE11==='true'){
  try{
   const intent=await interpretOwner(m,callback,env,send,chatId);
   if(intent===true)return reply('sent');
   if(intent){m=intent;callback=undefined}
  }catch{return reply('delivery_pending',503)}
  try{if(await directory({m,callback,chatId,env,send,rpc,read,ocr}))return reply('sent');if(await wireAction({m,callback,chatId,env,send,rpc}))return reply('sent');if(await intake({m,callback,chatId,env,send,rpc,modelFetch}))return reply('sent');if(await topupBot({m,callback,chatId,env,send,rpc}))return reply('sent')}
  catch{return reply('delivery_pending',503)}
 }
 const launch=ownerPrivate&&callback?.data?.match(/^book:(dauky|phieuchi|sodu)$/);
 const parent=m?.reply_to_message;
 const botReply=parent?.from?.is_bot&&String(parent.from.id)===env.TELEGRAM_BOT_TOKEN?.split(':')[0];
 const privateBook=launch||callback?.data?.startsWith('bk:')||callback?.data?.startsWith('sb:')||
  /^\/(dauky|phieuchi|sodu)(?:@QuanVuongKhoOrderBot)?$/i.test((m?.caption||m?.text||'').trim())||
  botReply&&(/#QVSO /.test(parent.text)||parent.text?.startsWith('ĐỐI CHIẾU SỐ DƯ'));
 if(env.QV_FINANCE11==='true'&&(chatId===group||privateBook)){
  try{
   if(launch){
    await send('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{});
    const message_id=callback.message.message_id;
    if(launch[1]==='sodu'){
     await send('sendMessage',{chat_id:chatId,text:'ĐỐI CHIẾU SỐ DƯ\nTrả lời tin này bằng ảnh số dư hoặc số tiền theo đồng. Chỉ đối chiếu, không ghi sổ.',reply_markup:{force_reply:true}});
     return reply('sent');
    }
    await groupBooks({m:{message_id,text:'/'+launch[1]},launchId:callback.id,chatId,env,send,rpc});
    return reply('sent');
   }
   if(await groupBooks({m,callback,chatId,env,send,rpc}))return reply('sent');
   if((!callback||callback.data?.startsWith('sb:'))&&await groupBalance({m,callback,chatId,env,send,rpc}))return reply('sent');
  }
  catch{
   console.warn('QV_GROUP_BALANCE_UNAVAILABLE');
   await send('sendMessage',{chat_id:chatId,text:'Chưa đối chiếu được số dư. Sổ vẫn giữ nguyên.'}).catch(()=>{});
   return reply('balance_unavailable');
  }
 }
 if(ownerPrivate&&env.QV_FINANCE11==='true'&&m?.text?.trim()==='/khopphieu'){
  const src=m.reply_to_message;
  if(String(src?.from?.id)===chatId&&String(src?.chat?.id)===chatId&&(src.photo?.length||src.document?.mime_type?.startsWith('image/'))){
   await photoMenu({m:{...src,message_id:m.message_id},env,send,chatId,rpc,read,ocr});
  }else await send('sendMessage',{chat_id:chatId,text:'Trả lời ảnh chuyển khoản của bạn bằng /khopphieu.'});
  return reply('sent');
 }
 const retryAlbum=chat.type==='private'&&m?.text?.trim().toLowerCase()==='/doichieu';
 const imageOf=msg=>msg?.photo?.length||msg?.document?.mime_type?.startsWith('image/');
 const pairReply=!retryAlbum&&!m?.media_group_id&&!!imageOf(m)&&!!imageOf(m.reply_to_message)&&String(m.reply_to_message.from?.id)===chatId&&String(m.reply_to_message.chat?.id)===chatId;
 if(chat.type==='private'&&(pairReply||retryAlbum||m?.media_group_id||callback?.data?.startsWith('ea:')||m?.reply_to_message?.from?.is_bot&&m.reply_to_message.text?.includes('#QVCHI-'))){
  try{
   const wireAlbum=ownerPrivate&&env.QV_FINANCE11==='true'&&env.QV_TRANSFER_FIRST!=='false'&&m?.media_group_id?
    (files,inputs,texts)=>albumWires({chatId,env,send,rpc},files,inputs,texts):undefined;
   const result=await expenseAlbum({m,callback,chatId,env,send,rpc,retryAlbum,pairReply,wireAlbum,read,scan:ocr});
   console.log(result===true?'QV_ALBUM_WIRE_REVIEW':result?.message_id?'QV_ALBUM_REPLY_ACCEPTED':'QV_ALBUM_SKIPPED');
   return reply('sent');
  }catch(e){
   const code=/^(?:TELEGRAM_HTTP_\d{3}|SIZE|BAD_FILE|DOWNLOAD|BUSY|INVALID_ENTRY|DUPLICATE_VOUCHER|BRIDGE_[A-Z_]+)$/.test(e.message)?e.message:'UNKNOWN';
   console.warn('QV_ALBUM_FAILED '+code);
   const text=e.message==='DUPLICATE_VOUCHER'?'Có ảnh trùng chứng từ đã lưu. Kiểm tra lại cả hai ảnh.':e.message==='SIZE'?'Ảnh quá lớn. Gửi lại hai ảnh nhỏ hơn.':'Không thể xác minh bộ ảnh. Kiểm tra Chứng từ trước khi gửi lại album.';
   await send('sendMessage',{chat_id:chatId,text}).catch(()=>console.warn('QV_ALBUM_REPLY_FAILED'));return reply('voucher_review');
  }
 }
 if(chat.type==='private'&&(m?.photo?.length||m?.document?.mime_type?.startsWith('image/')||callback?.data?.startsWith('vc:'))){
  try{if(env.QV_FINANCE11==="true"&&!callback&&!m.caption&&(!m.reply_to_message||botReply&&/Chờ chuyển khoản/.test(parent.text||parent.caption||'')))await photoMenu({m,env,send,chatId,rpc,read,ocr});else await voucher({m,callback,chatId,env,send,rpc});return reply('sent')}
  catch(e){
   const text=e.message==='SIZE'?'Ảnh quá lớn để lưu an toàn. Vui lòng gửi ảnh nhỏ hơn.':
    e.message==='DUPLICATE_VOUCHER'?'Ảnh đã gắn với giao dịch khác.':'Chưa xác minh được kết quả lưu. Kiểm tra mục Chứng từ trước khi thử lại.';
   await send('sendMessage',{chat_id:chatId,text}).catch(()=>{});
   return reply('voucher_review');
  }
 }
 const addressed=m?.text?.match?.(/^\/\w+@(\w+)(?:\s|$)/);
 if(addressed){
  try{
   const username=env.TELEGRAM_BOT_USERNAME||(await send('getMe',{})).username;
   if(addressed[1].toLowerCase()!==username.toLowerCase())return reply('ignored');
  }catch{return reply('delivery_pending',503)}
 }
 if(chat.type==='private')try{if(await ownerPanel({m,callback,chatId,env,send,loadStock,rpc}))return reply('sent')}catch{return reply('delivery_pending',503)}
 try{const inbound=await processInbound({message:m,callback,chatId,manager,loadStock,send,rpc,env});if(inbound)return reply(inbound);}catch{console.warn('QV_TELEGRAM_INBOUND_FAILED');return reply('delivery_pending',503);}
 const command=typeof m?.text==='string'?m.text.match(/^\/(start|help|tonkho)(?:@([A-Za-z0-9_]+))?(?:\s|$)/i):null;
 if(!command&&ownerPrivate&&m?.text&&env.QV_FINANCE11==='true'){
  try{if(await privateChat({m,env,send,rpc,modelFetch}))return reply('sent')}catch{return reply('delivery_pending',503)}
 }
 if(!command)return reply('ignored');
 let text,html=false;
 if(command[1].toLowerCase()==='tonkho'){
  try{text=formatStockReport(await loadStock());html=true;}
  catch{console.warn('QV_TELEGRAM_STOCK_READ_FAILED');text='⚠️ Chưa đọc được tồn kho. Anh vui lòng thử lại sau.'}
 }else{text='QUÁN VUÔNG — BOT KHO & ĐƠN HÀNG\n/tonkho — Xem tồn kho hiện tại.\n/nhapkho — Nhập kho có xác nhận.\nChỉ Telegram cá nhân của chủ quán được phép sử dụng các lệnh kho.';}
 try{
  const sent=await send('sendMessage',{chat_id:chatId,text,...(html?{reply_markup:stockReportMarkup()}:{})});
  if(!sent?.message_id)throw Error('TELEGRAM_NO_MESSAGE_ID');
  return reply(text.startsWith('⚠️ Chưa đọc')?'stock_unavailable':'sent');
 }catch{console.warn('QV_TELEGRAM_COMMAND_SEND_FAILED');return reply('delivery_pending',503);}
}
export async function POST(request){return handleTelegram(request);}
