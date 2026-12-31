// Owner-only, allowlisted read commands or draft entry points. No write callbacks.
const fold=t=>t.normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/gi,'d').toLowerCase().trim().replace(/\s+/g,' ').replace(/[.!?]+$/,'');
const prompts={
 in:'Phiếu thu · Bạn thu của ai, bao nhiêu và vì việc gì?',
 out:'Phiếu chi · Bạn chi cho ai, bao nhiêu và vì việc gì?',
 stock:'Nhập kho · Bạn nhập mặt hàng nào, số lượng và đơn vị bao nhiêu?'
};
const views={tonkho:'Tồn kho',quytien:'Số dư quỹ',donhang:'Đơn hàng',congno:'Công nợ',phieucho:'Phiếu chờ',doanhthu:'Doanh thu',canhbao:'Cảnh báo',taichinh:'Tài chính'};
const aliases=new Map([
 ['kho','tonkho'],['ton kho','tonkho'],['quy','quytien'],['so du','quytien'],['so du quy','quytien'],['con bao nhieu tien','số dư quỹ hiện tại'],
 ['don hang','donhang'],['cong no','congno'],['phieu dang treo','phieucho'],['phieu treo','phieucho'],['phieu cho','phieucho'],
 ['doanh thu','doanhthu'],['doanh so','doanhthu'],['hom nay ban the nao','doanhthu'],['canh bao','canhbao'],['co gi bat thuong khong','canhbao'],['tai chinh','taichinh'],
 ['ai dang no minh','ai đang nợ quán'],['minh dang no ai','danh sách công nợ phải trả']
]);
export async function interpretOwner(m,callback,env,send,chatId){
 const button=callback?.data?.match(/^intent:(\w+)$/)?.[1];
 if(button&&!Object.hasOwn(views,button)&&!Object.hasOwn(prompts,button))return;
 if(button)await send('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{});
 if(!button&&(!m?.text||m.text.length>600||m.forward_origin||m.via_bot||m.quote||m.external_reply||m.sender_chat||m.text.trim().startsWith('/')))return;
 const parent=m?.reply_to_message;
 const previous=parent?.from?.is_bot&&String(parent.from.id)===env.TELEGRAM_BOT_TOKEN.split(':')[0]&&String(parent.chat?.id)===chatId&&Object.keys(prompts).find(k=>parent.text===prompts[k]);
 if(parent&&!previous&&!(parent.from?.is_bot&&String(parent.from.id)===env.TELEGRAM_BOT_TOKEN.split(':')[0]&&/^(Bạn muốn kiểm tra mục nào|Bạn muốn làm nghiệp vụ nào)/.test(parent.text)))return;
 const say=async(text,markup)=>{await send('sendMessage',{chat_id:chatId,text,reply_markup:markup,protect_content:true});return true};
 const route=text=>({...m,text,reply_to_message:undefined});
 const raw=m?.text?.trim()||'',q=fold(raw).replace(/^(?:giup toi |cho toi |ban )/,'').replace(/ (?:giup toi|cho toi|nhe|di)$/,'');
 if(previous&&/^(huy|bo qua|thoi)$/.test(q))return say('Đã hủy. Chưa ghi dữ liệu.');
 if(/^(?:kiem tra |xem )?phieu (?:vua roi|gan nhat)$/.test(q))return route('/phieucho');
 const view=button||aliases.get(q.replace(/^(?:kiem tra|xem|bao cao) /,''));
 if(view&&!Object.hasOwn(prompts,view))return route(Object.hasOwn(views,view)?'/'+view:view);
 const pick=(k)=>({text:views[k]||({in:'Phiếu thu',out:'Phiếu chi',stock:'Nhập kho'})[k],callback_data:'intent:'+k});
 if(/^(kiem tra|xem|bao cao|kiem tra nay|kiem tra gi)$/.test(q))return say('Bạn muốn kiểm tra mục nào? Gõ tên mục hoặc chọn bên dưới.',{inline_keyboard:[['tonkho','quytien'],['donhang','congno'],['phieucho','doanhthu'],['canhbao','taichinh']].map(row=>row.map(pick))});
 if(/^(lap |tao |xuat )?(phieu|giao dich|thu chi|phieu thu chi|lam nhu hom qua)$/.test(q))return say('Bạn muốn làm nghiệp vụ nào?',{inline_keyboard:[['in','out','stock'].map(pick)]});
 const kind=button||(/^(?:tao |lap |xuat )?(?:phieu )?thu$/.test(q)?'in':/^(?:tao |lap |xuat )?(?:phieu )?chi$/.test(q)?'out':/^(?:tao |lap )?(?:phieu )?nhap kho$/.test(q)?'stock':null);
 if(kind)return say(prompts[kind],{force_reply:true,selective:true});
 if(/^nhap (?:kho |\d)/.test(q)||previous==='stock'&&!/^(chi|thu|phieu) /.test(q)){
  if(raw.includes('?'))return;
  const list=raw.replace(/^nh[aậ]p\s+(?:kho\s+)?/iu,'').split(/\r?\n|;|,(?!\d)/iu).map(s=>s.trim()).filter(Boolean);
  return route('/nhapkho\n'+list.join('\n'));
 }
 if(/^(?:kiem tra|xem) (?:lai )?phieu (thu|chi)$/.test(q))return route('/phieucho');
 if(/^kiem tra\b/.test(q)&&!/[0-9]/.test(q)&&!/(no |quy |tai khoan|ton kho|so du)/.test(q))return say('Bạn muốn kiểm tra mục nào?',{inline_keyboard:[['tonkho','quytien'],['donhang','congno'],['phieucho','doanhthu'],['canhbao','taichinh']].map(row=>row.map(pick))});
 if(previous){
  if(!/\d/.test(raw))return say(prompts[previous],{force_reply:true});
  if(/^(?:chi|thu|lap|tao|xuat|phieu) /.test(q))return route(raw);
  return route((previous==='in'?'Thu ':'Chi ')+raw);
 }
}
