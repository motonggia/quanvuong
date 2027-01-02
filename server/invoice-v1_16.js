import {invoiceNumber,invoiceLabel} from './invoice-number.js';
import { readFileSync } from 'node:fs';

const TEMPLATE=readFileSync(new URL('./invoice-template-v1_16.html',import.meta.url),'utf8');
const esc=value=>String(value).replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const text=(value,max,required=true)=>{
 const s=String(value??'').trim().replace(/\s+/g,' ');
 if((required&&!s)||s.length>max||/[\x00-\x1F\x7F]/.test(s))throw Error('INVOICE_FIELD_INVALID');
 return s;
};
const vnd=n=>new Intl.NumberFormat('vi-VN').format(n)+'đ';
const qtyFormat=n=>new Intl.NumberFormat('vi-VN',{maximumFractionDigits:3}).format(n);
const integer=n=>Number.isSafeInteger(n)&&n>=0;
function one(source,needle,value){
 if(source.indexOf(needle)<0||source.indexOf(needle)!==source.lastIndexOf(needle))throw Error('INVOICE_TEMPLATE_MISMATCH');
 return source.replace(needle,()=>value);
}
function dayValid(day){
 if(!/^20\d{2}-\d{2}-\d{2}$/.test(day))return false;
 const d=new Date(day+'T00:00:00Z');
 return Number.isFinite(+d)&&d.toISOString().slice(0,10)===day;
}
export function invoiceCode(day,sequence){
 if(!dayValid(day)||!Number.isSafeInteger(sequence)||sequence<1)throw Error('INVOICE_CODE_INVALID');
 return 'QV'+day.replaceAll('-','')+'-'+String(sequence).padStart(3,'0');
}
export function validateInvoiceDelivery(delivery){
 const result={
  name:text(delivery?.name,56),phone:text(delivery?.phone,16),
  address:text(delivery?.address,104),time:text(delivery?.time,5)
 };
 if(!/^0\d{9}$/.test(result.phone)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(result.time))throw Error('INVOICE_FIELD_INVALID');
 if(delivery.day!==undefined){
  if(typeof delivery.day!=='string'||!dayValid(delivery.day))throw Error('INVOICE_FIELD_INVALID');
  result.day=delivery.day;
 }
 return result;
}
function rows(lines){
 if(!Array.isArray(lines)||lines.length<1||lines.length>18)throw Error('INVOICE_LINES_INVALID');
 let sum=0;
 const out=lines.map((line,i)=>{
  const name=text(line.name,64),unit=text(line.unit,12,false);
  const quantity=Number(line.qty??line.quantity),price=Number(line.price??line.unit_price);
  if(!Number.isFinite(quantity)||quantity<=0||quantity>999||Math.round(quantity*1000)/1000!==quantity||!integer(price)||price===0||price>100000000)throw Error('INVOICE_LINES_INVALID');
  const amount=quantity*price;
  if(!integer(amount)||(line.amount!==undefined&&Number(line.amount)!==amount))throw Error('INVOICE_LINES_INVALID');
  sum+=amount;
  const label=unit&&!name.toLowerCase().includes(unit.toLowerCase())?name+' · '+unit:name;
  return '<tr><td class="num center">'+(i+1)+'</td><td class="qv-item'+(label.length>21?' qv-compact':'')+'">'+esc(label)+'</td><td class="num center'+(qtyFormat(quantity).length>3?' qv-compact':'')+'">'+esc(qtyFormat(quantity))+'</td><td class="num money">'+vnd(price)+'</td><td class="num money">'+vnd(amount)+'</td></tr>';
 });
 if(!integer(sum))throw Error('INVOICE_TOTAL_INVALID');
 for(let i=out.length;i<18;i++)out.push('<tr><td class="num center"></td><td></td><td class="num center"></td><td class="num money"></td><td class="num money"></td></tr>');
 return {html:out.join(''),sum};
}
function payment(bank,preview){
 if(!bank){
  if(!preview)throw Error('INVOICE_PAYMENT_NOT_CONFIGURED');
  return {name:'—',account:'—',holder:'—',memo:null,qr:'<b>QR</b><span>Chưa cấu hình</span>'};
 }
 const name=text(bank.name,48),account=text(bank.account,22),holder=text(bank.holder,60);
 if(!/^\d{4,22}$/.test(account)&&!(bank.virtual===true&&/^[A-Z0-9]{6,22}$/.test(account)))throw Error('INVOICE_PAYMENT_INVALID');
 const uri=String(bank.qrDataUri??'');
 if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(uri)||uri.length>250000)throw Error('INVOICE_PAYMENT_INVALID');
 return {name,account,holder,memo:text(bank.memo,25),qr:'<img alt="QR thanh toán" src="'+esc(uri)+'">'};
}
// Only server-validated order snapshots and trusted generated QR bytes are accepted.
// Preview without payment configuration is never a payable invoice.
export function renderInvoiceV116({code,day,invoiceTime,invoicePrefix,delivery,lines,total,bank=null,preview=false,legacy=false}){
 if(!dayValid(day)||!new RegExp('^QV'+day.replaceAll('-','')+'-\\d{3,}$').test(code)||Number(code.split('-')[1])===0)throw Error('INVOICE_CODE_INVALID');
 const d=legacy?{name:text(delivery.name,56),phone:text(delivery.phone,10),address:text(delivery.address,104),time:'—'}:validateInvoiceDelivery(delivery),r=rows(lines),p=payment(bank,preview);
 if(!integer(total)||total!==r.sum)throw Error('INVOICE_TOTAL_INVALID');
 let h=TEMPLATE;
 h=one(h,'QV2812001 — 28.12.2026',esc(invoiceLabel(code,invoicePrefix))+' — Ngày đặt hàng: '+day.split('-').reverse().join('/')+(/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(invoiceTime)?' '+invoiceTime:''));
 h=one(h,'Nguyễn Văn A',esc(d.name));
 h=one(h,'09xx xxx xxx',esc(d.phone));
 h=one(h,'<span class="num">43</span> Phạm Ngọc Thạch',esc(d.address));
 h=one(h,'</style>','.customer>div:last-child{grid-template-columns:37mm minmax(0,1fr)}</style>');
 h=one(h,'Giờ giao hàng:','Ngày giao nhận:');
 h=one(h,'>08:30</span>','>'+(d.day?d.day.split('-').reverse().join('/'):'Chưa xác định')+' · '+esc(d.time)+'</span>');
 h=h.replace(/<tbody>[\s\S]*?<\/tbody>/,()=>'<tbody>'+r.html+'</tbody>');
 h=one(h,'XXX.XXXđ',vnd(total));
 h=one(h,'[BANK]',esc(p.name));
 h=one(h,'[Số tài khoản]',esc(p.account));
 h=one(h,'[Chủ tài khoản]',esc(p.holder));
 h=one(h,'>QV2812001</span>','>'+esc(p.memo??invoiceNumber(code))+'</span>');
 h=one(h,'<b>QR</b><span>Thanh toán</span>',p.qr);
 // Retain the original page geometry and three approved font sizes; allow long real
 // product/address strings to wrap inside their allocated areas, not into adjacent columns.
 const extra='td{line-height:4.7mm}.qv-item{white-space:normal;overflow-wrap:anywhere;line-height:2.4mm}.qv-compact{font-size:9pt;line-height:2.4mm}.customer .value{min-width:0;overflow-wrap:anywhere;white-space:normal}.customer .value.qv-compact{line-height:2.6mm}.customer>div{height:5.4mm}.pay img{width:100%;height:100%;object-fit:contain}.pay .details>div span:last-child{overflow-wrap:anywhere;line-height:4.3mm}.pay .details{max-width:105mm}';
 h=one(h,'</style>',extra+'</style>');
 if(d.name.length>42)h=h.replace('<span class="value">'+esc(d.name)+'</span>','<span class="value qv-compact">'+esc(d.name)+'</span>');
 if(d.address.length>42)h=h.replace('<span class="value">'+esc(d.address)+'</span>','<span class="value qv-compact">'+esc(d.address)+'</span>');
 return h;
}

