import {project,flowRow} from './f11/ledger.js';
import {fundName} from './f11/fund-labels.js';
import {money,stamp} from './reports/format.js';

const safe=n=>Number.isSafeInteger(n)?n:null;
const sum=list=>list.reduce((a,b)=>a==null||b==null?null:safe(a+b),0);
const full=n=>n==null?'Chưa xác định':n.toLocaleString('vi-VN')+'đ';
const key=o=>o?.partyId||o?.customer||null;

// Freeze numbers from the same revision used by f11_append or tg_book_pair.
// A competing write invalidates both the proposed posting and these figures.
export function freezeSummary(db,e,env=process.env){
 if(e.adjustRef)return;
 if(!['payment','purchase','expense','capital','income','remit','accept','transfer'].includes(e.type))return;
 const {funds,rows,obligations}=project(db,e.branch);
 const balances=funds.map(f=>({
  id:f.id,name:fundName(f,env)||'Chưa xác định',before:f.balance,
  after:safe(f.balance+(e.to===f.id?e.amount:0)-(e.from===f.id?e.amount:0))
 }));
 const accounts=[e.from,e.to].filter(Boolean).map(id=>balances.find(f=>f.id===id));
 if(accounts.some(f=>!f))throw Error('UNKNOWN_FUND');
 const entries=[...rows,e].map(flowRow).filter(r=>r.day===e.day&&!['transfer','internal'].includes(r.type)&&r.reverses!=='transfer');
 const incoming=sum(entries.filter(r=>r.to).map(r=>r.amount));
 const outgoing=sum(entries.filter(r=>r.from).map(r=>r.amount));
 const summary={accounts,total:sum(balances.map(f=>f.after)),incoming,outgoing,net:sum([incoming,outgoing==null?null:-outgoing])};
 if(e.type==='payment'){
  const source=obligations.find(o=>o.id===e.ref);
  if(source){
   const id=key(source),payable=source.type==='bill';
   const open=obligations.filter(o=>o.id!==source.id&&o.due>0&&(payable?o.type==='bill':['sale','receivable'].includes(o.type)));
   const left=Math.max(0,source.due-e.amount);
   const unknown=open.some(o=>!key(o));
   const total=id&&!unknown?sum([left,...open.filter(o=>key(o)===id).map(o=>o.due)]):null;
   summary.debt={amount:source.amount,paid:source.paid,left,excess:e.excess,total,payable};
  }
 }
 e.summary17=summary;
}
export function managerialSlip(d,e){
 const s=e.summary17;
 if(!s)return d;
 const entries=d.entries.map(entry=>entry.slice()),nb=d.kind==='NB';
 const lines=['QUÁN VUÔNG | TÀI CHÍNH','', '■ '+d.title.toUpperCase()+' ■','▪ '+d.code+' · '+stamp(e.at),'▪ '+entries[0][1]];
 if(!nb)lines.push('▪ '+entries[1].join(' · ').slice(0,90));
 lines.push('▪ '+(d.kind==='PC'?'Chi':nb?'Chuyển':'Thu')+' · '+money(d.total),'🟢 '+d.status);
 function value(label,n,plus=false){
  entries.push([label,full(n)]);
  lines.push('▪ '+label+' · '+(plus&&n>0?'+':'')+money(n));
 }
 function pair(label,a,b){
  entries.push([label,full(a)+' → '+full(b)]);
  lines.push('▪ '+label.slice(0,65)+' · '+money(a)+' → '+money(b));
 }
 if(nb){
  entries.splice(1,2);
  lines.push('','■ SỐ DƯ TRƯỚC → SAU ■');
  for(const f of s.accounts)pair(f.name,f.before,f.after);
  pair('Tổng hai tài khoản',sum(s.accounts.map(f=>f.before)),sum(s.accounts.map(f=>f.after)));
 }else{
  const f=s.accounts[0];
  const label=entries.find(([k])=>k==='Quỹ');if(label)label[1]=f.name;
  lines.push('','■ '+(d.kind==='PT'?'TÀI KHOẢN THU':'TÀI KHOẢN CHI')+' ■','▪ '+f.name.slice(0,90));
  entries.push(['Số dư trước',full(f.before)],['Số dư sau',full(f.after)]);
  lines.push('▪ Số dư trước · '+money(f.before),'▪ '+(d.kind==='PT'?'Thu':'Chi')+' lần này · '+money(d.total),(f.after==null?'⚪':f.after<0?'🔴':'🔵')+' Số dư sau · '+money(f.after));
 }
 const debt=s.debt;
 if(debt){
  lines.push('','■ CÔNG NỢ ■');
  value('Giá trị hóa đơn',debt.amount);
  value('Đã trả trước đó',debt.paid);
  value('Thanh toán lần này',d.total);
  value(debt.payable?'Hóa đơn còn phải trả':'Đơn còn phải thu',debt.left);
  if(debt.excess)value('Thanh toán thừa',debt.excess);
  value(debt.payable?'Tổng nợ nhà cung cấp':'Tổng phải thu của khách',debt.total);
 }
 lines.push('','■ TỔNG QUAN TRONG NGÀY ■');
 value('Tổng thu',s.incoming);value('Tổng chi',s.outgoing);value('Chênh lệch',s.net,true);value('Tổng số dư cơ sở',s.total);
 return {...d,entries,caption:lines.join('\n')+'\n\nQUANVUONG.ONLINE'};
}
export function externalSlip(d,e){
 const entries=[],lines=['QUÁN VUÔNG','■ XÁC NHẬN THANH TOÁN ■','▪ '+d.code+' · '+d.at];
 const debt=e.summary17?.debt;
 const add=(label,n)=>{entries.push([label,full(n)]);lines.push('▪ '+label+' · '+money(n))};
 if(debt){add('Giá trị hóa đơn',debt.amount);add('Đã trả trước đó',debt.paid)}
 add('Thanh toán lần này',d.total);
 if(debt){add('Còn lại của hóa đơn',debt.left);if(debt.excess)add('Thanh toán thừa',debt.excess)}
 return {kind:d.kind,title:d.title,code:d.code,at:d.at,total:d.total,status:d.status,entries,external:true,caption:lines.join('\n')+'\n\nQUANVUONG.ONLINE'};
}
