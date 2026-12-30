import {answerLocal} from './assistant-answers.js';
import {askModel} from './f11/assistant.js';
import {googleRpc} from './google-data.js';
import {messageId} from './telegram-finance.js';

const localPrefix='QUÁN VUÔNG · ';
const prefix='DeepSeek · QUÁN VUÔNG\n';
const sensitive=/(?:\d[ .-]*){8}|\b(?:otp|pin|password|mật khẩu|mã xác thực|api[ _-]?key|số tài khoản|stk)\b|sk-[\w-]{8,}|[\w.+-]+@[\w.-]+\.[a-z]{2,}/iu;
export async function privateChat({m,env,send,rpc=googleRpc,modelFetch=fetch}){
 const chatId=String(m?.chat?.id);
 if(m?.chat?.type!=='private'||chatId!==env.TELEGRAM_MANAGER_CHAT_ID||String(m.from?.id)!==chatId||m.from.is_bot!==false||
    !m.message_id||!m.text||m.forward_origin||m.via_bot||m.quote||m.external_reply||m.media_group_id||m.sender_chat)return false;
 const raw=m.text.trim(),match=raw.match(/^\/ai(?:@\w+)?(?:\s+([\s\S]+))?$/i);
 const parent=m.reply_to_message;
 if(parent&&(!parent.from?.is_bot||String(parent.from.id)!==env.TELEGRAM_BOT_TOKEN?.split(':')[0]||
   String(parent.chat?.id)!==chatId||(!parent.text?.startsWith(prefix)&&!parent.text?.startsWith(localPrefix))))return false;
 if(!match&&(raw.startsWith('/')||(!parent&&env.QV_PRIVATE_CHAT!=='auto')))return false;
 const text=match?(match[1]||''):raw;
 const respond=async answer=>{
  await send('sendMessage',{chat_id:chatId,text:answer,link_preview_options:{is_disabled:true},reply_parameters:{message_id:m.message_id,allow_sending_without_reply:true}});
  return true;
 };
 if(!text)return respond('Gõ /ai kèm câu hỏi để trò chuyện với DeepSeek. Không gửi thông tin cá nhân, ngân hàng hoặc mật khẩu.');
 if(text.length>600)return respond('Vui lòng rút gọn câu hỏi còn tối đa 600 ký tự.');
 if(sensitive.test(text)||/\b(?:cccd|cmnd|sđt|địa chỉ|số điện thoại|mật khẩu|khách hàng tên|họ tên)\s*[:=]?\s+\S/iu.test(text)||m.entities?.some(e=>['phone_number','email','text_mention','text_link'].includes(e.type)))return respond('Tin có thể chứa thông tin nhạy cảm. Hãy bỏ thông tin đó trước khi hỏi AI.');
 const answer=await answerLocal(text,rpc,env);
 if(answer)return respond(answer);
 if(parent?.text?.startsWith(localPrefix))return respond('Bạn hỏi rõ tên món, mã hàng hoặc nội dung cần tra nhé.');
 if(!env.DEEPSEEK_API_KEY?.trim())return respond('DeepSeek chưa được cấu hình.');
 const filtered=text.replace(/https?:\/\/\S+|@[\w.]+|\b[0-9a-f]{24,}\b/gi,'[đã ẩn]');
 let result;
 try{
  const db=await rpc({op:'f11_read'});
  const entry={id:messageId(chatId,m),branch:'system'};
  result=await askModel(rpc,db,entry,{text:filtered,previous:null},'tg:'+chatId,env,modelFetch,'chat');
 }catch(e){
  if(e.message==='AI_REPLAY')return true;
  const limit=['AI_LIMIT','AI_CONFIG'].includes(e.message);
  console.warn(limit?'QV_CHAT_LIMIT':'QV_CHAT_UNAVAILABLE');
  return respond(limit?'Đã dừng AI. Kiểm tra hạn mức và đơn giá DeepSeek.':'DeepSeek tạm thời chưa trả lời được. Bạn vẫn có thể dùng /menu.');
 }
 await respond(prefix+result);
 console.log('QV_PRIVATE_CHAT_SENT');
 return true;
}
