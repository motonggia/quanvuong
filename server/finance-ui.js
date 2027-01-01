import {ui11} from './f11/ui.js';
// Loaded into the existing dashboard; all reads and writes are also role-checked on the server.
export const financeUI=String.raw`
function selection(list){
 const s=e('select');for(const [value,name] of list){const opt=e('option',name);opt.value=value;s.append(opt)}return s
}
function registerLists(panel,box){
 const labels={branches:'Điểm bán',suppliers:'Nhà cung cấp',employees:'Nhân viên',categories:'Danh mục thu chi',promotions:'Khuyến mại'};
 const d=e('details'),kind=selection(Object.entries(labels)),pick=e('select'),id=e('input'),name=e('input'),active=selection([['yes','Đang dùng'],['no','Ngừng dùng']]),note=e('p');
 id.placeholder='Mã';name.placeholder='Tên';
 const read=()=>JSON.parse(box.value)[kind.value];
 function choose(){const v=read().find(v=>v.id===pick.value);id.value=v?.id||'';id.disabled=!!v;name.value=v?.name||'';active.value=v?.active===false?'no':'yes'}
 function load(){pick.replaceChildren(new Option('Thêm mới',''));for(const v of read())pick.append(new Option(v.id+' · '+v.name,v.id));choose()}
 kind.onchange=load;pick.onchange=choose;load();
 d.append(e('summary','Điểm bán, nhà cung cấp, nhân viên, thu chi và khuyến mại'),kind,pick,id,name,active,button('Cập nhật danh mục vào bản nháp',()=>{
  try{
   const obj=JSON.parse(box.value),list=obj[kind.value],existing=list.find(x=>x.id===id.value.trim());
   if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(id.value.trim())||!name.value.trim()||(!pick.value&&existing))throw Error('Kiểm tra mã trùng hoặc tên trống.');
   const item={id:id.value.trim(),name:name.value.trim(),active:active.value==='yes'};
   if(existing)Object.assign(existing,item);else list.push(item);
   box.value=JSON.stringify(obj,null,2);load();note.textContent='Đã cập nhật bản nháp. Nhập lý do và lưu thay đổi.';
  }catch(err){note.textContent=err.message}
 }),note);panel.append(d)
}
async function voucherPage(){
 const x=card(),q=e('input'),day=e('input'),list=e('div'),msg=e('p');
 q.placeholder='Mã đơn, phiếu hoặc nội dung';day.type='date';
 x.append(title('CHỨNG TỪ','Tìm theo ngày lưu hoặc giao dịch'),q,day,button('Xóa lọc',()=>{q.value=day.value='';q.oninput?.()}),msg,list);mount(x);
 try{
  const rows=await orderApi('vouchers');
  const names={inbound:'Nhập kho',order:'Đơn hàng',income:'Phiếu thu',expense:'Phiếu chi'};
  const draw=()=>{
   list.replaceChildren();
   const items=rows.filter(r=>(!day.value||r.at.startsWith(day.value))&&[r.ref,r.label,names[r.kind]].join(' ').toLowerCase().includes(q.value.trim().toLowerCase()));
   msg.textContent=items.length+' chứng từ';
   for(const r of items){
    const box=e('details'),img=e('img'),a=e('a','Tải ảnh');
    const url='/api/orders?action=voucher&id='+encodeURIComponent(r.id);
    a.href=url+'&download=1';a.download='';img.style.cssText='width:100%;height:auto;display:block';img.alt='Ảnh chứng từ '+r.ref;
    box.ontoggle=()=>{if(box.open&&!img.src)img.src=url};
    box.append(e('summary',r.at.slice(0,10)+' · '+(r.label.startsWith('QV · ')?r.label:names[r.kind]+' · '+r.label)),e('p','Mã giao dịch '+r.ref+' · '+Math.ceil(r.size/1024)+' KB'),a,img);
    if(r.label.startsWith('QV · ')){
     const again=button('Gửi lại Telegram riêng',async()=>{
      if(!confirm('Gửi lại ảnh này cho chủ quán?'))return;
      again.disabled=true;
      try{
       const response=await fetch('/api/orders?action=slip-resend&id='+encodeURIComponent(r.id),{method:'POST',headers:{'x-qv-confirm':'1'}});
       const result=await response.json();
       msg.textContent=result.status==='sent'?'Telegram đã nhận yêu cầu gửi ảnh.':'Chưa xác minh được việc gửi ảnh.';
      }catch{msg.textContent='Chưa xác minh được việc gửi ảnh.'}
      finally{again.disabled=false}
     });
     box.append(again);
    }
    list.append(box);
   }
  };
  q.oninput=day.onchange=draw;draw();
 }catch{msg.textContent='Chỉ chủ quán được xem. Vui lòng kiểm tra quyền và kết nối.'}
}
async function financePage(){
 const x=card(),status=e('p','Đang đọc sổ…','notice');
 x.append(title('THU CHI & CÔNG NỢ','Chỉ ghi sổ sau khi kiểm tra thực tế. Mã QR không xác nhận thanh toán.'),status);mount(x);
 if(typeof center11==='function')x.prepend(button('Chứng từ',voucherPage),button('Trung tâm tài chính V1.1',center11));
 try{
 const [initial,master]=await Promise.all([orderApi(typeof center11==='function'?'finance11':'finance'),orderApi('master')]);
 const j=initial.legacy?await orderApi('finance'):initial;
 if(typeof center11==='function'&&!initial.legacy){
  status.textContent='Mở trung tâm V1.1 để xem sổ theo cơ sở, thu chi và quyết toán.';
  productionForm(x,master.data.items||[]);return;
 }
 status.textContent='';
 const period=selection([['0','Hôm nay · '+j.today],['1','Tháng này'],['2','Toàn kỳ']]),stats=e('div');
 function totals(){
  const t=j.totals[period.value];
  stats.replaceChildren(table(['Chỉ tiêu','Số tiền'],[['Đơn xác nhận',fmt(t.revenue)],['Thu của khách',fmt(t.receipts)],['Thu khác',fmt(t.income)],['Chi hoạt động',fmt(t.expenses)],['Trả nhà cung cấp',fmt(t.payouts)],['Dòng tiền mặt ròng',fmt(t.cash)],['Dòng tiền ngân hàng ròng',fmt(t.bank)],['Giá vốn',t.cost===null?'Thiếu giá vốn':fmt(t.cost)],['Lãi lỗ ước tính',t.profit===null?'Chưa đủ dữ liệu':fmt(t.profit)],['Phải thu toàn kỳ',fmt(t.due)],['Phải trả toàn kỳ',fmt(t.payable)]]));
 }
 period.onchange=totals;totals();x.append(period,stats);
 const kinds={receipt:'Thu tiền đơn hàng',income:'Thu khác',expense:'Chi hoạt động',bill:'Ghi nợ nhà cung cấp',supplier:'Trả nhà cung cấp'};
 const methods={cash:'Tiền mặt',bank:'Chuyển khoản',credit:'Ghi nợ'};
 productionForm(x,master.data.items||[]);
 const vendors=master.data.suppliers.filter(s=>s.active);
 const vendor=b=>b.vendor+' · '+b.day+' · '+b.note;
 function form(type,row){
  const dialog=e('dialog'),amount=e('input'),note=e('input'),bank=e('input'),method=selection(Object.entries(methods).slice(0,2)),vendorPick=selection(vendors.map(s=>[s.id,s.name])),feedback=e('p');
  const ref=row?.id||'',expected=row?row.amount-row.paid:null,uuid=crypto.randomUUID();
  const who=row?(type==='receipt'?row.label+' · '+row.customer:vendor(row)):'';
  amount.type='number';amount.min='1';amount.step='1';amount.placeholder='Số tiền (đ)';
  if(row)amount.value=expected;
  note.placeholder='Nội dung bắt buộc';if(row)note.value=kinds[type];
  bank.placeholder='Mã giao dịch trên sao kê';bank.hidden=true;method.onchange=()=>{bank.hidden=method.value!=='bank'};
  const confirmBtn=button('Kiểm tra và xác nhận',async()=>{
   const entry={id:uuid,type,amount:Number(amount.value),method:type==='bill'?'credit':method.value,ref:type==='bill'?vendorPick.value:ref,expected,note:note.value.trim(),bankRef:bank.hidden?'':bank.value.trim(),confirmed:true};
   if(!entry.note||!Number.isSafeInteger(entry.amount)||entry.amount<=0||(row&&entry.amount>expected)||(!bank.hidden&&!entry.bankRef)||(type==='bill'&&!entry.ref)){feedback.textContent='Kiểm tra số tiền, nội dung và mã giao dịch hoặc nhà cung cấp.';return}
   const target=type==='bill'?vendorPick.selectedOptions[0].text:who;
   if(!confirm([kinds[type],target,fmt(entry.amount),methods[entry.method],entry.bankRef,entry.note,row?'Còn lại '+fmt(expected-entry.amount):'','Xác nhận ghi sổ?'].filter(Boolean).join('\n')))return;
   confirmBtn.disabled=true;
   try{
    const r=await fetch('/api/orders?action=finance',{method:'POST',headers:{'content-type':'application/json','x-qv-confirm':'1'},body:JSON.stringify(entry)});
    const result=await r.json();if(!r.ok){feedback.textContent=result.error;if(r.status===400)confirmBtn.disabled=false;return}
    dialog.close();if(page==='finance')await financePage()
   }catch{feedback.textContent='Chưa rõ kết quả. Đóng và tải lại sổ để kiểm tra.'}
  });
  dialog.style.cssText='max-width:min(410px,92vw);border:0;border-radius:16px;padding:22px';
  const body=e('div');body.style.cssText='display:grid;gap:12px';
  body.append(e('h2',kinds[type]),e('p',who+(row?' · Còn '+fmt(expected):'')),type==='bill'?vendorPick:method,amount,bank,note,feedback,confirmBtn,button('Đóng',()=>dialog.close(),'btn alt'));
  dialog.append(body);document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal()
 }
 for(const type of ['income','expense','bill'])x.append(button(kinds[type],()=>form(type),'btn alt'));
 const customers=new Map();
 for(const o of j.sales)customers.set(o.customer,(customers.get(o.customer)||0)+o.amount-o.paid);
 const rows=j.sales.slice().reverse();
 x.append(e('h2','Công nợ khách hàng'),table(['Khách hàng','Còn nợ'],[...customers].map(([k,n])=>[k,fmt(n)])),table(['Đơn','Khách hàng','Giá trị','Đã thu','Còn lại','Thao tác'],rows.map(o=>[o.label,o.customer,fmt(o.amount),fmt(o.paid),fmt(o.amount-o.paid),o.paid<o.amount?button('Thu tiền',()=>form('receipt',o)):'Đã thu đủ'])));
 x.append(e('h2','Phải trả nhà cung cấp'),table(['Khoản nợ','Đã trả','Còn lại','Thao tác'],j.bills.map(b=>[vendor(b),fmt(b.paid),fmt(b.amount-b.paid),b.paid<b.amount?button('Trả tiền',()=>form('supplier',b)):'Đã trả đủ'])));
 x.append(e('h2','Sổ giao dịch'),table(['Ngày','Loại','Nội dung','Phương thức','Mã đối soát','Số tiền'],j.events.slice().reverse().map(v=>[v.day,kinds[v.type],v.note,methods[v.method],v.bankRef,fmt(v.amount)])));
 }catch(err){status.textContent=err.message}
}
function productionForm(x,items){
 const products=items.filter(i=>i.active&&i.kind==='product'&&i.batchMode);
 if(!products.length)return;
 const pick=selection(products.map(i=>[i.sku,i.name])),qty=e('input'),msg=e('p');
 qty.placeholder='Số lượng sản xuất';
 const lotBox=e('div');
 const refreshLots=async()=>{
  const sku=pick.value;
  lotBox.replaceChildren();
  if(!products.find(i=>i.sku===sku)?.lotSource)return;
  try{
   const lots=await orderApi('lots',{sku});
   if(sku!==pick.value)return;
   lotBox.replaceChildren();
   if(!lots.length)lotBox.append(e('p','Chưa có lô nhập còn gạo.'));
   for(const l of lots){
    const input=e('input');input.dataset.lot=l.id;input.placeholder='kg thực dùng';
    lotBox.append(e('p',l.id+' · '+l.party+' · còn '+l.left+' kg'),input);
   }
  }catch{if(sku===pick.value)lotBox.textContent='Không đọc được danh sách lô.'}
 };
 pick.onchange=refreshLots;refreshLots();
 const preview=button('Xem trước sản xuất',async()=>{
  const draft={id:crypto.randomUUID(),sku:pick.value,qty:Number(qty.value.replace(',','.'))};
  if(products.find(i=>i.sku===pick.value)?.lotSource)draft.lots=Array.from(lotBox.querySelectorAll('input')).filter(i=>i.value.trim()).map(i=>({id:i.dataset.lot,used:Number(i.value.replace(',','.'))}));
  preview.disabled=true;
  try{
   const r=await orderApi('batch',draft);
   const lines=r.changes.map(o=>o.name+' '+o.before+' → '+o.after+' '+o.unit);
   if(r.lots)lines.push(...r.lots.map(l=>l.id+' · '+l.used+' kg · '+fmt(l.cost)),'Tỷ lệ đầu ra '+r.yieldRatio.toFixed(3));
   if(!confirm([...lines,'Giá vốn mẻ '+(r.cost==null?'chưa đủ dữ liệu':fmt(r.cost)),'Xác nhận sản xuất?'].join('\n')))return;
   const res=await fetch('/api/orders?action=batch',{method:'POST',headers:{'content-type':'application/json','x-qv-confirm':'1'},body:JSON.stringify({...draft,confirmed:true,revision:r.revision})});
   const v=await res.json();if(!res.ok)throw Error(v.error);
   msg.textContent=v.duplicate?'Phiếu đã ghi':'Đã ghi '+v.id;qty.value='';refreshLots();
  }catch(err){msg.textContent=err.message}finally{preview.disabled=false}
 });
 x.append(e('h2','Sản xuất theo định lượng'),pick,qty,lotBox,preview,msg)
}
async function auditPage(){
 const x=card();x.append(title('NHẬT KÝ','Lịch sử thao tác và trạng thái hệ thống'));mount(x);
 try{
 const rows=await orderApi('audit'),term=e('input'),list=e('div');
 term.placeholder='Tìm người thao tác, mã hoặc lý do';
 let offset=0;
 const more=button('Xem thêm',async()=>{
  more.disabled=true;
  try{
   const response=await fetch('/api/orders?action=audit&offset='+(offset+200));
   if(!response.ok)throw Error();
   const next=await response.json();rows.push(...next);offset+=200;more.hidden=next.length<200;filter()
  }catch{x.append(e('p','Tải thêm thất bại'))}finally{more.disabled=false}
 });
 more.hidden=rows.length<200;
 function detail(r){const d=e('details');d.append(e('summary','Chi tiết'),e('p','Trước '+(r.before||'—')),e('p','Sau '+(r.after||'—')));return d}
 function filter(){list.replaceChildren(table(['Thời gian','Người thao tác','Nguồn','Thao tác','Mã','Lý do','Mã truy vết','Thay đổi'],rows.filter(r=>JSON.stringify(r).toLowerCase().includes(term.value.toLowerCase())).map(r=>[r.at,r.actor,r.source,r.action,r.id,r.reason,r.tx,detail(r)])))}
 term.oninput=filter;filter();x.append(term,list,more);
 const status=e('p');status.style.whiteSpace='pre-wrap';x.append(status);
 const result=await orderApi('operations');status.textContent=result.text||''
 }catch(err){x.append(e('p',err.message))}
}
`+(process.env.QV_FINANCE11==='true'?ui11:'');
