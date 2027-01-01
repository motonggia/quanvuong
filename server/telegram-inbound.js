import {pricingReply,pricingPrompt,pricedCommit} from './inbound-pricing.js';
import {createHash} from 'node:crypto';
import {googleRpc} from './google-data.js';
import {notifyZaloInbound} from './zalo.js';
const normalize=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').trim().replace(/\s+/g,' ');
const qnum=s=>{if(!/^\d{1,7}(?:[.,]\d{1,3})?$/.test(String(s)))throw Error('INVALID_INBOUND');return Number(String(s).replace(',','.'))};
const n=x=>Number(x).toLocaleString('vi-VN',{maximumFractionDigits:3});
const find=(stock,name)=>{
 const v=normalize(name),exact=stock.filter(s=>normalize(s.sku)===v||normalize(s.name)===v);
 const candidates=exact.length?exact:stock.filter(s=>normalize(s.name).startsWith(v+' ')||normalize(s.name).startsWith(v+' ('));
 if(candidates.length!==1)throw Error('PRODUCT_NOT_UNIQUE');
 return candidates[0];
};
const matchesUnit=(item,u)=>[item.unit,...(item.aliases||[])].some(a=>normalize(a)===normalize(u));
function validateLine(item,quantity,counted,unit){
 if(unit&&!matchesUnit(item,unit))throw Error('UNIT_MISMATCH');
 if(!Number.isFinite(quantity)||quantity<=0||quantity>1000000||Number(quantity.toFixed(item.decimals))!==quantity)throw Error('INVALID_INBOUND');
 if(item.current===null||item.current===undefined||item.current===''){
  if(counted===null)throw Error('COUNT_REQUIRED');
  if(!Number.isFinite(counted)||counted<0||counted>1000000||Number(counted.toFixed(item.decimals))!==counted)throw Error('INVALID_COUNT');
 }else if(counted!==null)throw Error('COUNT_NOT_ALLOWED');
 return {sku:item.sku,quantity,counted};
}
const unitRe='[^0-9| ]+';
const amountRe=new RegExp('^(\\d{1,7}(?:[.,]\\d{1,3})?)\\s*('+unitRe+')?\\s*(?:\\|\\s*(?:tồn trước|ton truoc)\\s*(\\d{1,7}(?:[.,]\\d{1,3})?)\\s*('+unitRe+')?)?$','i');
export function parseAmount(text,item){
 const m=String(text||'').trim().match(amountRe);
 if(!m)throw Error('INVALID_INBOUND');
 if(m[4]&&!matchesUnit(item,m[4]))throw Error('UNIT_MISMATCH');
 return validateLine(item,qnum(m[1]),m[3]?qnum(m[3]):null,m[2]);
}
export function parseInbound(text,stock){
 const input=String(text||'').trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 if(!input.length||!(/^\/nhapkho(?:@[a-z0-9_]+)?$/i.test(input[0])||normalize(input[0])==='nhap kho'))throw Error('INVALID_INBOUND');
 const lines=input.slice(1);if(!lines.length||lines.length>100)throw Error('INVALID_INBOUND');
 const results=[],seen=new Set();
 for(const l of lines){
  const leading=l.match(/^(\d{1,7}(?:[.,]\d{1,3})?)\s*(.+)$/);
  if(leading){
   const [,amount,rest]=leading;
   const [unit,...name]=rest.trim().split(/\s+/);
   const withUnit=name.length&&stock.some(x=>matchesUnit(x,unit));
   const item=find(stock,withUnit?name.join(' '):rest.trim());
   if(seen.has(item.sku))throw Error('DUPLICATE_PRODUCT');
   seen.add(item.sku);results.push(parseAmount(amount+(withUnit?' '+unit:''),item));continue;
  }
  const m=l.match(/^(.*?)\s+(\d{1,7}(?:[.,]\d{1,3})?\s*(?:[^0-9| ]+)?\s*(?:\|\s*(?:tồn trước|ton truoc)\s*\d{1,7}(?:[.,]\d{1,3})?\s*(?:[^0-9| ]+)?)?)$/i);
  if(!m)throw Error('INVALID_INBOUND');
  const item=find(stock,m[1]);if(seen.has(item.sku))throw Error('DUPLICATE_PRODUCT');seen.add(item.sku);
  results.push(parseAmount(m[2],item));
 }
 return results;
}
const errors={
 PRICING_UNAVAILABLE:'Chưa kết nối được giá nhập và công nợ. Chưa ghi kho.',
 INVALID_PRICE:'Trả lời lại tin GIÁ NHẬP. Ghi tên NCC | đơn giá từng món cách nhau bằng ; | nợ, không nợ hoặc số tiền trả.',
 FUND_REQUIRED:'Cần một quỹ CHI ngân hàng duy nhất cùng cơ sở.',
 INVALID_INBOUND:'Nội dung chưa đúng.',
 PRODUCT_NOT_UNIQUE:'Không xác định đúng mặt hàng. Anh dùng mã trên /tonkho hoặc chọn /nhapkho.',
 DUPLICATE_PRODUCT:'Một mặt hàng xuất hiện nhiều lần. Anh gộp số lượng thành một dòng.',
 UNIT_MISMATCH:'Sai đơn vị mặt hàng.',
 COUNT_REQUIRED:'Mặt hàng chưa có tồn xác định. Hãy kiểm kê thực tế trước khi nhập.',
 COUNT_NOT_ALLOWED:'Mặt hàng đã có tồn xác định, không nhập thêm tồn kiểm kê.',
 INVALID_COUNT:'Số kiểm kê không hợp lệ.',
 STOCK_CHANGED:'Tồn kho đã thay đổi kể từ lúc xem trước. Không ghi nhập. Anh tạo phiếu mới để kiểm tra lại.',
 DRAFT_EXPIRED:'Phiếu đã hết hạn. Anh tạo phiếu mới.',
 DRAFT_NOT_FOUND:'Phiếu không còn hiệu lực. Anh tạo phiếu mới.',
 STOCK_UNAVAILABLE:'Mặt hàng chưa được cấu hình hoặc đã ngừng sử dụng.',
 REQUEST_CONFLICT:'Phiếu không khớp với phiên hiện tại. Anh tạo lại phiếu.'
};
export async function processInbound({message,callback,chatId,manager,loadStock,send,rpc=googleRpc,mirror=notifyZaloInbound,env=process.env}){
 const data=callback?.data||'',text=String(message?.text||'').trim(),isImport=/^\/nhapkho(?:@[a-z0-9_]+)?(?:\s|$)/i.test(text)||normalize(text.split(/\r?\n/)[0])==='nhap kho';
 const prompt=message?.reply_to_message,matchPrompt=prompt?.from?.is_bot===true&&String(prompt.from.id||'')===env.TELEGRAM_BOT_TOKEN?.split(':')[0]&&String(prompt.text||'').match(/^NHẬP KHO \[([A-Za-z0-9_-]{1,40})\]/);
 const price=prompt?.from?.is_bot&&String(prompt.from.id)===env.TELEGRAM_BOT_TOKEN?.split(':')[0]&&prompt.text?.match(/^GIÁ NHẬP #([a-f0-9]{32})/);
 if(!price&&!isImport&&!matchPrompt&&!data.startsWith('nk:'))return null;
 const sendText=async(message,reply_markup)=>{const r=await send('sendMessage',{chat_id:chatId,text:message,...(reply_markup?{reply_markup}:{})});if(!r?.message_id)throw Error('TELEGRAM_NO_MESSAGE_ID')};
 const base={actor:manager,chat:chatId};
 const showMenu=async stock=>{
  const owner=chatId===manager&&manager===env.TELEGRAM_MANAGER_CHAT_ID;
  if(!owner&&!stock.length)return sendText('Hãy thêm mặt hàng trong Bảng giá trước khi nhập kho.');
  if(owner){
   const {data}=await rpc({op:'master'});
   const hidden=new Set(data.items.filter(i=>i.inboundHidden).map(i=>i.sku));
   stock=stock.filter(i=>!hidden.has(i.sku));
  }
  const rows=stock.map(s=>[{text:s.name+' ('+s.unit+')',callback_data:'nk:p:'+s.sku}]);
  if(owner)rows.push([{text:'➕ Thêm sản phẩm',callback_data:'q:nkadd'},{text:'➖ Bớt sản phẩm',callback_data:'q:nklist'}]);
  return sendText('📦 NHẬP KHO — Chọn mặt hàng\nHoặc gửi “Nhập kho” rồi mỗi dòng ghi tên mặt hàng và số lượng.',{inline_keyboard:rows});
 };
 try{
  if(price){await pricingReply(price[1],text,base,rpc,sendText);return 'sent'}
  if(callback){
   await send('answerCallbackQuery',{callback_query_id:callback.id});
   if(data==='nk:menu'){await showMenu(await loadStock());return 'sent';}
   if(/^nk:p:([A-Za-z0-9_-]{1,40})$/.test(data)){
    const sku=data.split(':')[2],stock=await loadStock(),item=stock.find(x=>x.sku===sku);
    if(!item)throw Error('STOCK_UNAVAILABLE');
    const missing=item.current===null||item.current===undefined||item.current==='';
    await sendText('NHẬP KHO ['+sku+'] '+item.name+'\nĐơn vị: '+item.unit+'\nTồn hiện tại: '+(missing?'Chưa xác định':n(item.current)+' '+item.unit)+'\n'+(missing?'Kiểm kê trước khi nhập, trả lời ví dụ: 2 | tồn trước 5':'Trả lời số lượng nhập, ví dụ: 2'),{force_reply:true,selective:true});
    return 'sent';
   }
   if(/^nk:edit:[a-f0-9]{32}$/.test(data)){
    const id=data.split(':')[2];await pricingPrompt(id,await rpc({op:'inbound_quote',id,...base}),sendText);return 'sent';
   }
   if(/^nk:(ok|no):[a-f0-9]{32}(?::[a-f0-9]{16})?$/.test(data)){
    const [,action,id,token]=data.split(':');
    if(action==='no'){const cancelled=await rpc({op:'inbound_cancel',id,...base});await sendText(cancelled.committed?'Phiếu đã được ghi nhập kho, không thể hủy bằng nút này.':'Đã hủy phiếu nhập. Không thay đổi tồn kho.');return 'sent';}
    const req={op:'inbound_commit',id,...base};
    const r=token?await pricedCommit({rpc,env,chatId:manager,send},{...req,token}):await rpc(req);
    const state=await mirror(id,{rpc,env});
    const note=state==='sent'?'\nZalo: Đã gửi.':state==='not_configured'?'':state==='retry'?'\nZalo: Chờ gửi lại; bấm xác nhận đúng phiếu để thử lại, không nhập trùng.':state==='unknown'||state==='failed'?'\nZalo: Chưa xác nhận gửi.': '';
    if(r.duplicate){await sendText('Phiếu '+r.id+' đã được ghi trước đó. Không nhập trùng.'+note);return 'sent';}
    await sendText('✅ ĐÃ NHẬP KHO\nMã phiếu: '+r.id+'\n'+r.lines.map(l=>'• '+l.name+': +'+n(l.quantity)+' '+l.unit+' | Tồn '+n(l.after)+' '+l.unit).join('\n')+note);
    return 'sent';
   }
   return 'ignored';
  }
  const stock=await loadStock();
  if(isImport&&!text.includes('\n')){
   await showMenu(stock);
   return 'sent';
  }
  const lines=matchPrompt?[parseAmount(text,find(stock,matchPrompt[1]))]:parseInbound(text,stock);
  const id=createHash('sha256').update('inbound:'+manager+':'+chatId+':'+String(message.message_id)).digest('hex').slice(0,32);
  if(!Number.isSafeInteger(message.message_id))throw Error('INVALID_INBOUND');
  const d=await rpc({op:'inbound_prepare',...base,id,lines,priced:env.QV_FINANCE11==='true'});
  if(env.QV_FINANCE11==='true'&&!d.parties)throw Error('PRICING_UNAVAILABLE');
  if(d.parties){await pricingPrompt(id,d,sendText);return 'sent'}
  await sendText('📋 XÁC NHẬN PHIẾU NHẬP KHO\n'+d.lines.map(l=>'• '+l.name+': '+n(l.before)+' + '+n(l.quantity)+' = '+n(l.after)+' '+l.unit+(l.counted!==null?' (đã nhập số kiểm kê)':'')).join('\n')+'\nChưa thay đổi kho. Phiếu hết hạn lúc '+new Date(d.expires).toLocaleTimeString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+'.',{inline_keyboard:[[{text:'✅ Xác nhận nhập kho',callback_data:'nk:ok:'+id},{text:'Hủy',callback_data:'nk:no:'+id}]]});
  return 'sent';
 }catch(e){
  const message=errors[e?.message]||'Chưa hoàn tất thao tác nhập kho. Nếu đã xác nhận, anh bấm lại đúng nút để kiểm tra phiếu; hệ thống chống ghi trùng.';
  await sendText('⚠️ '+message);
  return 'sent';
 }
}
