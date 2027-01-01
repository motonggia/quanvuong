import {money,stamp} from './format.js';
import {slipType} from '../slips.js';

const names={PT:'PHIẾU THU',PC:'PHIẾU CHI',NB:'CHUYỂN NỘI BỘ'};
const group=rows=>rows.length+' phiếu · '+money(rows.reduce((s,r)=>s+r.amount,0));
const date=at=>stamp(at).slice(0,10);
const clean=s=>String(s||'Chưa xác định').replace(/[\r\n\t]+/g,' ').replace(/\d(?:[ .-]?\d){7,}/g,'••••').slice(0,120);
export function receipts(db,now){
 const today=date(now),all=new Map(),byPost=new Map();
 for(const e of db.journal){
  if(!Number.isFinite(e.at)||e.at>now)continue;
  const p=all.get(e.wireId||e.ref);
  if(e.type==='wireRequest'){
   all.set(e.id,{...e,amount:e.plan.amount,note:e.plan.note,capital:e.plan.type==='capital'});
  }else if(e.type==='wirePurpose'&&p)p.note=e.note;
  else if(e.type==='wireCheck'&&p)p.proof=e.held?null:e;
  else if(e.type==='wireVoid'&&p)p.voided=true;
  else if(e.type==='adjust'||e.adjustRef){
   const row=byPost.get(e.adjustRef||e.ref);
   if(row){
    if(e.operation==='edit')row.amount=e.newAmount;
    else row.voided=true;
   }
  }else{
   const kind=slipType(e);
   if(!Object.hasOwn(names,kind)||!Number.isSafeInteger(e.amount))continue;
   const row=all.get(e.wireId)||{...e,kind,capital:e.type==='capital'};
   row.posted=e.at;
   byPost.set(e.id,row);all.set(row.id,row);
  }
 }
 const rows=[...all.values()],pending=rows.filter(r=>!r.posted&&!r.voided);
 const blocks=Object.entries(names).map(([kind,title])=>{
  const list=rows.filter(r=>r.kind===kind),created=list.filter(r=>date(r.at)===today);
  const posted=list.filter(r=>!r.voided&&r.posted&&date(r.posted)===today);
  const old=posted.filter(r=>date(r.at)!==today);
  const capital=posted.filter(r=>r.capital);
  return ['■ '+title+' ■','▪ Lập hôm nay · '+group(created),
   '🟢 Đã chốt · '+group(created.filter(r=>r.posted&&!r.voided)),
   '🟡 Chưa chốt · '+group(created.filter(r=>!r.posted&&!r.voided)),
   '▪ Đã hủy · '+group(created.filter(r=>r.voided)),
   ...(old.length?['▪ Phiếu cũ chốt hôm nay · '+group(old)]:[]),
   '▪ '+({PT:'Thực thu',PC:'Thực chi',NB:'Đã chuyển nội bộ'})[kind]+' hôm nay · '+group(posted),
   ...(capital.length?['▪ Trong đó vốn bổ sung · '+group(capital)]:[])].join('\n');
 });
 blocks.push(['■ PHIẾU ĐANG TREO ■','▪ Tổng · '+group(pending),...pending.map(r=>
  (date(r.at)===today?'🟡 ':'🔴 ')+r.code+' · '+money(r.amount)+' · '+date(r.at)+' · '+clean(r.note)+' · '+
  (r.proof?.errors?.length?'Chờ đối chiếu':r.proof||r.plan.photo20?'Chờ xác nhận':'Chờ chuyển khoản'))].join('\n'));
 const bills=db.journal.filter(b=>b.type==='bill'&&b.party&&b.at<=now);
 if(bills.length){
  const due=bills.map(b=>b.amount-(b.paid||0)-db.journal.filter(e=>e.type==='payment'&&e.branch===b.branch&&e.ref===b.id&&e.at<=now).reduce((s,e)=>s+e.amount,0)).filter(x=>x>0);
  blocks.push('■ CÔNG NỢ NCC ■\n▪ Còn nợ · '+due.length+' phiếu · '+money(due.reduce((s,n)=>s+n,0)));
 }
 return {pending,text:blocks.join('\n\n')};
}
export function receiptButtons(pending,actor,page=0){
 const list=pending.filter(x=>x.actor===actor);
 const last=Math.max(0,Math.ceil(list.length/12)-1);
 page=Math.min(page,last);
 const rows=list.slice(page*12,page*12+12).map(p=>[
  {text:(p.proof||p.plan.photo20?'Duyệt ':'Xem ')+p.code+' · '+money(p.amount),callback_data:'wf:inspect:'+p.id},
  {text:'Hủy',callback_data:'wf:cancel:'+p.id}]);
 const nav=[];
 for(const [label,n] of [['Trang trước',page-1],['Trang sau',page+1]])if(n>=0&&n<=last)nav.push({text:label,callback_data:'wf:queue:'+String(n).padStart(32,'0')});
 if(nav.length)rows.push(nav);
 return rows;
}
