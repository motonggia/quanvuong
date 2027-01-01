import {picker,directory} from './comp-picker.js';
import {createHmac} from 'node:crypto';
import {messageId,foldPayload} from './telegram-finance.js';
import {parseInbound} from './telegram-inbound.js';
import {invoiceNumber} from './invoice-number.js';

export async function compensate({action,arg,part,prompt,m,callback,chatId,env,rpc,say,ask,btn,clear}){
 const hash=value=>createHmac('sha256',env.TELEGRAM_WEBHOOK_SECRET).update(JSON.stringify([chatId,value])).digest('hex');
 const start=[btn('xuatbu','Xuất bù cho khách')];
 const retry=text=>say(text,[start]);
 try{
  if(action==='cbok'){
   const text=callback.message.text;
   if(!/^\d{13}$/.test(arg)||Math.abs(Date.now()-Number(arg))>600000||part!==hash([arg,text]).slice(0,32))return retry('Phiếu đã đổi hoặc hết hạn.');
   const {cart,...input}=JSON.parse(text.split('\n').at(-1));
   const r=await rpc({...input,actor:chatId,op:'comp_commit',confirmed:true});
   await clear().catch(()=>{});
   return say(r.duplicate?'Phiếu đã ghi. Không trừ kho lần nữa.':'Đã xuất bù · '+input.customer+' · 0đ\n'+input.reason);
  }
  const {data}=await rpc({op:'master'});
  const sales=(await rpc({op:'f11_read'})).ledger.sales.filter(o=>o.branch===data.branch&&o.customer).reverse();
  const customers=[...new Set(sales.map(o=>o.customer))];
  const key=name=>hash(name).slice(0,20);
  async function preview(input,title,extra=[],cart,editing){
  const plan=await rpc({...input,actor:chatId,op:'comp_preview'});
  if(plan.duplicate)return say('Phiếu đã ghi trước đó.');
  const stamp=String(Date.now());
  const text=['PHIẾU XUẤT BÙ · 0đ',title,input.code,input.reason,editing,...plan.lines.map(l=>l.name+' × '+l.quantity+' '+l.unit+' · 0đ · Tồn '+l.before+' → '+l.after+' '+l.unit),'Tổng '+plan.lines.length+' món · Thanh toán 0đ','Giá vốn hàng bù · '+(plan.cost==null?'Chưa xác định':plan.cost.toLocaleString('vi-VN')+'đ'),plan.lines.some(l=>l.after<0)?'🟡 Tồn âm · Nhớ cập nhật sản lượng.':'','Chưa trừ kho. Xác nhận trong 10 phút.',JSON.stringify({...input,revision:plan.revision,cart})].filter(Boolean).join('\n');
  const confirm=btn('cbok:'+stamp+':'+hash([stamp,text]).slice(0,32),'✅ Xác nhận xuất bù');
  const rows=editing?[[confirm],...extra,[btn('xuatbu','Chọn lại khách'),btn('cancel','Hủy')]]:[[confirm,btn('cancel','Hủy')],...extra];
  return say(text,rows,foldPayload(text));
  }
  if(!['cbpick','cbdraft'].includes(action))return await picker({action,arg:prompt?.[2]||arg,part,callback,m,env,btn,say,ask,hash,chatId,data,sales,key,retry,preview,rpc});
  if(arg!=='new'&&prompt?.[2]!=='new'&&(env.DB||env.POSTGRES_URL))customers.push(...(await directory(env)).map(c=>c.id));
  const token=prompt?.[2]||arg;
  const selected=customers.find(name=>key(name)===token);
  if(token!=='new'&&!selected)return retry('Danh sách khách đã thay đổi.');
  const items=data.items.filter(i=>i.kind==='product'&&i.active).map(i=>({...i,current:0,decimals:0}));
  if(action==='cbpick'){
   const codes=sales.filter(o=>o.customer===selected&&o.code).slice(0,4).map(o=>invoiceNumber(o.code));
   return ask('cbdraft',token,[selected||'Dòng đầu ghi tên khách','Mỗi dòng ghi tên món hoặc mã và số lượng nguyên từ 1. Ví dụ Xôi 1 kg','Mặc định Cấp bù hàng lỗi. Có thể thêm dòng “Lý do: …” hoặc “Đơn: QV …”.',...codes,...items.map(i=>i.sku+' · '+i.name+' ('+i.unit+')')].join('\n'));
  }
  const lines=m.text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const customer=selected||lines.shift();
  const take=re=>{const i=lines.findIndex(x=>re.test(x));return i<0?'':lines.splice(i,1)[0].replace(re,'').trim()};
  const reason=take(/^lý do\s*:\s*/i)||'Cấp bù hàng lỗi',code=take(/^đơn\s*:\s*/i);
  const hits=code?sales.filter(o=>o.customer===customer&&o.code&&invoiceNumber(o.code).replaceAll(' ','')===code.toUpperCase().replaceAll(' ','')):[];
  if(code&&hits.length!==1)return retry('Đơn gốc chưa khớp khách hàng.');
  const input={id:messageId(chatId,m).replaceAll('-',''),customer,reason,lines:parseInbound(['Nhập kho',...lines].join('\n'),items)};
  if(code)Object.assign(input,{original:hits[0].id,code:hits[0].code});
  return await preview(input,customer);
 }catch(e){
  if(action==='cbok')return retry(e.message==='STOCK_CHANGED'?'Tồn đã đổi. Chưa xuất bù.':'Chưa xác minh kết quả. Kiểm tra lịch sử trước khi lập lại.');
  return retry(e.message==='COMP_STOCK'?'Thiếu tồn hoặc chưa kiểm kê.':'Chưa lập phiếu. Kiểm tra khách, tên món và số lượng nguyên từ 1.');
 }
}
