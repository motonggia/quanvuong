import {ownerCommands} from '../server/telegram-owner.js';
import {inspectTelegram,telegramCall as call} from '../server/telegram.js';
// Retry connection failures on read-only checks only. Never replay a send or mutation.
async function telegramCall(method,payload){
 const attempts=['getMe','getChat','getWebhookInfo'].includes(method)?3:1;
 for(let attempt=1;attempt<=attempts;attempt++){
  try{return await call(method,payload)}
  catch(e){
   if(e.message!=='TELEGRAM_CONNECTION_ERROR'||attempt===attempts){
    console.warn('QV_TELEGRAM_CHECK_STEP '+method);
    throw e;
   }
   await new Promise(resolve=>setTimeout(resolve,attempt*750));
  }
 }
}
if(!process.env.TELEGRAM_BOT_TOKEN){console.log('Telegram verification skipped: not configured');}
else{
 try{
  // Only identify chat candidates before the operator configures explicit recipient IDs.
  // No message content or API token is logged. A one-time test requires an explicit commit-scoped flag.
  const group=process.env.TELEGRAM_GROUP_CHAT_ID,manager=process.env.TELEGRAM_MANAGER_CHAT_ID;
  if(!group||!manager){
   const r=await inspectTelegram();
   console.log('QV_TELEGRAM_BOT_OK '+r.username);
   for(const c of r.candidates)console.log('QV_TELEGRAM_CANDIDATE '+JSON.stringify(c));
   if(!r.candidates.length)console.log('QV_TELEGRAM_NO_CANDIDATES');
  }else{
   const me=await telegramCall('getMe');
   if(!me?.is_bot||String(me.id)!==process.env.TELEGRAM_BOT_TOKEN.split(':')[0])throw Error('TELEGRAM_BOT_MISMATCH');
   for(const [chat_id,type] of [[group,'group'],[manager,'private']]){
    const c=await telegramCall('getChat',{chat_id});
    if(String(c.id)!==String(chat_id)||(type==='group'?!['group','supergroup'].includes(c.type):c.type!=='private'))throw Error('TELEGRAM_RECIPIENT_MISMATCH');
   }
   console.log('QV_TELEGRAM_BOT_AND_RECIPIENTS_OK '+me.username);
   if(process.env.VERCEL_ENV==='production'){
    const {processInbound}=await import('../server/telegram-inbound.js');
    const {loadCurrentStock}=await import('../server/telegram-stock.js');
    let buttons;
    await processInbound({manager,chatId:manager,message:{text:'/nhapkho'},loadStock:loadCurrentStock,
     send:async(_,p)=>{buttons=p.reply_markup?.inline_keyboard;return {message_id:1}}});
    if(buttons?.at(-1)?.map(b=>b.callback_data).join(',')!=='q:nkadd,q:nklist')throw Error('STOCK_MENU_INVALID');
    console.log('QV_STOCK49_PRIVATE_MENU_OK');
   }
   const webhookUrl='https://quanvuong.online/api/telegram';
   const webhookSecret=process.env.TELEGRAM_WEBHOOK_SECRET;
   const setupCommit=process.env.TELEGRAM_WEBHOOK_SETUP_COMMIT;
   if(webhookSecret){
    const info=await telegramCall('getWebhookInfo');
    if(info?.url&&info.url!==webhookUrl)throw Error('TELEGRAM_WEBHOOK_CONFLICT');
    const setup=setupCommit&&/^[a-f0-9]{40}$/.test(setupCommit)&&setupCommit===process.env.VERCEL_GIT_COMMIT_SHA&&process.env.VERCEL_ENV==='production';
    if(setup){
     // This phase runs only after the production alias already includes the handler.
     // First prove the real HTTP boundary rejects unauthorized access.
     const bad=await fetch(webhookUrl,{method:'POST',headers:{'content-type':'application/json'},body:'{}',redirect:'error',signal:AbortSignal.timeout(10000)});
     if(bad.status!==401)throw Error('TELEGRAM_WEBHOOK_AUTH_CHECK_FAILED');
     // User requested a stock report in Telegram. Send one report only to the confirmed manager.
     // A synthetic update checks the live route, data source and delivery; it does not modify stock.
     const result=await fetch(webhookUrl,{method:'POST',headers:{'content-type':'application/json','X-Telegram-Bot-Api-Secret-Token':webhookSecret},body:JSON.stringify({update_id:1,message:{chat:{id:Number(manager),type:'private'},from:{id:Number(manager),is_bot:false},text:'/tonkho'}}),redirect:'error',signal:AbortSignal.timeout(60000)});
     const outcome=await result.json().catch(()=>null);
     if(!result.ok||outcome?.status!=='sent')throw Error('TELEGRAM_STOCK_SMOKE_FAILED');
     console.log('QV_TELEGRAM_STOCK_REPORT_SENT');
     const set=await telegramCall('setWebhook',{url:webhookUrl,secret_token:webhookSecret,allowed_updates:['message'],max_connections:5,drop_pending_updates:false});
     if(set!==true)throw Error('TELEGRAM_WEBHOOK_SETUP_FAILED');
     const updated=await telegramCall('getWebhookInfo');
     if(updated?.url!==webhookUrl)throw Error('TELEGRAM_WEBHOOK_SETUP_FAILED');
     console.log('QV_TELEGRAM_WEBHOOK_ACTIVE');
     const commands=await telegramCall('setMyCommands',{commands:[{command:'tonkho',description:'Xem báo cáo tồn kho hiện tại'},{command:'help',description:'Xem hướng dẫn sử dụng'},{command:'start',description:'Khởi động BOT'}]});
     if(commands!==true)throw Error('TELEGRAM_COMMAND_MENU_FAILED');
     console.log('QV_TELEGRAM_COMMAND_MENU_OK');
    }else console.log(info?.url===webhookUrl?'QV_TELEGRAM_WEBHOOK_ACTIVE':'QV_TELEGRAM_WEBHOOK_PENDING');
    const inboundCommit=process.env.TELEGRAM_INBOUND_SETUP_COMMIT;
    if(inboundCommit&&inboundCommit===process.env.VERCEL_GIT_COMMIT_SHA&&process.env.VERCEL_ENV==='production'){
     // Verify the deployed route can display the stock input menu without changing data.
     const result=await fetch(webhookUrl,{method:'POST',headers:{'content-type':'application/json','X-Telegram-Bot-Api-Secret-Token':webhookSecret},body:JSON.stringify({update_id:2,message:{message_id:2,chat:{id:Number(manager),type:'private'},from:{id:Number(manager),is_bot:false},text:'/nhapkho'}}),redirect:'error',signal:AbortSignal.timeout(60000)});
     const outcome=await result.json().catch(()=>null);
     if(!result.ok||outcome?.status!=='sent')throw Error('TELEGRAM_INBOUND_SMOKE_FAILED');
     console.log('QV_TELEGRAM_INBOUND_MENU_SENT');
     const set=await telegramCall('setWebhook',{url:webhookUrl,secret_token:webhookSecret,allowed_updates:['message','callback_query'],max_connections:5,drop_pending_updates:false});
     if(set!==true)throw Error('TELEGRAM_WEBHOOK_SETUP_FAILED');
     const updated=await telegramCall('getWebhookInfo');
     if(updated?.url!==webhookUrl||!updated.allowed_updates?.includes('callback_query'))throw Error('TELEGRAM_WEBHOOK_SETUP_FAILED');
     const commands=await telegramCall('setMyCommands',{commands:[{command:'tonkho',description:'Xem báo cáo tồn kho hiện tại'},{command:'nhapkho',description:'Nhập kho có xác nhận'},{command:'help',description:'Xem hướng dẫn sử dụng'},{command:'start',description:'Khởi động BOT'}]});
     if(commands!==true)throw Error('TELEGRAM_COMMAND_MENU_FAILED');
     console.log('QV_TELEGRAM_INBOUND_ACTIVE');
    }
   }
   if(process.env.VERCEL_ENV==='production'&&webhookSecret){
    const hook=await telegramCall('getWebhookInfo');
    const member=await telegramCall('getChatMember',{chat_id:group,user_id:me.id}).catch(()=>null);
    console.log('QV_GROUP_BALANCE_MODE',me.can_read_all_group_messages||member?.status==='administrator'?'PHOTO':'COMMAND',process.env.QV_FINANCE11==='true');
    console.log('QV_HOOK_HEALTH',JSON.stringify({pending:hook.pending_update_count,lastErrorAt:hook.last_error_date||null,messages:!hook.allowed_updates?.length||hook.allowed_updates.includes('message')}));
    if(hook.url!==webhookUrl||hook.allowed_updates?.length&&!hook.allowed_updates.includes('callback_query'))throw Error('TELEGRAM_CALLBACK_DISABLED');
    const scope={type:'chat',chat_id:manager};
    const matches=list=>list.length===ownerCommands.length&&ownerCommands.every((v,i)=>v.command===list[i].command&&v.description===list[i].description);
    if(!matches(await telegramCall('getMyCommands',{scope})))await telegramCall('setMyCommands',{scope,commands:ownerCommands});
    if(!matches(await telegramCall('getMyCommands',{scope})))throw Error('TELEGRAM_COMMAND_MENU_FAILED');
    console.log('QV_OWNER_MENU_VERIFIED');
    if(process.env.QV_FINANCE11==='true'){
     if(!ownerCommands.some(c=>c.command==='khopphieu'))throw Error('MISSING_KHOPPHIEU');
     console.log('QV_KHOPPHIEU_OWNER_VERIFIED');
    }
    if(ownerCommands.some(c=>c.command==='napquy'))console.log('QV_TOPUP_COMMAND_VERIFIED');
    if(process.env.QV_FINANCE11==='true')console.log('QV_CHAT_CONFIG',!!process.env.DEEPSEEK_API_KEY?.trim(),ownerCommands.some(c=>c.command==='ai'),process.env.QV_PRIVATE_CHAT==='auto'?'auto':'command');
    if(process.env.QV_FINANCE11==='true'){
     // Only the manager in this group gets the balance command.
     const target={type:'chat_member',chat_id:group,user_id:Number(manager)};
     let inherited=[];
     for(const candidate of [target,...(['administrator','creator'].includes((await telegramCall('getChatMember',{chat_id:group,user_id:Number(manager)}).catch(()=>null))?.status)?[{type:'chat_administrators',chat_id:group}]:[]),{type:'chat',chat_id:group},{type:'all_group_chats'},{type:'default'}]){
      inherited=await telegramCall('getMyCommands',{scope:candidate});
      if(inherited.length)break;
     }
     const books=[{command:'dauky',description:'Nhập số dư đầu kỳ cho tài khoản mới'},{command:'phieuchi',description:'Tạo phiếu chi từ hóa đơn và chuyển khoản'},{command:'sodu',description:'Đối chiếu số dư · Trả lời ảnh ngân hàng'}];
     const commands=[...books,...inherited.filter(c=>!books.some(b=>b.command===c.command))];
     if(!commands.some(c=>c.command==='menu'))commands.push({command:'menu',description:'Mở menu chủ quán trong chat riêng'});
     const read=()=>telegramCall('getMyCommands',{scope:target});
     const same=list=>list.length===commands.length&&commands.every((c,i)=>list[i].command===c.command&&list[i].description===c.description);
     if(!same(await read()))await telegramCall('setMyCommands',{scope:target,commands});
     if(!same(await read()))throw Error('TELEGRAM_BALANCE_MENU_FAILED');
     console.log('QV_GROUP_SODU_VERIFIED QV_BOOK_MENU_OK QV_GROUP_OWNER_MENU_VERIFIED');
    }
   }
   const testCommit=process.env.TELEGRAM_TEST_COMMIT;
   if(testCommit&&/^[a-f0-9]{40}$/.test(testCommit)&&testCommit===process.env.VERCEL_GIT_COMMIT_SHA&&process.env.VERCEL_ENV==='production'){
    const text='✅ QUÁN VUÔNG — KẾT NỐI TELEGRAM THÀNH CÔNG\nTin nhắn kiểm tra kết nối BOT Kho & Đơn hàng. Đây không phải đơn hàng thật.';
    for(const [chat_id,type] of [[group,'group'],[manager,'private']]){
     try{
      const sent=await telegramCall('sendMessage',{chat_id,text});
      if(!sent?.message_id)throw Error('TELEGRAM_NO_MESSAGE_ID');
      console.log('QV_TELEGRAM_TEST_SENT '+type);
     }catch{console.warn('QV_TELEGRAM_TEST_FAILED '+type);}
    }
   }
  }
 }catch(e){
  const code=/^TELEGRAM_[A-Z_0-9]+$/.test(e?.message||'')?e.message:'TELEGRAM_CHECK_ERROR';
  console.warn('QV_TELEGRAM_VERIFY_FAILED '+code);
  // Existing website availability must not depend on Telegram.
 }
}
if(process.env.VERCEL_ENV==='production'&&!process.exitCode){
 const {directory}=await import('../server/comp-picker.js');
 try{
  const customers=await directory(process.env);
  if(customers.some(c=>!c.id))throw Error();
  console.log('QV_51_ACTIVE_CUSTOMERS_OK',customers.length);
 }catch{console.error('QV_51_DIRECTORY_UNAVAILABLE');process.exitCode=1}
}
if(process.env.VERCEL_ENV==='production'&&!process.exitCode){
 const {compMessages}=await import('../server/comp-messages.js');
 const {randomUUID}=await import('node:crypto');
 const chatId='check-'+randomUUID();
 const send=async(method,p)=>({message_id:1,text:p.text,from:{id:process.env.TELEGRAM_BOT_TOKEN.split(':')[0],is_bot:true}});
 const ctx={env:process.env,send,chatId};
 const original='QV · cbqty · check\nNhập số lượng\n{"test":true}';
 const reply=await (await compMessages(ctx)).deliver('sendMessage',{text:original});
 const restored=await compMessages({...ctx,m:{reply_to_message:reply}});
 if(reply.text!=='🎁 Cấp bù hàng lỗi\nNhập số lượng'||restored?.m.reply_to_message.text!==original)throw Error('COMP_CACHE_FAILED');
 console.log('QV_51_CLEAN_REPLY_OK');
}

