import {compensationInvoice} from './invoice-v1_16.js';
import {fundName} from './f11/fund-labels.js';
import {readFileSync} from 'node:fs';
import {stamp} from './reports/format.js';
const base=readFileSync(new URL('./invoice-template-v1_16.html',import.meta.url),'utf8');
export const titles={HD:'Hóa đơn bán lẻ',CB:'Phiếu cấp bù',DC:'Điều chỉnh đơn hàng',HDH:'Phiếu hủy đơn hàng',PT:'Phiếu thu',PC:'Phiếu chi',NB:'Chuyển tiền nội bộ',DK:'Số dư đầu kỳ',DS:'Đối soát số dư',CN:'Xác nhận công nợ',QT:'Phiếu quyết toán',DCT:'Điều chỉnh giao dịch',NK:'Phiếu nhập kho',XK:'Phiếu xuất kho',KK:'Phiếu kiểm kê',SX:'Phiếu sản xuất',HH:'Phiếu hao hụt',CK:'Phiếu chuyển kho'};
export function slipType(e){
 if(e.type==='payment'&&e.adjustRef)return 'DCT';
 if(e.type==='payment')return e.to?'PT':'PC';
 if(e.type==='internal')return ['posted','reconciled'].includes(e.op)?'NB':null;
 return ({capital:'PT',income:'PT',expense:'PC',purchase:'PC',fund:'DK',count:'DS',bill:'CN',receivable:'CN',close:'QT',adjust:'DCT',transfer:'NB',remit:'PC',accept:'PT',free:'CB',inventory:'KK',production:'SX',inbound:'NK',outbound:'XK',loss:'HH',move:'CK',orderEdit:'DC',orderCancel:'HDH'})[e.type]||null;
}
const missing='Chưa xác định';
const vnd=n=>Number.isSafeInteger(n)?n.toLocaleString('vi-VN')+'đ':missing;
const esc=v=>String(v??missing).replace(/[&<>]/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[x]));
export function words(n){
 if(!Number.isSafeInteger(n))throw Error('INVALID_VND');
 if(!n)return 'Không đồng.';
 const digits='không một hai ba bốn năm sáu bảy tám chín'.split(' ');
 const units=['','nghìn','triệu','tỷ','nghìn tỷ','triệu tỷ'];
 const parts=[],negative=n<0;
 for(let i=0,x=Math.abs(n);x;i++,x=Math.floor(x/1000)){
  const a=Math.floor(x/100)%10,b=Math.floor(x/10)%10,c=x%10;
  if(!a&&!b&&!c)continue;
  const group=[];
  if(a||x>=1000)group.push(digits[a],'trăm');
  if(b>1)group.push(digits[b],'mươi');
  else if(b)group.push('mười');
  else if(c&&(a||x>=1000))group.push('lẻ');
  if(c)group.push(b>1&&c===1?'mốt':b&&c===5?'lăm':digits[c]);
  parts.unshift(...group,units[i]);
 }
 const s=(negative?'âm ':'')+parts.join(' ').trim();
 return s[0].toUpperCase()+s.slice(1)+' đồng.';
}
export function describeSlip(db,e,index,proofs=[]){
 const kind=slipType(e);
 if(!kind||!Number.isSafeInteger(e.at)||!Number.isSafeInteger(index)||index<1)throw Error('INVALID_SLIP');
 const day=new Date(e.at+25200000).toISOString().slice(2,10).replaceAll('-','');
 const code=e.wireCode||kind+'-'+day+'-'+String(index).padStart(3,'0');
 const entries=[],add=(label,value)=>entries.push([label,value===''?missing:value??missing]);
 const branch=db.branches.find(b=>b.id===e.branch);
 const fund=id=>db.journal.find(f=>f.type==='fund'&&f.id===id&&f.branch===e.branch);
 const source=db.ledger.sales.find(s=>s.id===e.ref&&s.branch===e.branch)||db.journal.find(s=>s.id===e.ref);
 add('Cơ sở',branch?.name??e.branch);
 let total=e.amount;
 if(kind==='CB'&&e.compensation){
  add('Khách hàng',e.customer);if(e.code)add('Đơn gốc',e.code);add('Lý do',e.reason);
  for(const l of e.lines)add(l.name,l.quantity+' '+l.unit+' · 0đ');
  total=0;
 }else if(kind==='PT'||kind==='PC'){
  const f=fund(e.from||e.to);
  add(kind==='PT'?'Người nộp':'Người nhận',e.party||source?.customer||source?.party);
  add('Nội dung',e.note||source?.note||titles[kind]);
  add('Hình thức',f?.kind==='bank'?'Chuyển khoản':f?.kind==='cash'?'Tiền mặt':null);
  add('Quỹ',f?fundName(f,process.env):null);
  if(e.document||e.ref)add('Tham chiếu',e.document||e.ref);
  if(e.bankRef&&!e.internalReference)add('Mã ngân hàng',e.bankRef);
  add('Chứng từ gốc',proofs.length+' ảnh tại thời điểm xuất');
 }else if(kind==='NB'){
  total=e.value??e.amount;
  const ids=[e.income||e.from,e.expense||e.to];
  ids.forEach((id,i)=>{
   const f=fund(id);
   const prev=db.journal.slice(0,db.journal.indexOf(e));
   const before=e.before?.[i]??(f?prev.reduce((v,r)=>v+(r.to===id?r.amount:0)-(r.from===id?r.amount:0),f.opening):null);
   const after=e.after?.[i]??(before==null?null:before+(i?total:-total));
   add(f?.name||(i?'Đích':'Nguồn'),vnd(before)+' → '+vnd(after));
  });
  add('Nội dung',e.note);
  if(e.status)add('Đối soát',({matched:'Đã nhận đủ',missing:'Chưa nhận',pending:'Chờ đối soát',cancelled:'Đã hủy'})[e.status]);
 }else if(kind==='DK'){
  add('Quỹ',e.name);add('Thời điểm số dư',stamp(e.observedAt??e.at));total=e.opening;
 }else if(kind==='DS'){
  add('Quỹ',fund(e.fund)?.name);add('Số dư sổ',vnd(e.expected));add('Thực tế',vnd(e.actual));add('Chênh lệch',vnd(e.difference));total=null;
 }else if(kind==='QT'){
  add('Kỳ',e.day);add('Doanh thu',vnd(e.revenue));add('Tỷ lệ về bếp',e.bps/100+'%');add('Bếp',vnd(e.kitchenShare));add('Cơ sở',vnd(e.outlet));
 }else if(kind==='CN'){
  add('Loại',e.type==='bill'?'Phải trả':'Phải thu');add('Nội dung',e.note);add('Chứng từ',e.document);add('Đến hạn',e.dueAt?stamp(e.dueAt):null);
 }else if(['DCT','HDH','DC'].includes(kind)){
  add('Phiếu gốc',e.adjustRef||e.ref);add('Trước điều chỉnh',vnd(e.oldAmount??source?.amount));add('Sau điều chỉnh',vnd(e.newAmount??(kind==='DC'?null:0)));add('Lý do',e.note);
 }else{
  if(e.receipt&&kind==='NK')add('Phiếu nhập gốc',e.receipt);
  if(kind==='NK'&&e.purchase){
   const q=e.purchase;total=q.amount;
   add('Nhà cung cấp',q.party);add('Chi chờ',vnd(q.paid));add('Nợ cũ',vnd(q.old));add('Nợ sau nhập',vnd(q.old+(q.mode==='none'?0:q.amount)));
  }
  if(e.sku)add('Mã hàng',e.sku);
  if(e.itemName)add('Tên hàng',e.itemName);
  if(kind==='CB'||kind==='KK'){
   add('Tồn trước',e.before);add('Tồn sau',e.after);add('Nội dung',e.note);
   if(kind==='CB'){add('Số lượng cấp bù',Number((e.before-e.after).toFixed(6)));total=0}
  }
  if(kind==='CK'){add('Kho xuất',e.origin);add('Kho nhận',e.destination)}
  if(kind==='SX'){add('Thành phẩm',e.qty);add('Giá vốn',vnd(e.cost))}
  for(const l of e.lines||e.changes||[])add(l.name||l.sku,(l.quantity??(l.after-l.before))+' '+(l.unit||'')+(Number.isSafeInteger(l.price)?' · '+vnd(l.price):'')+(l.subtotal?' = '+vnd(l.subtotal):''));
  if(e.reason)add('Lý do',e.reason);
 }
 const actor=id=>String(id??missing).replace(/^tg:\d+$/,'Người dùng Telegram').replace(/^\d{6,}$/,'Người dùng Telegram');
 return {...(e.compensation?{replacement:{customer:e.customerName||e.customer,reason:e.reason,code:e.code,lines:e.lines.map(({name,unit,quantity})=>({name,unit,quantity}))}}:{}),code,kind,title:e.compensation?'Phiếu xuất bù':e.type==='capital'?'Phiếu thu – Bổ sung quỹ':titles[kind],entries,total,at:stamp(e.at),creator:actor(e.createdBy??e.actor),approver:actor(e.approvedBy??e.actor),status:e.status==='cancelled'?'Đã hủy':({PT:'Đã thu',PC:'Đã chi',DCT:'Đã điều chỉnh',HDH:'Đã hủy'})[kind]||'Đã ghi nhận'};
}
export function slipHTML(d,sample=false){
 if(d.replacement)return compensationInvoice(d,sample);
 const css=base.split('<style>')[1].split('.customer')[0];
 const header=base.match(/<header>.*?<\/header>/)[0].replace('</header>','<b>'+(sample?'MẪU DUYỆT':'CHỨNG TỪ')+'</b></header>');
 const row=([k,v])=>'<article><span>'+esc(k)+'</span><b>'+esc(v)+'</b></article>';
 return `<!doctype html><html lang="vi"><meta charset="utf-8"><style>${css}
 body{background:white}header b{margin-left:auto;color:#b51b22;font-size:9pt}main{padding:136px 25px 0}article,aside,section{display:flex;justify-content:space-between;align-items:center;gap:12px}article{border-bottom:1px solid #d9d9e2;padding:.8em 0;font-size:13px;overflow-wrap:anywhere}article b{text-align:right;font-weight:600;max-width:68%}aside{background:#f2f3f9;border-left:4px solid #ec2027;margin:18px 0 8px;padding:10px 14px;font-weight:650}aside strong{font:700 25px Saira}p{font-size:13px;line-height:1.55}section{margin-top:22px;background:#eaf6ee;color:#17613c;padding:12px;font-size:13px}footer{text-align:center;position:absolute;bottom:20px;left:25px;right:25px;border-top:1px solid #ec2027;padding-top:10px;font-size:11px;font-weight:650}small{display:block;text-align:center;margin-top:15px;font-size:11px}</style>
 <div class="sheet">${header}<h1>${esc(d.title.toUpperCase())}</h1><div class="meta">${esc(d.code)} · ${esc(d.at)}</div><main>${d.entries.map(row).join('')}
 ${d.total==null?'':'<aside>SỐ TIỀN<strong>'+vnd(d.total)+'</strong></aside><p><b>Bằng chữ</b> '+words(d.total)+'</p>'}
 ${d.qr?'<img style="width:170px;display:block;margin:auto" src="'+esc(d.qr)+'">':''}${d.external?'':row(['Người lập',d.creator])+row(['Người xác nhận',d.approver])}<section><b>${esc(d.status.toUpperCase())}</b>${sample?'MINH HỌA':''}</section>${sample?'<small>Dữ liệu minh họa · Không có giá trị thanh toán hoặc ghi sổ</small>':''}</main><footer>QUANVUONG.ONLINE</footer></div></html>`;
}
export async function renderSlip(d,sample=false){
 const {default:chromium}=await import('@sparticuz/chromium'),{default:puppeteer}=await import('puppeteer-core');
 const browser=await puppeteer.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:true});
 try{
  const page=await browser.newPage();
  await page.setViewport({width:560,height:794,deviceScaleFactor:2});
  await page.setOfflineMode(true);
  await page.setContent(slipHTML(d,sample));
  await page.evaluate(async()=>{
   await document.fonts.ready;
   if(document.querySelector('table.items'))return;
   const sheet=document.querySelector('.sheet'),main=document.querySelector('main');
   if(main.offsetHeight>724)document.querySelectorAll('article').forEach(r=>r.style.padding='4px 0');
   sheet.style.height=Math.max(794,main.offsetHeight+80)+'px';
   if(main.scrollWidth>sheet.clientWidth||[...document.images].some(i=>!i.naturalWidth))throw Error('SLIP_LAYOUT');
  });
  return Buffer.from(await (await page.$('.sheet')).screenshot({type:'png'}));
 }finally{await browser.close()}
}
