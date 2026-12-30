import {check,project,report,last} from '../f11/ledger.js';
import {money} from './format.js';
const total=(a,f=x=>x)=>a.reduce((s,x)=>{
 const v=f(x);
 if(s===null||!Number.isSafeInteger(v))return null;
 check(Number.isSafeInteger(s+v),'OVERFLOW');
 return s+v;
},0);
const num=n=>n.toLocaleString('fr-FR').replaceAll('\u202f',' ');
const avg=(n,d)=>d&&Number.isSafeInteger(n)&&n%d===0?n/d:null;
const date=t=>new Date(t+25200000).toISOString().slice(0,10);
export function metrics(db,at){
 const day=date(at),rows=db.journal,entries=rows.filter(r=>r.day===day);
 const sales=db.ledger.sales.filter(o=>o.day===day),m={};
 const policies=rows.filter(r=>r.type==='policy'&&r.effective<=day).sort((a,b)=>a.effective.localeCompare(b.effective));
 const shops=[...new Set(policies.map(r=>r.branch))].map(branch=>{
  const {obligations}=project(db,branch);
  const close=obligations.find(o=>o.type==='close'&&o.day===day);
  const policy=close||last(policies.filter(x=>x.branch===branch),'policy');
  const r=report(db,branch,day,day);
  return {branch,close,policy,...r};
 });
 const kitchens=[...new Set(shops.map(s=>s.policy.kitchen))];
 const scoped=shops.length&&shops.every(s=>!kitchens.includes(s.branch))&&
  db.branches.filter(b=>b.active).every(b=>kitchens.includes(b.id)||shops.some(s=>s.branch===b.id))&&
  sales.every(o=>shops.some(s=>s.branch===o.branch))&&new Set(sales.map(o=>o.id)).size===sales.length;
 const projected=db.branches.map(b=>project(db,b.id));
 const debts=projected.flatMap(p=>p.obligations);
 if(!db.branches.some(b=>b.active))return m;
 const pending=rows.filter(r=>r.type==='proposal'&&r.draft.type==='expense'&&date(r.at)===day&&!rows.some(t=>t.proposal===r.id));
 m.pending=total(pending,r=>r.draft.amount);m.pendingCount=num(pending.length);
 const funds=projected.flatMap(p=>p.funds).filter(f=>date(f.at)<=day);
 for(const kind of ['cash','bank']){
  const group=funds.filter(f=>f.kind===kind);
  if(!group.length)continue;
  const flow=dir=>total(group,f=>total(entries.filter(x=>x.type!=='internal'&&x[dir]===f.id),x=>x.amount));
  const counts=group.map(f=>{
   const changes=entries.filter(x=>x.fund===f.id||x.from===f.id||x.to===f.id);
   return changes.at(-1)?.type==='count'?changes.at(-1):null;
  });
  m[kind+'In']=flow('to');m[kind+'Out']=flow('from');
  m[kind+'Book']=total(group,f=>f.balance);
  m[kind+'Start']=total([m[kind+'Book'],-flow('to'),flow('from')]);
  m[kind+'Actual']=total(counts,x=>x?.actual);
  const gap=total(counts,x=>x?.difference);
  if(gap!=null){m[kind+'Gap']=Math.abs(gap);m[kind+'Direction']=gap<0?'Thiếu':gap>0?'Thừa':'✓'}
 }
 if(funds.length){
  const external=entries.filter(e=>!['remit','accept','transfer','internal'].includes(e.type)&&e.reverses!=='transfer');
  for(const kind of ['cash','bank'])if(funds.some(f=>f.kind===kind))m[kind+'ExternalIn']=total(external.filter(x=>funds.some(f=>f.kind===kind&&f.id===x.to)),x=>x.amount);
  m.in=total(external.filter(x=>x.to),x=>x.amount);
  m.out=total(external.filter(x=>x.from),x=>x.amount);
  m.net=total([m.in,-m.out]);
  const outgoing=external.filter(x=>x.from);
  const category=e=>e.category?.name||rows.find(b=>b.id===e.ref)?.category?.name;
  if(outgoing.every(category))m.categories=[...new Set(outgoing.map(category))].map(k=>'▪ '+k+': '+money(total(outgoing.filter(e=>category(e)===k),e=>e.amount)));
 }
 const due=debts.filter(o=>o.due>0&&o.type!=='close');
 for(const bill of db.ledger.bills||[]){
  if(debts.some(x=>x.id===bill.id))throw Error('LEDGER_CONFLICT');
  if(bill.amount>bill.paid)due.push({...bill,type:'bill',due:bill.amount-bill.paid});
 }
 for(const out of [true,false]){
  if(!out&&db.ledger.sales.some(o=>!db.branches.some(b=>b.id===o.branch)))continue;
  const list=due.filter(o=>(o.type==='bill')===out);
  m[out?'payable':'receivable']=total(list,o=>o.due);
  if(list.every(o=>Number.isSafeInteger(o.dueAt))){
   for(const [key,test] of [['early',d=>d>day],['today',d=>d===day],['late',d=>d<day]])
    m[key+(out?'Out':'')]=total(list.filter(o=>test(date(o.dueAt))),o=>o.due);
  }
 }
 m.debts=due.filter(o=>o.dueAt!=null&&date(o.dueAt)<day).map(o=>'🔴 '+o.id+': '+(o.type==='bill'?'Phải trả ':'Phải thu ')+money(o.due));
 if(!scoped){
  // Branch assignments can be known before debt terms are approved.
  const active=db.branches.filter(b=>b.active);
  const drafts=active.map(b=>rows.findLast(r=>r.branch===b.id&&r.type==='policyDraft')).filter(Boolean);
  const kitchens=new Set(drafts.map(d=>d.kitchen));
  if(!shops.length&&drafts.length&&active.length===drafts.length+kitchens.size&&
    [...kitchens].every(k=>active.some(b=>b.id===k))&&drafts.every(d=>!kitchens.has(d.branch))&&
    sales.every(o=>drafts.some(d=>d.branch===o.branch))&&new Set(sales.map(o=>o.id)).size===sales.length){
   m.points=num(drafts.length);m.kitchens=num(kitchens.size);
   m.sales=total(sales,o=>o.amount);
   const orders=debts.filter(o=>o.type==='sale'&&o.day===day);
   m.paid=total(orders,o=>Math.min(o.amount,o.paid));m.due=total(orders,o=>o.due);
   check(m.paid+m.due===m.sales,'RECONCILIATION');
  }
  return m;
 }
 const configured=shops.filter(s=>funds.some(f=>f.branch===s.branch));
 if(configured.length===shops.length){
  const checked=configured.filter(s=>funds.filter(f=>f.branch===s.branch).every(f=>
   entries.filter(x=>x.fund===f.id||x.from===f.id||x.to===f.id).at(-1)?.type==='count'));
  m.checked=num(checked.length);m.unchecked=num(shops.length-checked.length);
 }
 m.points=num(shops.length);m.kitchens=num(kitchens.length);
 m.closed=num(shops.filter(s=>s.close).length);m.notClosed=shops.filter(s=>!s.close).length;
 m.sales=total(sales,o=>o.amount);
 const orders=debts.filter(o=>o.type==='sale'&&o.day===day);
 const receipts=orders.map(o=>Math.min(o.amount,o.paid));
 m.paid=total(receipts);m.due=total(orders,o=>o.due);
 check(m.paid+m.due===m.sales,'RECONCILIATION');
 m.confirmed=num(sales.length);
 m.averagePoint=avg(m.sales,shops.length);
 const ranked=[...shops].sort((a,b)=>a.revenue-b.revenue);
 for(const [k,s] of [['best',ranked.at(-1)],['worst',ranked[0]]])m[k]=s.branch+' – '+money(s.revenue);
 if(!shops.every(s=>['own','partner'].includes(s.policy.ownership)))return m;
 const complete=shops.every(s=>s.close?s.close.revenue===s.revenue:!s.revenue);
 const previous=date(at-86400000),prior=db.ledger.sales.filter(o=>o.day===previous);
 if(prior.length&&prior.every(o=>shops.some(s=>s.branch===o.branch))){
  const before=total(prior,o=>o.amount);
  if(before>0){
   const delta=BigInt(m.sales-before)*100n;
   if(delta%BigInt(before)===0n){
    m.trend=delta>0n?'↑':delta<0n?'↓':'▪';
    m.change=String((delta<0n?-delta:delta)/BigInt(before));
   }
  }
 }
 for(const k of ['own','partner']){
  const group=shops.filter(s=>s.policy.ownership===k);
  m[k+'Count']=num(group.length);
  m[k+'Sales']=total(group,s=>s.revenue);
  if(!complete)continue;
  const closed=group.filter(s=>s.close);
  for(const [key,field] of Object.entries({Kitchen:'kitchenShare',Outlet:'outlet',Expected:'amount',Sent:'paid',Short:'due'}))
   m[k+key]=total(closed,s=>s.close[field]);
  m[k+'Profit']=total(group,s=>s.profit);
 }
 if(!complete)return m;
 for(const key of ['Kitchen','Outlet','Expected','Sent','Short']){
  const dest=({Kitchen:'kShare',Outlet:'pShare'})[key]||key.toLowerCase();
  m[dest]=total([m['own'+key],m['partner'+key]]);
 }
 check(m.kShare+m.pShare===m.sales&&m.expected===m.ownSales+m.partnerKitchen,'RECONCILIATION');
 const rates=new Set(shops.map(s=>s.policy.bps));
 if(rates.size===1){
  const rate=shops[0].policy.bps;
  m.kRate=String(rate/100).replace('.',',');m.pRate=String((10000-rate)/100).replace('.',',');
 }
 m.shortCount=num(shops.filter(s=>s.close?.due>0).length);
 m.kProfit=total(kitchens,k=>report(db,k,day,day).profit);
 m.qvProfit=total([m.kProfit,m.ownProfit]);m.profit=total([m.qvProfit,m.partnerProfit]);
 if(shops.every(s=>s.profit!=null)){
  const losses=shops.filter(s=>s.profit<0);
  m.loss=total(losses,s=>-s.profit);m.lossCount=num(losses.length);
 }
 return m;
}
