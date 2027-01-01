import {compMessages} from './comp-messages.js';
import {compensate} from './compensation.js';
import {actions as financeActions,panel as financePanel} from './f11/telegram.js';
import {batch,statusText} from './business.js';
import {financeKeys,financeCommand,messageId,foldPayload} from './telegram-finance.js';
import {financeView} from './finance.js';
import {loadInvoice,resendInvoice} from './invoice-service.js';
import {invoiceNumber} from './invoice-number.js';
import {createHmac,createHash} from 'node:crypto';
import {googleRpc,dataView} from './google-data.js';
import {formatStockReport} from './telegram-stock.js';

const stockLabels={nkraw:'Thêm nguyên liệu',nkhide:'Ẩn khỏi danh sách nhập kho riêng',nkshow:'Hiện lại trong danh sách nhập kho riêng'};
const extended={canhbao:'Cảnh báo',quytien:'Quỹ tiền',quyettoan:'Quyết toán',caubinhtc:'Cấu hình tài chính',soquy:'Sổ quỹ'};
const labels={...process.env.QV_FINANCE11==='true'?extended:{},menu:'🏠 Quản lý quán',banggia:'📋 Bảng giá',themon:'➕ Thêm món',suamon:'✏️ Sửa món',doigia:'💰 Đổi giá',anmon:'👁 Ẩn / mở bán',tonkho:'📦 Tồn kho',nhapkho:'📥 Nhập kho',capbu:'🎁 Cấp bù',kiemke:'🧮 Kiểm kê',donhang:'🧾 Đơn hàng',doanhthu:'📊 Doanh thu',congno:'Công nợ',taichinh:'Thu chi',sanxuat:'Sản xuất',hethong:'Hệ thống',help:'❓ Hướng dẫn'};
const bookLabels={dauky:'Số dư đầu kỳ',phieuchi:'Phiếu chi',sodu:'Đối chiếu số dư'};
export const ownerCommands=Object.entries({doichieu:"Đối chiếu hóa đơn và chuyển khoản",...labels,...(process.env.QV_FINANCE11==='true'?{...bookLabels,ai:'Trò chuyện riêng với DeepSeek',napquy:'Nạp tiền vào quỹ chi',khopphieu:'Khớp phiếu · Trả lời ảnh chuyển khoản'}:{})}).map(([command,description])=>({command,description}));
const btn=(action,text=labels[action]??extended[action])=>({text,callback_data:action==='nhapkho'?'nk:menu':'q:'+action});
const home=[btn('menu')];
const main=[['banggia','themon'],['suamon','doigia'],['anmon','kiemke'],['tonkho','nhapkho'],['donhang','doanhthu'],['congno','taichinh'],['sanxuat','hethong'],['capbu','help']].map(row=>row.map(k=>btn(k)));
// Keep existing rows and callbacks intact. Append new operations below them.
const financeRows=[['canhbao','quytien'],['quyettoan','caubinhtc'],['soquy']].map(row=>row.map(k=>btn(k)));
const bookRows=[['dauky','phieuchi'],['sodu']].map(row=>row.map(k=>({text:bookLabels[k],callback_data:'book:'+k})));
const money=n=>n.toLocaleString('vi-VN')+'đ';
const norm=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
const groups={chao:'Cháo',xoi:'Xôi','':'Không công bố'};
const show=i=>i.sku+' · '+i.name+' · '+money(i.price)+'/'+i.unit+' · '+groups[i.menu||'']+' · Bước '+(i.step||1).toLocaleString('vi-VN')+' '+i.unit+(i.active?'':' · Đã ẩn');
const error=t=>{throw Object.assign(Error(),{hint:t})};
const stale='Dữ liệu đã thay đổi hoặc phiếu hết hạn. Hãy mở lại từ menu.';
function page(list,index,action){
 const n=Math.max(0,Number(index)||0),nav=[];
 if(n)nav.push(btn(action+':'+(n-1),'‹ Trước'));
 if((n+1)*8<list.length)nav.push(btn(action+':'+(n+1),'Sau ›'));
 return {rows:list.slice(n*8,n*8+8),buttons:nav.length?[nav]:[]};
}
function reports(raw,action,index){
 const orders=dataView(raw).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
 if(action==='donhang'){
  const {rows,buttons}=page(orders,index,action);
  return ['🧾 ĐƠN HÀNG · Mới nhất trước\n'+(rows.map(o=>o.orderCode+' · '+o.day+' · '+o.customer+'\n'+money(o.amount)+' · '+(o.status==='CONFIRMED'?'Đã xác nhận':o.status)).join('\n\n')||'Chưa có đơn.'),buttons];
 }
 const now=Date.now()+7*3600000,day=t=>new Date(t).toISOString().slice(0,10);
 const totals=prefix=>{
  const paid=orders.filter(o=>o.status==='CONFIRMED'&&o.day.startsWith(prefix));
  return money(paid.reduce((sum,o)=>sum+o.amount,0))+' · '+paid.length+' đơn';
 };
 return ['📊 DOANH THU · '+day(now)+'\nHôm nay   '+totals(day(now))+'\nHôm qua   '+totals(day(now-86400000))+'\nTháng này   '+totals(day(now).slice(0,7))+'\n\nTổng giá trị đơn đã xác nhận theo giờ Việt Nam, chưa đối soát thanh toán.',[]];
}
function price(s){
 if(!/^\d{1,9}k?$/i.test(s))error('Nhập giá dạng 15000 hoặc 15k.');
 const n=parseInt(s,10)*(/k$/i.test(s)?1000:1);
 if(n<1||n>1e8)error('Giá phải từ 1 đến 100 triệu đồng.');
 return n;
}
function dish(data,action,sku,input){
 let item=data.items.find(i=>i.sku===sku&&i.kind==='product');
 const before=item?show(item):'Món mới';
 if(action==='themon'){
  const parts=input.split('|').map(s=>s.trim());
  if(parts.length!==5)error('Nhập mã | tên | đơn vị | giá | Cháo hoặc Xôi.');
  const [code,name,u,p,g]=parts,unit=data.units.find(x=>norm(x.name)===norm(u))?.name;
  if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(code)||data.items.some(i=>i.sku.toUpperCase()===code.toUpperCase()))error('Mã đã dùng hoặc sai định dạng. Ví dụ QV20.');
  if(!unit)error('Chọn đơn vị có sẵn trong danh sách.');
  if(!['chao','xoi'].includes(norm(g)))error('Chọn Cháo hoặc Xôi.');
  item={sku:code,name,shortName:name,unit,price:price(p),menu:norm(g),kind:'product',active:true};
  data.items.push(item);
 }else{
  if(!item)error(stale);
  if(action==='anmon')item.active=!item.active;
  else if(action==='doigia')item.price=price(input);
  else if(action==='suamon'){
   const [name,g,...extra]=input.split('|').map(x=>x.trim());
   if(extra.length||(g&&!['chao','xoi'].includes(norm(g))))error('Nhập tên mới hoặc tên mới | Cháo hoặc Xôi.');
   item.name=item.shortName=name;
   if(g)item.menu=norm(g);
  }else error(stale);
 }
 if(!item.name||item.name.length>64||/[<>\r\n]/.test(item.name)||/^[=+@-]/.test(item.name))error('Tên món không hợp lệ. Dùng tối đa 64 ký tự.');
 if(!Number.isSafeInteger(item.price*(item.step||1)))error('Giá phải chia hết cho 2 khi bán nửa đơn vị.');
 return before+'\n→ '+show(item);
}

