import {deepseekIntent} from './deepseek.js';
import {formatStockReport} from '../telegram-stock.js';
import {extractDraft} from './intake.js';
import {createHmac} from 'node:crypto';
import {messageId,foldPayload} from '../telegram-finance.js';
import {finance11,view} from './service.js';
import {card,buttons} from './worker.js';

export const actions=['taichinh','congno','canhbao','info','evidence','explain','requestExtension','resolve','payment','finput','fconfirm','quyettoan','quytien','caubinhtc','soquy'];
const usage={
 settle:'Mã nghĩa vụ | số đồng | mã quỹ | nội dung | mã ngân hàng nếu có',
 accept:'Mã chuyển | mã quỹ nhận',
 transfer:'Mã quỹ chi | mã quỹ nhận | số đồng | nội dung | mã ngân hàng nếu có',
 count:'Mã quỹ | số kiểm đếm | nội dung',
 bill:'Số tiền | mã chứng từ | nội dung | mã danh mục | hạn ISO có múi giờ',

 proposal:'Gõ Thu hoặc Chi, số tiền và nội dung. Ví dụ Chi 350k mua trứng. Phiếu chờ duyệt, chưa ghi tiền.',
 evidence:'Gửi mã chứng từ hoặc liên kết riêng tư. Chứng từ chưa xác nhận không giảm nợ.',
 explain:'Nhập giải trình',requestExtension:'Nhập hạn đề nghị và lý do',resolve:'Nhập kết quả kiểm tra để duyệt đóng',
 payment:'Nhập số đồng | mã quỹ | nội dung | mã ngân hàng nếu có',
 close:'Ngày chốt dạng YYYY-MM-DD',
 rule:'Mã quy tắc | cấu hình JSON đã duyệt',
 expense:'Số đồng | mã quỹ | nội dung | mã chứng từ | mã danh mục | mã ngân hàng nếu có',
 income:'Số đồng | mã quỹ | nội dung | mã chứng từ | mã danh mục | mã ngân hàng nếu có'
};
export async function panel({loadStock,action,arg,part,prompt,m,callback,chatId,env,rpc,say,ask,clear,btn}){
 const user={id:'tg:'+chatId,owner:true};
 const sign=(stamp,text)=>createHmac('sha256',env.TELEGRAM_WEBHOOK_SECRET).update(JSON.stringify([chatId,stamp,text])).digest('base64url').slice(0,24);
 if(action==='fconfirm'){
  const text=callback?.message?.text;
  if(!text||!/^\d{13}$/.test(arg)||Math.abs(Date.now()-Number(arg))>600000||sign(arg,text)!==part)return say('Phiếu hết hạn hoặc bị thay đổi.');
  await clear();
  const res=await finance11(rpc,user,'telegram',JSON.parse(text.split('\n').at(-1)),true);
  return say(res.duplicate?'Đã ghi trước đó.':'Đã ghi · '+res.id);
 }
 const db=await rpc({op:'f11_read'});
 const branches=db.branches.filter(b=>b.active);
 if(['taichinh','congno','quyettoan','quytien','caubinhtc','soquy','canhbao'].includes(action)&&!arg){
  return say(branches.length?'Chọn cơ sở':'Cần cấu hình cơ sở.',branches.map(b=>[btn(action+':'+b.id,b.name)]));
 }
 if(action==='finput'&&arg)return ask('finput',arg,usage[part]+(part==='proposal'&&process.env.DEEPSEEK_API_KEY?'\nGõ AI trước câu hỏi về doanh thu hôm nay, công nợ, quỹ, cảnh báo, tồn kho toàn hệ thống hoặc khoản thu chi để gửi nội dung cho DeepSeek (tốn phí API). Không gửi dữ liệu cá nhân.':'')+'\n'+part);
 if(['taichinh','congno','quyettoan','quytien','caubinhtc','soquy','canhbao'].includes(action)){
  const v=view(db,user,{branch:arg},Date.now());
  if(action==='taichinh'){
   const r=v.report;
   if(!r)return say('Cần cấu hình ngày kinh doanh.');
   const cash=n=>n==null?'Chưa đủ dữ liệu':n.toLocaleString('vi-VN')+'đ';
   return say([arg+' · '+v.today,'Doanh thu '+cash(r.revenue),'Thực nhận '+cash(r.received),'Vào '+cash(r.receipts)+' · Ra '+cash(r.payouts),'Giá vốn '+cash(r.costs),'Lợi nhuận '+cash(r.profit)].join('\n'),[[btn('soquy:'+arg,'Ghi sổ'),btn('congno:'+arg,'Công nợ')]]);
  }
  if(action==='congno'){
   const lines=v.obligations.filter(o=>o.due||o.excess).map(o=>[o.type==='close'?'Trả bếp':o.type==='bill'?'Phải trả':'Phải thu',o.customer||o.note||o.day,o.id,'Còn '+o.due+'đ · Thừa '+o.excess+'đ'].join(' · '));
   lines.push(...v.pending.map(t=>'Chờ bếp xác nhận · '+t.id+' · '+t.amount+'đ'));
   return say(lines.join('\n').slice(0,3800)||'Không có nợ mở.',[[btn('finput:'+arg+':settle','Ghi thanh toán'),btn('finput:'+arg+':accept','Bếp nhận')],[btn('finput:'+arg+':bill','Thêm khoản phải trả')]]);
  }
  if(action==='quytien')return say(v.funds.map(f=>f.name+' · '+f.balance+'đ · '+f.id).join('\n')||'Cần cấu hình quỹ.',[[btn('finput:'+arg+':count','Đối soát'),btn('finput:'+arg+':transfer','Chuyển quỹ')]]);
  if(action==='soquy')return say('Ghi sổ '+arg,[[btn('finput:'+arg+':income','Thu khác'),btn('finput:'+arg+':expense','Chi phí')],[btn('finput:'+arg+':proposal','Nhập nhanh / Hỏi AI')]]);
  if(action==='canhbao'){
   const open=v.alerts.filter(i=>i.status==='open');
   return say('Đang xử lý '+open.length+' · Cần cấu hình '+v.rules.filter(r=>r.state==='Cần cấu hình').length,open.slice(0,15).map(i=>[btn('info:'+i.id,i.code+' '+String(i.sourceId).slice(0,30))]));
  }
  const type=action==='quyettoan'?'close':'rule';
  return ask('finput',arg,usage[type]+'\n'+type);
 }
 const ref=prompt?.[2]||arg;
 const issue=db.journal.find(e=>e.id===ref&&e.type==='open');
 const branch=issue?.branch||ref;
 const v=view(db,user,{branch},Date.now()),item=v.alerts.find(i=>i.id===ref);
 if(action==='info'&&item)return say(card(item),[],{reply_markup:buttons(item)});
 if(callback&&item&&usage[action])return ask(action,ref,usage[action]);
 if(!prompt)return say('Mở lại thao tác.');
 const attachment=action==='evidence'&&m?.photo?.at(-1)?.file_id;
 if(!m?.text&&!attachment)return say('Chưa có tích hợp đọc tự động. Vui lòng nhập văn bản.');
 const message=attachment?'Telegram photo '+attachment:m.text;
 const type=action==='finput'?m.reply_to_message.text.split('\n').at(-1):action;
 const x={type,branch,id:messageId(chatId,m),confirmed:true,revision:db.revision};
 const [a,b,c,d,f,g]=message.split('|').map(s=>s.trim());
 if(type==='settle'){
  const o=v.obligations.find(r=>r.id===a);
  if(!o)return say('Mã nghĩa vụ không hợp lệ.');
  Object.assign(x,{type:o.type==='close'?'remit':'payment',amount:Number(b),[o.type==='bill'||o.type==='close'?'from':'to']:c,ref:o.id,expected:o.due,note:d,bankRef:f});
 }
 else if(type==='accept')Object.assign(x,{ref:a,to:b});
 else if(type==='count')Object.assign(x,{fund:a,amount:b?Number(b):null,note:c});
 else if(type==='transfer')Object.assign(x,{from:a,to:b,amount:Number(c),note:d,bankRef:f});
 else if(type==='bill')Object.assign(x,{amount:Number(a),document:b,note:c,category:d,dueAt:f?Date.parse(f):undefined});
 else if(type==='proposal'){
  const ai=/^ai\s+/i.test(message.trim());
  if(ai&&!process.env.DEEPSEEK_API_KEY)return say('Chưa cấu hình DeepSeek. Dùng mẫu Chi 350k tiền điện.');
  try{
   const text=ai?message.trim().slice(2).trim():message;
   const intent=ai?await deepseekIntent({kind:'text',text}):null;
   if(intent?.type==='stock')return say('Toàn hệ thống\n'+formatStockReport(await loadStock()),[],{parse_mode:'HTML'});
   const route=new Map([['report','taichinh'],['debt','congno'],['funds','quytien'],['alerts','canhbao']]).get(intent?.type);
   if(route){
    // Only internal read handlers. Ignore model-supplied branch, amounts and commands.
    return panel({action:route,arg:branch,chatId,env,rpc,btn,say:body=>say(('Cơ sở '+branch+' · Tổng quan\n'+body).slice(0,4000))});
   }
   x.draft=await extractDraft({kind:'text',text},ai?async()=>intent:undefined);
  }catch{return say('Chưa tạo được phiếu. Hãy nhập theo mẫu Chi 350k tiền điện.')}
 }
 else if(type==='close')x.day=a;
 else if(type==='rule'){x.code=a;x.config=JSON.parse(b)}
 else if(['expense','income'].includes(type))Object.assign(x,{amount:Number(a),[type==='expense'?'from':'to']:b,note:c,document:d,category:f,bankRef:g});
 else if(type==='payment'){
  const o=v.obligations.find(o=>o.id===item?.sourceId);
  if(!o||o.type==='close')return say('Mở quyết toán trên website để đối chiếu hai chiều.');
  Object.assign(x,{amount:Number(a),[o.type==='bill'?'from':'to']:b,note:c,ref:o.id,expected:o.due,bankRef:d});
 }else if(item&&usage[type])Object.assign(x,{ref,note:message});
 else return say('Dữ liệu không hợp lệ.');
 if(type==='accept'&&!v.pending.some(t=>t.id===a))return say('Không có khoản chuyển đang chờ.');
 if(type==='bill'&&f&&!Number.isFinite(x.dueAt))return say('Hạn không hợp lệ.');
 const stamp=String(Date.now()),text=['Kiểm tra · '+branch+' · '+type,type==='proposal'?message+'\nPhiếu nháp · '+(x.draft.type==='expense'?'Chi':'Thu')+' '+x.draft.amount.toLocaleString('vi-VN')+'đ · '+x.draft.note+' · chưa ghi sổ':type==='accept'?'Nhận '+v.pending.find(t=>t.id===a).amount+'đ · '+message:attachment?'Ảnh chứng từ · chưa xác nhận tiền':message,'Xác nhận trong 10 phút',JSON.stringify(x)].join('\n');
 if(text.length>4000)return say('Nội dung quá dài.');
 return say(text,[[btn('fconfirm:'+stamp+':'+sign(stamp,text),'Xác nhận'),btn('cancel','Hủy')]],foldPayload(text));
}
