import {supplierWire} from '../inbound-pricing.js';
import {issueWire,bankEntry,wireEnabled} from './transfer-first.js';
import {similar,warning} from './bank-review.js';
import {topupButton} from './topup-bot.js';
import {fundLine,fundName,resolveFund} from './fund-labels.js';
import {menu,preview as previewReport} from '../reports/service.js';
import {chunks} from '../reports/format.js';
import {askModel,usageText,draftLines,analysisText} from './assistant.js';
import {formatStockReport} from '../telegram-stock.js';
import {extractDraft} from './intake.js';
import {createHmac} from 'node:crypto';
import {messageId,foldPayload} from '../telegram-finance.js';
import {finance11,view} from './service.js';
import {card,buttons} from './worker.js';

export const actions=['ncc','nccpay','reports','aiusage','collect','payvia','paidin','taichinh','congno','canhbao','info','evidence','explain','requestExtension','resolve','payment','finput','fplain','fconfirm','quyettoan','quytien','caubinhtc','soquy'];
const usage={
 settle:'Mã nghĩa vụ | số đồng | mã quỹ | nội dung | mã ngân hàng nếu có',
 accept:'Mã chuyển | mã quỹ nhận',
 transfer:'Mã quỹ chi | mã quỹ nhận | số đồng | nội dung | mã ngân hàng nếu có',
 count:'Mã quỹ | số kiểm đếm | nội dung',
 bill:'Số tiền | mã chứng từ | nội dung | mã danh mục | hạn ISO có múi giờ | mã phiếu nhập nếu mua chịu | mã nhà cung cấp (nếu có) | tên nhà cung cấp (nếu có)',

 proposal:'Gõ Thu hoặc Chi, số tiền và nội dung. Ví dụ Chi 350k mua trứng. Phiếu chờ duyệt, chưa ghi tiền.',
 evidence:'Gửi mã chứng từ hoặc liên kết riêng tư. Chứng từ chưa xác nhận không giảm nợ.',
 explain:'Nhập giải trình',requestExtension:'Nhập hạn đề nghị và lý do',resolve:'Nhập kết quả kiểm tra để duyệt đóng',
 payment:'Nhập số đồng | mã quỹ | nội dung | mã ngân hàng nếu có',
 close:'Ngày chốt dạng YYYY-MM-DD',
 rule:'Mã quy tắc | cấu hình JSON đã duyệt',
 expense:'Số đồng | mã quỹ | nội dung | mã chứng từ | mã danh mục | mã ngân hàng nếu có | người nộp/nhận nếu có',
 income:'Số đồng | mã quỹ | nội dung | mã chứng từ | mã danh mục | mã ngân hàng nếu có | người nộp/nhận nếu có'
};
const money=n=>n.toLocaleString('vi-VN')+'đ';
const balance=n=>n>0?'Còn nợ '+money(n):n<0?'Thừa '+money(-n):'Đã thanh toán đủ';
export async function panel({send,loadStock,action,arg,part,prompt,m,callback,chatId,env,rpc,say,ask,clear,btn}){
 const user={id:'tg:'+chatId,owner:true};
 const sign=(stamp,text)=>createHmac('sha256',env.TELEGRAM_WEBHOOK_SECRET).update(JSON.stringify([chatId,stamp,text])).digest('base64url').slice(0,24);
 let db;
 const supportsMemo=entry=>wireEnabled(env)&&['income','expense','payment','purchase'].includes(entry.type)&&!entry.photo20&&!entry.partner20&&!entry.reviewPending;
 if(action==='fconfirm'||action==='fplain'){
  const text=callback?.message?.text;
  if(!text||!/^\d{13}$/.test(arg)||Math.abs(Date.now()-Number(arg))>600000||sign(arg,text)!==part)return say('Phiếu hết hạn hoặc bị thay đổi.');
  const entry=JSON.parse(text.split('\n').at(-1));
  if(action==='fplain'){
   if(!supportsMemo(entry)||entry.memoOnly)return say('Lựa chọn không hợp lệ.');
   db=await rpc({op:'f11_read'});
   if(!bankEntry(db,entry))return say('Chỉ áp dụng cho quỹ ngân hàng.');
   const summary=text.split('\n').slice(1,-2).join('\n');
   return preview({...entry,memoOnly:true},summary+'\nKhông có số tài khoản · QR chỉ chứa nội dung CK',true);
  }
  if(entry.reviewPending){
   const {reviewPending,summary,...next}=entry;
   return preview({...next,review:reviewPending},summary,true);
  }
  let res;
  try{
   if(wireEnabled(env)&&['payment','transfer','income','expense','purchase'].includes(entry.type)&&bankEntry(await rpc({op:'f11_read'}),entry)){
    return await issueWire({chatId,env,rpc,send,memoOnly:entry.memoOnly},entry);
   }
   if(entry.memoOnly)return say('Không thể tạo QR. Chưa ghi sổ.');
   res=await finance11(rpc,user,'telegram',entry,true)}
  catch(err){
   if(err.message==='BANK_CONFLICT')return say('Mã giao dịch ngân hàng đã được ghi. Hãy đối chiếu lại.');
   if(['BALANCE_CHANGED','VERSION_CONFLICT'].includes(err.message))return say('Sổ đã thay đổi. Mở /congno để kiểm tra lại.');
   throw err;
  }
  await clear().catch(()=>{});
  if(entry.type==='payment'&&!res.duplicate)return say('Đã ghi · '+entry.ref+' · '+money(entry.amount)+' · '+balance(entry.expected-entry.amount)+'\nMã phiếu '+res.id);
  return say(res.duplicate?'Đã ghi trước đó.':'Đã ghi · '+res.id);
 }
 db=await rpc({op:'f11_read'});
 if(action==='reports'){
  if(!arg)return say('Xem trước toàn hệ thống · hôm nay',menu.map(([code,label])=>[btn('reports:'+code,label)]));
  const result=await previewReport(rpc,db,user,arg,Date.now());
  for(const text of chunks(result.text))await say(text);
  return true;
 }
 if(action==='aiusage'){
  try{return say(usageText(db))}catch{return say('Cần kiểm tra cấu hình đơn giá và hạn mức DeepSeek.')}
 }
 const token=(branch,o,f)=>sign('collect',[branch,o.id,o.due,f?.id]).slice(0,16);
 const unpaid=v=>v.obligations.filter(o=>o.type==='sale'&&o.due>0);
 if(action==='ncc'||action==='nccpay'){
  if(!arg)return say('Công nợ NCC · Chọn cơ sở',db.branches.filter(b=>b.active).map(b=>[btn('ncc:'+b.id,b.name)]));
  const bills=view(db,user,{branch:arg},Date.now()).obligations.filter(o=>o.type==='bill'&&o.party&&o.due>0);
  if(action==='nccpay'){
   const b=bills.find(o=>token(arg,o)===part);
   if(!b)return say('Nợ đã thay đổi. Mở lại Công nợ NCC.');
   try{return await supplierWire({rpc,env,chatId,send},db,b,b.due)}
   catch(e){return say(e.message==='WIRE_PENDING'?'Đã có phiếu chi chờ. Xem /phieucho.':'Chưa xác minh lập phiếu. Kiểm tra quỹ CHI và /phieucho.')}
  }
  const page=Number(part)||0;
  const buttons=bills.slice(page*10,page*10+10).map(o=>[btn('nccpay:'+arg+':'+token(arg,o),'Lập PC · '+o.party+' · '+o.document+' · '+money(o.due))]);
  if(page)buttons.push([btn('ncc:'+arg+':'+(page-1),'Trang trước')]);
  if(bills.length>(page+1)*10)buttons.push([btn('ncc:'+arg+':'+(page+1),'Trang sau')]);
  return say('Công nợ NCC · '+money(bills.reduce((s,b)=>s+b.due,0)),buttons);
 }
 if(['collect','payvia','paidin'].includes(action)){
  const branch=prompt?.[2]||arg;
  const v=view(db,user,{branch},Date.now());
  const [orderKey,fundKey]=(action==='paidin'?m.reply_to_message.text.split('\n').at(-1):part).split('.');
  const o=unpaid(v).find(r=>token(branch,r)===orderKey);
  const stale=()=>say('Đơn đã thay đổi. Mở /congno để kiểm tra lại.');
  if(!o&&action!=='payvia')return stale();
  const label=o&&o.id+' · '+(o.customer||'')+' · Còn '+money(o.due);
  const funds=v.funds.filter(f=>!f.archived&&['cash','bank'].includes(f.kind));
  const method=f=>(f.kind==='cash'?'Tiền mặt':'Chuyển khoản')+' · '+fundName(f,env);
  if(action==='collect'){
   if(!funds.length)return say('Cần tạo quỹ tiền mặt hoặc ngân hàng trước.');
   return say(label,funds.map(f=>[btn('payvia:'+branch+':'+token(branch,o,f),method(f))]));
  }
  const key=action==='paidin'?fundKey:part;
  let pair;
  if(action==='payvia'){
   for(const sale of unpaid(v)){
    const selected=funds.find(f=>token(branch,sale,f)===key);
    if(selected){pair=[sale,selected];break}
   }
  }else pair=[o,funds.find(f=>token(branch,o,f)===key)];
  if(!pair?.[1])return stale();
  const [sale,f]=pair;
  if(action==='payvia')return ask('paidin',branch,sale.id+' · Còn '+money(sale.due)+' · '+method(f)+'\nNhập số đồng thực nhận (một phần hoặc đủ)'+(f.kind==='bank'?' | mã giao dịch ngân hàng nếu có':'')+'\n'+token(branch,sale)+'.'+key);
  const fields=(m.text||'').split('|').map(x=>x.trim());
  const [raw,bankRef]=fields,amount=Number(raw);
  if(!/^[1-9][0-9]*$/.test(raw)||!Number.isSafeInteger(amount)||fields.length>(f.kind==='bank'?2:1)||bankRef&&!/^[a-z0-9._/-]{2,80}$/i.test(bankRef))return say('Chưa ghi tiền. Trả lời lại bằng số đồng nguyên'+(f.kind==='bank'?' | mã giao dịch ngân hàng nếu có':''));
  const entry={type:'payment',branch,id:messageId(chatId,m),confirmed:true,revision:db.revision,ref:o.id,to:f.id,amount,expected:o.due,note:'Thu đơn '+o.id,bankRef};
  return preview(entry,label+'\n'+method(f)+(bankRef?' · '+bankRef:'')+'\nThực nhận '+money(amount)+' · '+balance(o.due-amount));
 }
 const branches=db.branches.filter(b=>b.active);
 if(['taichinh','congno','quyettoan','quytien','caubinhtc','soquy','canhbao'].includes(action)&&!arg){
  return say(branches.length?'Chọn cơ sở':'Cần cấu hình cơ sở.',branches.map(b=>[btn(action+':'+b.id,b.name)]));
 }
 if(action==='finput'&&arg)return ask('finput',arg,usage[part]+(['count','transfer','expense','income','settle','accept'].includes(part)?'\nCó thể nhập tên quỹ hoặc 4 số cuối duy nhất thay mã quỹ.':'')+(part==='proposal'&&process.env.DEEPSEEK_API_KEY?'\nGõ AI trước yêu cầu soạn đơn, nhập/xuất kho (ghi rõ tên, số lượng và đơn vị), phân tích chênh lệch hoặc câu hỏi về doanh thu hôm nay, công nợ, quỹ, cảnh báo, tồn kho toàn hệ thống hoặc khoản thu chi để gửi nội dung cho DeepSeek (tốn phí API). Không gửi dữ liệu cá nhân.':'')+'\n'+part);
 if(['taichinh','congno','quyettoan','quytien','caubinhtc','soquy','canhbao'].includes(action)){
  const v=view(db,user,{branch:arg},Date.now());
  if(action==='taichinh'){
   const r=v.report;
   if(!r)return say('Cần cấu hình ngày kinh doanh.');
   const cash=n=>n==null?'Chưa đủ dữ liệu':n.toLocaleString('vi-VN')+'đ';
   return say([arg+' · '+v.today,'Doanh thu '+cash(r.revenue),'Thực nhận '+cash(r.received),'Vào '+cash(r.receipts)+' · Ra '+cash(r.payouts),'Giá vốn '+cash(r.costs),'Lợi nhuận '+cash(r.profit)].join('\n'),[[btn('soquy:'+arg,'Ghi sổ'),btn('congno:'+arg,'Công nợ')]]);
  }
  if(action==='congno'){
   const all=v.obligations.filter(o=>o.due||o.excess);
   const page=Math.min(/^\d+$/.test(part)?Number(part):0,Math.max(0,Math.ceil(all.length/10)-1));
   const pageRows=all.slice(page*10,page*10+10);
   const nav=[];
   if(page>0)nav.push(btn('congno:'+arg+':'+(page-1),'Trang trước'));
   if(all.length>(page+1)*10)nav.push(btn('congno:'+arg+':'+(page+1),'Trang sau'));
   const lines=pageRows.map(o=>[o.type==='close'?'Trả bếp':o.type==='bill'?'Phải trả':'Phải thu',o.customer||o.note||o.day,o.id,'Còn '+o.due+'đ · Thừa '+o.excess+'đ'].join(' · '));
   if(all.length>10)lines.unshift('Trang '+(page+1)+'/'+Math.ceil(all.length/10)+' · '+all.length+' khoản · Xem tiếp trong /congno');
   lines.push(...v.pending.map(t=>'Chờ bếp xác nhận · '+t.id+' · '+t.amount+'đ'));
   return say(lines.join('\n').slice(0,3800)||'Không có nợ mở.',[...(nav.length?[nav]:[]),...pageRows.filter(o=>o.type==='sale'&&o.due>0).map(o=>[btn('collect:'+arg+':'+token(arg,o),'Thu '+o.id+' · '+money(o.due))]),[btn('finput:'+arg+':settle','Ghi thanh toán'),btn('finput:'+arg+':accept','Bếp nhận')],[btn('finput:'+arg+':bill','Thêm khoản phải trả')],[btn('ncc:'+arg,'Công nợ NCC')]]);
  }
  if(action==='quytien')return say(v.funds.map(f=>fundLine(f,env)).join('\n')||'Cần cấu hình quỹ.',[[btn('finput:'+arg+':count','Đối soát'),btn('finput:'+arg+':transfer','Chuyển quỹ')],[topupButton(arg)]]);
  if(action==='soquy')return say('Ghi sổ '+arg,[[btn('finput:'+arg+':income','Thu khác'),btn('finput:'+arg+':expense','Chi phí')],[btn('finput:'+arg+':proposal','Nhập nhanh / Hỏi AI')],[btn('aiusage','Chi phí AI')],[btn('reports','Báo cáo V1.1')]]);
  if(action==='canhbao'){
   const open=v.alerts.filter(i=>i.status==='open');
   return say('Đang xử lý '+open.length+' · Cần cấu hình '+v.rules.filter(r=>r.state==='Cần cấu hình').length+' · Chờ nguồn dữ liệu '+v.rules.filter(r=>r.state==='Chờ nguồn dữ liệu').length,open.slice(0,15).map(i=>[btn('info:'+i.id,i.code+' '+String(i.sourceId).slice(0,30))]));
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
 const fields=message.split('|').map(s=>s.trim());
 const selectors={settle:[2],accept:[1],count:[0],transfer:[0,1],expense:[1],income:[1],payment:[1]};
 for(const index of selectors[type]||[]){
  const id=resolveFund(v.funds,fields[index],env);
  if(!id)return say('Không tìm thấy quỹ hoặc thông tin bị trùng. Kiểm tra tên và 4 số cuối trong Quỹ tiền.');
  fields[index]=id;
 }
 const [a,b,c,d,f,g]=fields;
 if(type==='settle'){
  const o=v.obligations.find(r=>r.id===a);
  if(!o)return say('Mã nghĩa vụ không hợp lệ.');
  Object.assign(x,{type:o.type==='close'?'remit':'payment',amount:Number(b),[o.type==='bill'||o.type==='close'?'from':'to']:c,ref:o.id,expected:o.due,note:d,bankRef:f});
 }
 else if(type==='accept')Object.assign(x,{ref:a,to:b});
 else if(type==='count')Object.assign(x,{fund:a,amount:b?Number(b):null,note:c});
 else if(type==='transfer')Object.assign(x,{from:a,to:b,amount:Number(c),note:d,bankRef:f});
 else if(type==='bill')Object.assign(x,{inbound:g||undefined,partyId:fields[6]||undefined,party:fields[7]||undefined,amount:Number(a),document:b,note:c,category:d,dueAt:f?Date.parse(f):undefined});
 else if(type==='proposal'){
  const ai=/^ai\s+/i.test(message.trim());
  if(ai&&!process.env.DEEPSEEK_API_KEY)return say('Chưa cấu hình DeepSeek. Dùng mẫu Chi 350k tiền điện.');
  try{
   const text=ai?message.trim().slice(2).trim():message;
   const intent=ai?await askModel(rpc,db,x,text,user.id):null;
   if(intent?.type==='analysis')return say(analysisText(v));
   if(['order','inbound','outbound'].includes(intent?.type)){
    const {data}=await rpc({op:'master'});
    return say(draftLines(intent,data,branch));
   }
   if(intent?.type==='stock')return say(formatStockReport(await loadStock()),[]);
   const route=new Map([['report','taichinh'],['debt','congno'],['funds','quytien'],['alerts','canhbao']]).get(intent?.type);
   if(route){
    // Only internal read handlers. Ignore model-supplied branch, amounts and commands.
    return panel({action:route,arg:branch,chatId,env,rpc,btn,say:body=>say(('Cơ sở '+branch+' · Tổng quan\n'+body).slice(0,4000))});
   }
   x.draft=await extractDraft({kind:'text',text},ai?async()=>intent:undefined);
  }catch(error){
   if(['AI_LIMIT','AI_CONFIG'].includes(error.message))return say('Đã dừng AI. Kiểm tra hạn mức và đơn giá. Các nút nhập tay vẫn dùng được.');
   return say('Chưa tạo được phiếu. Kiểm tra tên, đơn vị, số lượng hoặc nhập thủ công.');
  }
 }
 else if(type==='close')x.day=a;
 else if(type==='rule'){x.code=a;x.config=JSON.parse(b)}
 else if(['expense','income'].includes(type))Object.assign(x,{amount:Number(a),[type==='expense'?'from':'to']:b,note:c,document:d,category:f,bankRef:g,party:fields[6]||undefined});
 else if(type==='payment'){
  const o=v.obligations.find(o=>o.id===item?.sourceId);
  if(!o||o.type==='close')return say('Mở quyết toán trên website để đối chiếu hai chiều.');
  Object.assign(x,{amount:Number(a),[o.type==='bill'?'from':'to']:b,note:c,ref:o.id,expected:o.due,bankRef:d});
 }else if(item&&usage[type])Object.assign(x,{ref,note:message});
 else return say('Dữ liệu không hợp lệ.');
 if(type==='accept'&&!v.pending.some(t=>t.id===a))return say('Không có khoản chuyển đang chờ.');
 if(type==='bill'&&f&&!Number.isFinite(x.dueAt))return say('Hạn không hợp lệ.');
 return preview(x,type==='proposal'?message+'\nPhiếu nháp · '+(x.draft.type==='expense'?'Chi':'Thu')+' '+x.draft.amount.toLocaleString('vi-VN')+'đ · '+x.draft.note+' · chưa ghi sổ':type==='accept'?'Nhận '+v.pending.find(t=>t.id===a).amount+'đ · '+message:attachment?'Ảnh chứng từ · chưa xác nhận tiền':message);
 async function preview(entry,summary,reviewed=false){
  db??=await rpc({op:'f11_read'});
  const near=!reviewed&&similar(db,entry);
  if(near){
   entry={...entry,summary,reviewPending:near.id};
   summary=warning(near,entry.amount);
  }
  const stamp=String(Date.now()),text=['Kiểm tra · '+entry.branch+' · '+entry.type,summary,'Chưa ghi sổ · Xác nhận trong 10 phút',JSON.stringify(entry)].join('\n');
  if(text.length>4000)return say('Nội dung quá dài.');
  const extra=supportsMemo(entry)&&!entry.memoOnly&&bankEntry(db,entry)?[[btn('fplain:'+stamp+':'+sign(stamp,text),'Không có số tài khoản')]]:[];
  return say(text,[[btn('fconfirm:'+stamp+':'+sign(stamp,text),near?'Giao dịch khác':'Xác nhận'),btn('cancel',near?'Đã ghi rồi':'Hủy')],...extra],foldPayload(text));
 }
}