export function compensationInvoice(d,sample){
 const e=d.replacement;
 const tr=e.lines.map((l,i)=>'<tr><td class="num center">'+(i+1)+'</td><td class="qv-item">'+esc(l.name)+' · '+esc(l.unit)+'</td><td class="num center">'+qtyFormat(l.quantity)+'</td><td class="num money">0đ</td><td class="num money">0đ</td></tr>');
 while(tr.length<18)tr.push('<tr><td></td><td></td><td></td><td></td><td></td></tr>');
 const fields=[['Khách hàng',e.customer],['Nội dung',e.reason],['Đơn gốc',e.code||'—'],['Cơ sở',d.entries.find(x=>x[0]==='Cơ sở')?.[1]||'—']];
 return TEMPLATE.replace('HÓA ĐƠN ĐẶT HÀNG','HÓA ĐƠN CẤP BÙ')
 .replace(/<div class="pay">[\s\S]*?<footer>/,'<footer>')
 .replace('XXX.XXXđ','0đ')
 .replace('</style>','.qv-item{overflow-wrap:anywhere;line-height:2.6mm;font-size:9pt}.customer .value{overflow-wrap:anywhere}.customer>div{height:auto;min-height:5mm}.sheet{min-height:210mm;height:auto;padding-bottom:18mm}td{height:5mm}</style>')
 .replace('QV2812001 — 28.12.2026',()=>esc((sample?'MẪU · ':'')+d.code+' · '+d.at))
 .replace(/<div class="customer">[\s\S]*?<table class="items">/,()=>'<div class="customer">'+fields.map(([k,v])=>'<div><strong>'+k+'</strong><span class="value">'+esc(v)+'</span></div>').join('')+'</div><table class="items">')
 .replace(/<tbody>[\s\S]*?<\/tbody>/,()=>'<tbody>'+tr.join('')+'</tbody>');
}