// Read-only quantity screen probe. Never send a message or submit the preview.
if(process.env.VERCEL_ENV==='production'&&!process.exitCode){
 const {ownerPanel}=await import('../server/telegram-owner.js');
 const {googleRpc}=await import('../server/google-data.js');
 const {randomInt}=await import('node:crypto');
 const env=process.env,chatId=env.TELEGRAM_MANAGER_CHAT_ID;
 let message,seq=randomInt(1000000000,2000000000);
 const sent=async(method,p)=>{
  if(method==='sendMessage')message={...p,message_id:++seq,from:{is_bot:true,id:env.TELEGRAM_BOT_TOKEN.split(':')[0]}};
  return message;
 };
 const rpc=p=>{
  if(!['master','f11_read','comp_preview','snapshot'].includes(p.op))throw Error('UNEXPECTED_OP');
  return googleRpc(p);
 };
 const tap=async data=>{
  if(!data||data.startsWith('q:cbok:'))throw Error('NO_PICKER');
  await ownerPanel({env,chatId,send:sent,rpc,callback:{id:'probe',data,message}});
  return message.reply_markup.inline_keyboard?.flat()||[];
 };
 const users=await tap('q:capbu');
 const customer=users.find(b=>b.callback_data.startsWith('q:cbuser:'));
 if(customer){
  const items=await tap(customer.callback_data);
  const product=items.find(b=>b.callback_data.startsWith('q:cbcart:i')&&/^Xôi chín/i.test(b.text));
  if(product){
   const buttons=await tap(product.callback_data);
   const qty=buttons.find(b=>b.callback_data.startsWith('q:cbcart:set:'));
   await tap(qty?.callback_data);
   await ownerPanel({env,chatId,send:sent,rpc,m:{text:'2',reply_to_message:message}});
   if(message.reply_markup.inline_keyboard?.[0]?.[0]?.callback_data.startsWith('q:cbok:'))console.log('QV_CB_QUANTITY_CONFIRM_OK');
   else if(message.text.includes('Thiếu tồn'))console.log('QV_CB_QUANTITY_STOCK_BLOCKED',message.text.match(/Tồn [0-9.,]+ kg|Chưa xác định tồn/g));
   else throw Error('CB_CONFIRM_MISSING');
  }
 }
}
