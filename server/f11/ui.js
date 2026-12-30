import approved from '../../docs/finance-v1.1/approved.json' with {type:'json'};
export const ui11='const approved11='+JSON.stringify(approved).replaceAll('<','\\u003c')+';\n'+String.raw`
async function center11(){
 const x=card(),msg=e('p'),body=e('div');
 x.append(title('Tài chính V1.1','Đối chiếu doanh thu, tiền nhận và các nghĩa vụ theo cơ sở.'),msg);
 mount(x);
 const call=async(q,data)=>{
  const r=await fetch('/api/orders?action=finance11'+q,data?{method:'POST',headers:{'content-type':'application/json','x-qv-confirm':'1'},body:JSON.stringify(data)}:{});
  const v=await r.json();if(!r.ok)throw Error(v.error);return v
 };
 const field=(label,node)=>{const l=e('label',null,'field');l.append(e('span',label),node);return l};
 const input=(type,value='')=>{const i=e('input');i.type=type;i.value=value;return i};
 const date=d=>d.toISOString().slice(0,10);
 const money=n=>n==null?'Chưa đủ dữ liệu':fmt(n);
 const grid=()=>{const g=e('div');g.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:12px;margin:12px 0';return g};
 try{
  const {branches}=await call('');
  if(!branches.length){msg.textContent='Cần khai báo cơ sở tại Bảng giá trước.';return}
  const pick=selection(branches.map(b=>[b.id,b.name])),from=input('date'),to=input('date'),period=selection([['day','Ngày'],['week','Tuần'],['month','Tháng'],['year','Năm'],['custom','Tùy chọn']]);
  const top=grid();top.append(field('Cơ sở',pick),field('Kỳ',period),field('Từ',from),field('Đến',to));
  x.append(top,button('Tải báo cáo',()=>refresh()),body);
  let generation=0;
  async function refresh(){
   const seq=++generation;msg.textContent='Đang tải…';body.replaceChildren();
   try{
    const v=await call('&'+new URLSearchParams({branch:pick.value,start:from.value,end:to.value}));
    if(seq!==generation)return;
    msg.textContent=v.today?'Ngày kinh doanh '+v.today:'Cần cấu hình ngày kinh doanh và quyết toán.';
    if(!from.value&&v.today)from.value=to.value=v.today;
    const section=(name,opened=false)=>{const d=e('details');d.open=opened;d.append(e('summary',name));d.style.margin='18px 0';body.append(d);return d};
    const report=section('Báo cáo',true);
    if(v.report)report.append(table(['Chỉ tiêu','Cơ sở','Toàn hệ thống'],[['Doanh thu',money(v.report.revenue),money(v.system?.revenue)],['Thực nhận từ khách',money(v.report.received),''],['Tiền vào',money(v.report.receipts),''],['Tiền ra',money(v.report.payouts),''],['Giá vốn',money(v.report.costs),''],['Chi phí',money(v.report.expenses),''],['Phân bổ về bếp',money(v.report.kitchenShare),''],['Phần bếp hưởng',money(v.report.contributions),''],['Lợi nhuận',money(v.report.profit),money(v.system?.profit)]]));
    const alerts=section('Trung tâm cảnh báo · '+v.alerts.length,true),status=selection([['','Tất cả'],['open','Đang xử lý'],['closed','Đã đóng']]),list=e('div');
    status.onchange=()=>list.replaceChildren(table(['Mã','Nguồn','Còn thiếu','Thừa','Phụ trách','Lần gửi','Trạng thái','Hạn','Lần tiếp'],v.alerts.filter(a=>!status.value||a.status===status.value).map(a=>[a.code,a.sourceId,money(a.due),money(a.excess),a.assignee,a.sent,a.status==='open'?'Đang xử lý':'Đã đóng',a.deadline?new Date(a.deadline).toLocaleString('vi-VN'):'—',a.next?new Date(a.next).toLocaleString('vi-VN'):'—'])));
    status.onchange();alerts.append(status,list);
    section('Quỹ và tài khoản',true).append(table(['Tên','Loại','Số dư'],v.funds.map(f=>[f.name,f.kind==='cash'?'Tiền mặt':'Ngân hàng',money(f.balance)])));
    if(v.internal){
     const t=v.internal,c=t.config,can=k=>t.permissions.includes(k);
     const box=section('Chuyển tiền nội bộ · THU → CHI',!!t.drafts.length);
     const write=async data=>{
      if(seq!==generation||pick.value!==v.branch)return;
      try{
       await call('',{...data,id:crypto.randomUUID(),type:'internal',branch:v.branch,confirmed:true,revision:v.revision});
       await refresh();
      }catch(err){msg.textContent='Kiểm tra lại sổ trước khi thử lại · '+err.message}
     };
     if(v.audit){
      const banks=[['','Chọn tài khoản'],...v.funds.filter(f=>f.kind==='bank').map(f=>[f.id,f.name])];
      if(banks.length<3)box.append(e('p','Cần hai tài khoản ngân hàng khác nhau tại cơ sở này.'));
      else{
       const a=selection(banks),b=selection(banks),g=e('textarea'),dest=input('text',(c?.targets||['owner']).join(','));
       a.value=c?.income||'';b.value=c?.expense||'';g.value=JSON.stringify(c?.grants||[]);
       const config=e('details');
       config.append(e('summary','Cấu hình chuyển nội bộ'),field('THU',a),field('CHI',b),
        field('Quyền JSON · member tg:ID hoặc web:tên, rights gồm create, confirm, edit, cancel, history, reconcile',g),
        field('Thông báo · owner, tg:ID có quyền history, stock-group (Zalo)',dest),
        button('Lưu cấu hình',()=>{
         let grants;
         try{grants=JSON.parse(g.value)}catch{msg.textContent='Kiểm tra JSON phân quyền.';return}
         if(a.value&&b.value&&a.value!==b.value&&confirm('Lưu cấu hình THU → CHI cho cơ sở đang chọn?'))
          write({op:'setup',income:a.value,expense:b.value,grants,targets:dest.value.split(',').map(s=>s.trim()).filter(Boolean)});
        }));
       box.append(config);
      }
     }
     if(t.configured&&can('create')){
      const n=input('number'),note=input('text'),ref=input('text');
      n.min='1';n.step='1';
      box.append(field('Số tiền đã chuyển thủ công (đ)',n),field('Nội dung',note),field('Mã ngân hàng',ref),
       button('Xem trước',()=>write({op:'draft',amount:Number(n.value),note:note.value,bankRef:ref.value})));
     }
     for(const d of t.drafts){
      const line=e('p',d.display);line.style.whiteSpace='pre-line';box.append(line);
      if(can('confirm'))box.append(button(d.warning?'Xác nhận lần hai':'Xác nhận',()=>write({op:d.warning?'again':'confirm',draftId:d.id,warning:d.warning})));
      box.append(button('Bỏ phiếu nháp',()=>write({op:'discard',draftId:d.id})));
     }
     for(const row of [...t.transactions].reverse()){
      const line=e('p',row.display);line.style.whiteSpace='pre-line';box.append(line);
      if(row.status==='cancelled')continue;
      const version={tx:row.tx,version:row.id};
      for(const mode of ['edit','cancel'])if(can(mode))box.append(button(mode==='edit'?'Sửa':'Hủy giao dịch',()=>{
       const amount=mode==='edit'?Number(prompt('Số tiền mới (đ)',row.value)):0;
       if(mode==='edit'&&!amount)return;
       const reason=prompt('Lý do điều chỉnh sổ');
       if(reason)write({...version,op:'draft',mode,amount,reason});
      }));
      if(can('reconcile'))for(const status of ['matched','missing'])if(row.status!==status)
       box.append(button(status==='matched'?'Đã nhận đủ':'CHI chưa nhận',()=>write({...version,op:'reconcile',status})));
     }
     if(t.history.length)box.append(table(['Thời gian','Mã','Thao tác','Người thực hiện','Lý do'],t.history.map(r=>[new Date(r.at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}),r.tx,r.op+' · '+r.status,r.actor,r.reason||''])));
    }
    section('Công nợ và quyết toán',true).append(table(['Nguồn','Ngày','Phải thanh toán','Đã xác nhận','Còn thiếu','Thừa'],v.obligations.map(o=>[o.code||o.id,o.day,money(o.amount),money(o.paid),money(o.due),money(o.excess)])));
    const actions={...(v.audit?{grant:'Phân quyền cơ sở'}:{}),fund:'Tạo quỹ',adjust:'Điều chỉnh đảo phiếu',categories:'Danh mục thu chi',policy:'Cấu hình quyết toán',income:'Thu khác',expense:'Chi phí',purchase:'Mua hàng',bill:'Phải trả',receivable:'Phải thu',payment:'Thanh toán công nợ',transfer:'Chuyển quỹ',count:'Đối soát',close:'Chốt doanh thu',remit:'Chuyển về bếp',accept:'Bếp xác nhận',rule:'Cấu hình quy tắc',evidence:'Chứng từ',explain:'Giải trình',extend:'Duyệt gia hạn',resolve:'Duyệt đóng'};
    const form=section('Tạo phiếu và cấu hình',true),kind=selection(Object.entries(actions)),fields=grid(),feedback=e('p');
    let values={};
    const redraw=()=>{
     const type=kind.value;values={};fields.replaceChildren();feedback.textContent='';
     const add=(k,label,node,read=i=>i.value.trim())=>{fields.append(field(label,node));values[k]=()=>read(node);return node};
     const str=(k,label,value='')=>add(k,label,input('text',value));
     const num=(k,label,value='')=>add(k,label,input('number',value),i=>i.value===''?null:Number(i.value));
     const select=(k,label,pairs)=>add(k,label,selection([['','Chọn…'],...pairs]));
     const json=(k,label,data)=>{const t=e('textarea');t.rows=8;t.value=JSON.stringify(data,null,2);return add(k,label,t,i=>JSON.parse(i.value))};
     const funds=v.funds.map(f=>[f.id,f.name+' · '+fmt(f.balance)]);
     const categories=v.categories||[];
     if(type==='grant'){
      add('member','Tên tài khoản quản trị trên web',input('text'),i=>'web:'+i.value.trim());
      json('rights','Quyền read, write, approve, configure · [] để thu hồi',[]);
      json('funds','Mã quỹ được phép dùng · [] để không cấp quyền quỹ',[]);
     }
     if(type==='categories')json('categories','Danh mục',categories.length?categories:approved11.categories);
     if(type==='adjust')select('ref','Phiếu gốc',v.reversible.map(r=>[r.id,r.note+' · '+fmt(r.amount)]));
     if(type==='fund'){str('name','Tên quỹ');select('kind','Loại',[['cash','Tiền mặt'],['bank','Ngân hàng']]);num('opening','Số dư đầu kỳ')}
     if(type==='policy'){
      const p=v.policy||v.policyDraft||approved11;
      str('zone','Múi giờ',p.zone);str('cutoff','Bắt đầu ngày',p.cutoff);
      select('kitchen','Bếp',branches.filter(b=>b.id!==pick.value).map(b=>[b.id,b.name])).value=p.kitchen||'';
      select('ownership','Loại điểm bán',[['own','Bếp đầu tư'],['partner','Đối tác']]).value=p.ownership||'';
      select('costSource','Nguồn nguyên liệu chịu giá vốn',[['kitchen','Bếp trung tâm cung cấp'],['outlet','Điểm bán tự mua']]).value=p.costSource||'';
      num('bps','Tỷ lệ bếp (đơn vị 0,01%)',p.bps);add('limit','Hạn mức nợ (đ)',input('number',p.limit??''),i=>i.value===''?null:Number(i.value));
      add('effective','Hiệu lực từ',input('date'));add('allowDebt','Cho chốt khi còn nợ',selection([['','Chọn…'],['yes','Có'],['no','Không']]),i=>i.value?i.value==='yes':null);
     }
     if(type==='rule'){
      const r=select('code','Quy tắc',v.rules.map(a=>[a.code,a.code+' · '+a.name]));
      const data=json('config','Cấu hình JSON · thời gian theo mili giây',{active:false});
      r.onchange=()=>{data.value=JSON.stringify(v.rules.find(a=>a.code===r.value)?.config||{active:false},null,2)};
     }
     if(type==='close')add('day','Ngày chốt',input('date',v.today||''));
     if(['income','expense','bill','purchase','receivable'].includes(type)){
      str('document','Mã chứng từ');select('category','Danh mục',categories.map(c=>[c.id,c.name]));
      if(type==='bill'){
       select('recurring','Nghĩa vụ định kỳ nếu có',[['rent','Thuê'],['utilities','Điện nước'],['salary','Lương'],['software','Internet và phần mềm'],['tax','Thuế'],['other','Khác']]);
      }
      if(type==='purchase'||type==='bill'){
       select('inbound',type==='purchase'?'Phiếu nhập đã trả tiền':'Phiếu nhập mua chịu (nếu có)',v.inbound.map(i=>[i.id,[i.id,...(i.lines||[]).map(l=>l.name+' × '+l.quantity+' '+l.unit)].join(' · ')]));
      }
     }
     if(['payment','remit'].includes(type)){
      const opts=v.obligations.filter(o=>o.due>0&&(type==='remit')===(o.type==='close'));
      const ref=select('ref','Nghĩa vụ',opts.map(o=>[o.id,(o.code||o.id)+' · '+fmt(o.due)]));
      values.expected=()=>opts.find(o=>o.id===ref.value)?.due;
      const f=select('account','Quỹ',funds);
      values.direction=()=>['bill','close'].includes(opts.find(o=>o.id===ref.value)?.type)?'from':'to';
     }
     if(type==='accept')select('ref','Khoản chờ xác nhận',v.pending.map(o=>[o.id,o.branch+' · '+fmt(o.amount)]));
     if(['transfer','expense','purchase'].includes(type))select('from','Quỹ chi',funds);
     if(['transfer','income','accept'].includes(type))select('to','Quỹ nhận',funds);
     if(type==='count')select('fund','Quỹ',funds);
     if(['evidence','explain','extend','resolve'].includes(type))select('ref','Hồ sơ',v.alerts.filter(a=>a.status==='open').map(a=>[a.id,a.code+' · '+a.sourceId]));
     const drafts=v.proposals.filter(r=>r.type===type);
     if(drafts.length)select('proposal','Duyệt đề nghị',drafts.map(r=>[r.id,r.note+' · '+fmt(r.amount)]));
     if(type==='extend'||['bill','receivable'].includes(type))add(type==='extend'?'deadline':'dueAt','Hạn theo giờ máy',input('datetime-local'),i=>i.value?Date.parse(i.value):undefined);
     if(!['grant','categories','policy','fund','rule','close','accept'].includes(type)){
      if(!['evidence','explain','extend','resolve'].includes(type)){
       num('amount','Số tiền (đ)');str('bankRef','Mã giao dịch nếu qua ngân hàng');
      }
      str('note','Nội dung');
     }
    };
    kind.onchange=redraw;redraw();
    const attempts=new Map();
    const save=button('Kiểm tra và xác nhận',async()=>{
     save.disabled=true;
     try{
      const data=Object.fromEntries(Object.entries(values).map(([k,f])=>[k,f()]));
      if(data.direction){data[data.direction]=data.account;delete data.direction;delete data.account}
      if(!confirm([pick.selectedOptions[0].text,actions[kind.value],JSON.stringify(data,null,2),'Xác nhận ghi sổ?'].join('\n')))return;
      const key=JSON.stringify([kind.value,data]);
      if(!attempts.has(key))attempts.set(key,crypto.randomUUID());
      await call('',{...data,type:kind.value,branch:v.branch,revision:v.revision,id:attempts.get(key),confirmed:true});
      await refresh();msg.textContent='Đã ghi nhận.';
     }catch(err){feedback.textContent=err.message+' · Tải lại sổ trước khi thử lại.'}finally{save.disabled=false}
    });
    form.append(kind,fields,save,feedback);
    if(v.audit?.length)section('Nhật ký cơ sở · 100 thao tác gần nhất').append(table(['Giờ Việt Nam','Người thực hiện','Kênh','Thao tác','Mã','Tham chiếu'],v.audit.map(a=>[new Date(a.at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}),a.actor,a.source,a.type,a.id,a.ref||'—'])));
    if(v.reports){
     const panel=section('Báo cáo V1.1 · toàn hệ thống hôm nay'),choose=selection(v.reports.menu),out=e('pre'),cfg=e('textarea');
     choose.value='BC14';out.style.whiteSpace='pre-wrap';cfg.rows=12;cfg.value=JSON.stringify(v.reports.config,null,2);
     choose.onchange=()=>{out.textContent=''};
     panel.append(choose,button('Xem trước',async()=>{
      const code=choose.value;
      try{const r=await call('&reportCode='+code);if(choose.value===code)out.textContent=r.text}catch{out.textContent='Không thể đối chiếu dữ liệu'}
     }),out,field('Cấu hình chung · giờ Việt Nam, thứ Hai = 1, Chủ nhật = 7',cfg),
     e('p','BC01 06h, BC02 14h, BC03 22h. Đích nhận gồm owner, group (Telegram) và stock-group (Zalo). BC04–BC15 chỉ xem theo yêu cầu.'),
     button('Lưu cấu hình báo cáo',async()=>{
      try{
       const config=JSON.parse(cfg.value);
       if(!confirm('Áp dụng cấu hình gửi báo cáo toàn hệ thống?'))return;
       await call('',{id:crypto.randomUUID(),type:'reportConfig',config,confirmed:true,revision:v.revision,branch:v.branch});
       await refresh();
      }catch{out.textContent='Chưa lưu. Kiểm tra cấu hình và tải lại sổ.'}
     }));
    }
    section('Danh sách quy tắc').append(table(['Mã','Quy tắc','Trạng thái'],v.rules.map(a=>[a.code,a.name,a.state])));
   }catch(err){msg.textContent=err.message}
  }
  pick.onchange=()=>{from.value=to.value='';period.value='day';refresh()};
  period.onchange=()=>{
   if(!from.value||period.value==='custom')return;
   const d=new Date(from.value),last=new Date(d);
   if(period.value==='week'){d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);last.setTime(+d+6*86400000)}
   if(period.value==='month'){d.setUTCDate(1);last.setUTCMonth(d.getUTCMonth()+1,0)}
   if(period.value==='year'){d.setUTCMonth(0,1);last.setUTCMonth(11,31)}
   from.value=date(d);to.value=date(last);refresh();
  };
  await refresh();
 }catch(err){msg.textContent=err.message}
}
`;