// Only called after the webhook has verified the sender and private chat.
export async function ownerPanel({m,callback,chatId,env,send,loadStock,rpc=googleRpc}){
 const command=m?.text?.match(/^\/(\w+)(?:@\w+)?\s*$/)?.[1]?.toLowerCase();
 const session=await compMessages({env,chatId,send,m,callback});
 if(!session)return true;
 ({m,callback}=session);
 const reply=m?.reply_to_message;
 const prompt=reply?.from?.is_bot&&String(reply.from.id)===env.TELEGRAM_BOT_TOKEN?.split(':')[0]&&reply.text?.match(/^QV · (\w+) · ([\w-]+)\n/);
 const event=callback?.data||'';
 if(command!=='xuatbu'&&!event.startsWith('q:')&&!prompt&&command!=='start'&&!Object.hasOwn(labels,command)&&!Object.hasOwn(extended,command))return false;
 if(env.QV_FINANCE11!=='true'&&Object.hasOwn(extended,command))return false;
 if(command==='tonkho'||command==='nhapkho')return false;
 const say=(text,rows=[],extra={})=>send('sendMessage',{chat_id:chatId,text,reply_markup:{inline_keyboard:[...rows,home]},...extra});
 const ask=(action,sku,body)=>say('QV · '+action+' · '+sku+'\n'+body,[],{reply_markup:{force_reply:true,input_field_placeholder:'Trả lời tin nhắn này'}});
 const [action,arg,part]=event.startsWith('q:')?event.slice(2).split(':'):[command||prompt[1]];
 if(callback)await send('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{});
 const clear=()=>send('editMessageReplyMarkup',{chat_id:chatId,message_id:callback.message.message_id,reply_markup:{inline_keyboard:[]}});
 try{
  if(event==='q:capbu'||['cbpage','cbfind','cbsearch','cbuser','cbcart','cbqty','xuatbu','cbpick','cbdraft','cbok'].includes(action)){
   const compSay=(text,rows=[],extra={})=>session.deliver('sendMessage',{chat_id:chatId,text,reply_markup:{inline_keyboard:[...rows,home]},...extra});
   const compAsk=(op,k,body)=>compSay('QV · '+op+' · '+k+'\n'+body,[],{reply_markup:{force_reply:true,input_field_placeholder:'Trả lời tin nhắn này'}});
   const sent=await compensate({action:event==='q:capbu'?'xuatbu':action,arg,part,prompt,m,callback,chatId,env,rpc,say:compSay,ask:compAsk,btn,clear});
   if(action==='cbcart'&&sent?.message_id)await clear().catch(()=>{});
   return sent;
  }
  if(['start','menu','help'].includes(action))return await say('🟩 QUÁN VUÔNG · Chủ quán\n'+(action==='help'?'Chọn tác vụ, trả lời trực tiếp câu hỏi của bot rồi kiểm tra trước khi xác nhận.\nNhập kho cộng thêm hàng. Kiểm kê đặt lại số tồn thực tế.\n/menu mở lại các nút.':'Chọn việc cần làm.'),[],{reply_markup:{inline_keyboard:env.QV_FINANCE11==='true'?[...main,...financeRows,...bookRows,[{text:'🏦 Danh bạ tài khoản',callback_data:'dir:page:'},{text:'➕ Thêm tài khoản',callback_data:'dir:add:'}]]:main}});
  const legacy=env.QV_FINANCE11==='true'&&!arg&&['congno','taichinh'].includes(action)&&
   !(await rpc({op:'f11_read'})).journal.some(x=>x.type==='policy');
  if(!legacy&&env.QV_FINANCE11==='true'&&financeActions.includes(action)){
   try{return await financePanel({send,loadStock,action,arg,part,prompt,m,callback,chatId,env,rpc,say,ask,clear,btn})}
   catch(e){return say(e.message==='STILL_OPEN'?'Nghĩa vụ vẫn còn. Chưa thể đóng.':'Kiểm tra cấu hình, dữ liệu và nhật ký trước khi thử lại.')}
  }
  if(action==='hethong')return await say(statusText(await rpc({op:'ops_status'})));
  if(action==='sanxuat'){
   const {data}=await rpc({op:'master'});
   const products=data.items.filter(i=>i.kind==='product'&&i.active&&i.batchMode);
   if(!products.length)return await say('Chưa có món trừ nguyên liệu khi sản xuất. Khai báo tại Bảng giá trên website.');
   if(!arg)return await say('Chọn thành phẩm',products.map(i=>[btn('sanxuat:'+i.sku,i.name)]));
   const i=products.find(v=>v.sku===arg);
   if(i?.lotSource){
    const lots=await rpc({op:'batch_lots',sku:i.sku});
    if(!lots.length)return await say('Chưa có lô nguyên liệu còn hàng.');
    return await ask('make',arg,[i.name+' · Nhập '+i.unit+' thành phẩm | mã lô kg thực dùng. Ngăn các lô bằng dấu ;',...lots.map(l=>l.id+' · '+l.party+' · còn '+l.left+' kg')].join('\n'));
   }
   if(i)return await ask('make',arg,i.name+' · Nhập số lượng ('+i.unit+')');
   return await say('Món đã thay đổi.');
  }
  if(action==='make'||action==='produce'){
   const commit=action==='produce',stamp=commit?arg:String(Date.now()),text=callback?.message?.text;
   const sign=t=>createHmac('sha256',env.TELEGRAM_WEBHOOK_SECRET).update(JSON.stringify([chatId,stamp,t])).digest('base64url').slice(0,24);
   if(commit&&(!text||!/^\d{13}$/.test(stamp)||Math.abs(Date.now()-Number(stamp))>600000||sign(text)!==part))return await say('Phiếu đã thay đổi hoặc hết hạn.');
   const input=commit?JSON.parse(text.split('\n').at(-1)):{sku:prompt[2],qty:Number(m.text.split('|')[0].trim().replace(',','.')),id:messageId(chatId,m)};
   if(!commit&&m.text.includes('|')){
    input.lots=m.text.slice(m.text.indexOf('|')+1).split(';').map(s=>{
     const v=s.trim().match(/^(NK-\d{8}-\d+)\s+(\d+(?:[.,]\d+)?)\s*(?:kg)?$/i);
     return v?{id:v[1].toUpperCase(),used:Number(v[2].replace(',','.'))}:null;
    });
    if(input.lots.some(l=>!l))return await say('Kiểm tra mã lô và kg thực dùng.');
   }
   if(commit)await clear();
   try{
    const r=await batch(rpc,chatId,'telegram',{...input,confirmed:commit},{env});
    if(commit)return await say(r.duplicate?'Phiếu đã ghi.':'✅ Đã ghi '+r.id);
    const preview=['Sản xuất · Xác nhận trong 10 phút',...r.changes.map(o=>o.name+' '+o.before+' → '+o.after+' '+o.unit),...(r.lots?[...r.lots.map(l=>l.id+' · '+l.used+' kg · '+money(l.cost)),'Tỷ lệ '+r.yieldRatio.toFixed(3)]:[]),'Vốn mẻ '+(r.cost==null?'chưa đủ dữ liệu':money(r.cost)),JSON.stringify({...input,revision:r.revision})].join('\n');
    return await say(preview,[[btn('produce:'+stamp+':'+sign(preview),'Xác nhận'),btn('cancel','Hủy')]],foldPayload(preview));
   }catch(e){return await say(e.message==='BATCH_STOCK'?'Chưa chốt hoặc thiếu tồn.':'Kiểm tra số lượng, định lượng và nhật ký trước khi thử lại.')}
  }
  if(['book','record','receipt','supplier','income','expense','bill'].includes(action))return await financeCommand({action,arg,part,chatId,env,callback,m,prompt,btn,say,ask,clear,rpc});
  if(['congno','taichinh'].includes(action)){
   const {sales,bills,totals}=financeView(await rpc({op:'finance'})),t=totals[0];
   const lines=action==='taichinh'?['Hôm nay','Doanh thu '+money(t.revenue),'Dòng tiền mặt '+money(t.cash),'Dòng chuyển khoản '+money(t.bank),'Lãi/lỗ '+(t.profit===null?'Thiếu giá vốn':money(t.profit))]:
    ['Cần thu '+money(t.due),'Cần trả '+money(t.payable),...bills.filter(b=>b.amount>b.paid).map(b=>b.vendor+' · '+money(b.amount-b.paid)),...sales.filter(o=>o.amount>o.paid).map(o=>o.customer+' · '+o.label+' · '+money(o.amount-o.paid))];
   const keys=financeKeys(btn);
   if(legacy&&action==='congno')keys.push([btn('ncc','Công nợ NCC')]);
   return await say(lines.join('\n').slice(0,3700),keys);
  }
  if(action==='cancel'){await clear();return await say('Đã hủy phiếu.')}
  if(['zreview','zsend'].includes(action)&&/^[a-f0-9-]{36}$/i.test(arg)){
   const invoice=await loadInvoice(rpc,arg,{role:'admin'});
   if(!invoice)error('Không tìm thấy hóa đơn.');
   if(action==='zreview')return await say('Kiểm tra nhóm trước khi gửi lại '+invoiceNumber(invoice.code)+' · '+money(invoice.total)+' để tránh trùng.',[[btn('zsend:'+arg,'Xác nhận gửi riêng Zalo'),btn('cancel','Hủy')]]);
   await clear();
   const result=await resendInvoice(invoice,{env,only:'zalo'});
   return await say(result.status==='sent'?'✅ Zalo đã nhận yêu cầu gửi '+invoiceNumber(invoice.code):'Chưa xác nhận gửi. Kiểm tra nhóm Zalo.');
  }
  if(action==='tonkho')return await say(formatStockReport(await loadStock()),[[btn('nhapkho'),btn('kiemke')]]);
  if(['donhang','doanhthu'].includes(action))return await say(...reports(await rpc({op:'snapshot'}),action,arg));
  const {version,data}=await rpc({op:'master'});
  const items=data.items.filter(i=>i.kind==='product');
  if(action==='nkadd')return say('Chọn loại sản phẩm',[[btn('nkraw','Nguyên liệu'),btn('themon','Thành phẩm')],[btn('nhapkho','Quay lại')]]);
  if(action==='nkraw'&&!prompt)return ask('nkraw',String(version),'Tên nguyên liệu | Đơn vị\nĐơn vị hiện có · '+data.units.map(u=>u.name).join(', '));
  if(action==='nklist'||action==='nkrestore'){
   const restore=action==='nkrestore';
   const list=data.items.filter(i=>i.active&&!!i.inboundHidden===restore);
   const {rows,buttons}=page(list,arg,action);
   return say((restore?'Chọn sản phẩm cần hiện lại':'Chọn sản phẩm cần ẩn')+' · Chỉ thay đổi danh sách nhập kho riêng. Giữ nguyên tồn, lịch sử và trạng thái bán.',[
    ...rows.map(i=>[btn((restore?'nkshow':'nkhide')+':pick:'+i.sku,i.name+' · '+i.unit)]),...buttons,
    [restore?btn('nklist','Danh sách đang hiện'):btn('nkrestore','Hiện lại sản phẩm')],[btn('nhapkho','Quay lại')]]);
  }
  if(action==='themon'&&(command||callback)){
   if(!arg)return await say('➕ THÊM MÓN · Chọn thực đơn',[[btn('themon:chao','🥣 Cháo'),btn('themon:xoi','🍚 Xôi')],[btn('themon:full','Nhập đủ thông tin một dòng')]]);
   if(['chao','xoi'].includes(arg)){
    const {rows,buttons}=page(data.units,part,'themon:'+arg);
    return await say(groups[arg]+' · Chọn đơn vị bán',[...rows.map(u=>[btn('unit:'+arg+':'+data.units.indexOf(u),u.name)]),...buttons]);
   }
   return await ask(action,'NEW','Mã | Tên | Đơn vị | Giá | Cháo hoặc Xôi\nĐơn vị có sẵn · '+data.units.map(u=>u.name).join(', ')+'\nVí dụ\nQV20 | Xôi gà | '+(data.units[0]?.name||'Hộp')+' | 15k | Xôi');
  }
  if(action==='unit'&&['chao','xoi'].includes(arg)&&data.units[part]){
   return await ask('quick',arg+'_'+part+'_'+version,groups[arg]+' · '+data.units[part].name+'\nTrả lời theo mẫu Tên món | Giá bán\nVí dụ '+groups[arg]+' gà | 15k\nMã hàng sẽ được tạo tự động.');
  }
  if(action==='banggia'||(!prompt&&['suamon','doigia','anmon','kiemke'].includes(action)&&arg!=='pick')){
   const list=action==='kiemke'?data.items.filter(i=>i.active):items;
   const {rows,buttons}=page(list,arg,action);
   if(action==='banggia')return await say('📋 BẢNG GIÁ\n'+(rows.map(show).join('\n\n')||'Chưa có món.'),[...buttons,[btn('themon'),btn('doigia')],[btn('suamon'),btn('anmon')]]);
   return await say(labels[action]+(rows.length?' · Chọn mặt hàng':' · Chưa có mặt hàng'),[...rows.map(i=>[btn(action+':pick:'+i.sku,i.sku+' · '+i.name+(i.active?'':' (đã ẩn)'))]),...buttons]);
  }
  let op=action,sku=prompt&&!command?prompt[2]:part,input=prompt&&!command?String(m.text||'').trim():'-',stamp=Date.now();
  const commit=action==='ok';
  if(commit){
   const lines=callback.message.text.split('\n');
   [op,sku]=lines.at(-2).split(' · ');
   input=lines.at(-1);
   stamp=Number(arg);
   if(!Number.isSafeInteger(stamp)||Math.abs(Date.now()-stamp)>600000)error(stale);
  }
  if(op==='quick'&&!commit){
   const [group,index,revision]=sku.split('_');
   if(String(version)!==revision||!data.units[index])error(stale);
   const fields=input.split('|').map(x=>x.trim());
   if(fields.length!==2)error('Nhập tên món | giá bán. Ví dụ Xôi gà | 15k.');
   const codes=new Set(data.items.map(i=>i.sku.toUpperCase()));
   let n=1;
   while(codes.has('QV'+String(n).padStart(2,'0')))n++;
   input=['QV'+String(n).padStart(2,'0'),fields[0],data.units[index].name,fields[1],groups[group]].join(' | ');
   op='themon';sku='NEW';
  }
  if(op==='capbu'&&!commit){
   const choices=data.items.filter(x=>x.active&&x.kind==='product'&&x.freeStep>0);
   if(!choices.length)return say('Cấp bù 0đ',[[btn('xuatbu','Xuất bù cho khách')]]);
   if(arg!=='pick'&&choices.length>1)return await say('Chọn món cấp bù',[...choices.map(x=>[btn('capbu:pick:'+x.sku,x.name)]),[btn('xuatbu','Xuất bù cho khách')]]);
   const item=arg==='pick'?choices.find(x=>x.sku===sku):choices[0];
   if(!item)error(stale);
   sku=item.sku;input=item.freeStep+' '+item.unit+' · 0đ';
  }
  if(!input||input.length>180||/[\r\n]/.test(input))error('Trả lời trên một dòng theo mẫu.');
  const i=data.items.find(x=>x.sku===sku);
  if(!commit&&arg==='pick'&&i&&['doigia','suamon','kiemke'].includes(op)){
   const tip=op==='doigia'?'Giá mới, ví dụ 15000 hoặc 15k':op==='suamon'?'Tên mới, hoặc tên mới | Xôi hoặc Cháo':'Nhập số tồn thực tế, kể cả 0. Đơn vị '+i.unit;
   return await ask(op,sku,(op==='kiemke'?i.name:show(i))+'\n'+tip);
  }
  let summary,request;
  if(op==='kiemke'||op==='capbu'){
   const rows=await rpc({op:'snapshot'}),row=rows.slice(3).flatMap(t=>t.slice(1)).find(r=>r[0]===sku);
   const free=op==='capbu';
   if(free&&(!i?.active||!(i.freeStep>0)||!Number.isFinite(row?.[4])||row[4]<i.freeStep))error('Cần chốt tồn và đủ hàng để cấp bù.');
   const after=free?Number((row[4]-i.freeStep).toFixed(6)):Number(input.replace(',','.')),decimals=data.units.find(u=>u.name===i?.unit)?.decimals;
   if(!row||!i?.active||!free&&!/^\d{1,7}([.,]\d{1,3})?$/.test(input)||after>1e6||+after.toFixed(decimals)!==after)error('Số tồn không hợp lệ. Kiểm tra đơn vị và số lẻ.');
   summary=i.name+' · '+(row[4]===''?'Chưa chốt':row[4])+' → '+after+' '+i.unit;
   request={op:'stock_count',free,sku,after,before:row[4],updated:String(row[5]),version,actor:chatId,id:createHash('sha256').update([chatId,stamp,sku,input].join(':')).digest('hex').slice(0,32)};
  }else{
   if(op==='nkraw'){
    if(sku!==String(version))error(stale);
    const [name,u,...extra]=input.split('|').map(v=>v.trim());
    const unit=data.units.find(x=>norm(x.name)===norm(u||''))?.name;
    if(!unit||extra.length||!name||name.length>64||/^[=+@-]|[<>]/.test(name))error('Nhập tên nguyên liệu | đơn vị có sẵn.');
    if(data.items.some(x=>norm(x.name)===norm(name)))error('Tên đã có. Kiểm tra danh sách hiện và ẩn.');
    const codes=new Set(data.items.map(x=>x.sku.toUpperCase()));
    let n=1;
    while(codes.has('NL'+String(n).padStart(2,'0')))n++;
    const code='NL'+String(n).padStart(2,'0');
    data.items.push({sku:code,name,unit,kind:'material',active:true});
    summary=code+' · '+name+' · '+unit+' · Chưa nhập tồn';
   }else if(op==='nkhide'||op==='nkshow'){
    if(!i?.active||!!i.inboundHidden!==(op==='nkshow'))error(stale);
    if(op==='nkshow')delete i.inboundHidden;else i.inboundHidden=true;
    summary=stockLabels[op]+' · '+i.name+' ('+i.unit+')';
   }else summary=dish(data,op,sku,input);
   request={op:'save_master',version,data,actor:'Telegram '+chatId,reason:'Telegram /'+op+' '+sku};
  }
  // Rebuild the proposed change from fresh data. Bind the approval to the exact preview and revision.
  const preview=(stockLabels[op]||labels[op])+'\n'+summary+'\n\nXác nhận trong 10 phút\n'+op+' · '+sku+'\n'+input;
  const tag=createHmac('sha256',env.TELEGRAM_WEBHOOK_SECRET).update(JSON.stringify([chatId,stamp,version,preview,request.updated])).digest('base64url').slice(0,24);
  if(!commit)return await say(preview,[[btn('ok:'+stamp+':'+tag,'✅ Xác nhận'),btn('cancel','Hủy')],...(op==='capbu'?[[btn('xuatbu','Xuất bù cho khách')]]:[])]);
  if(part!==tag||callback.message.text!==preview)error(stale);
  await clear();
  const result=await rpc(request);
  return await say((result.duplicate?'Đã ghi trước đó.':'✅ Đã lưu')+'\n'+summary,stockLabels[op]||op==='themon'?[[btn('nhapkho','Mở nhập kho')]]:[]);
 }catch(e){
  return await say(e.hint||(['VERSION_CONFLICT','STOCK_CHANGED'].includes(e.message)?stale:'Không xác minh được kết quả. Kiểm tra bảng giá hoặc tồn kho trước khi thử lại.'));
 }
}
