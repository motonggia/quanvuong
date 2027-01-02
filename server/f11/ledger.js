import {route} from '../income-switch.js';
import {similar} from './bank-review.js';
import {topupCommand} from './topup-core.js';
import {validate as validateReport} from '../reports/config.js';
import {createHash} from 'node:crypto';
export function check(ok,error='INVALID_ENTRY'){if(!ok)throw Error(error)}
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const text=s=>typeof s==='string'&&s.trim()&&s.length<=256&&!/[\r\n<>]/.test(s);
const sum=(list,key)=>list.reduce((n,x)=>{const v=n+key(x);check(Number.isSafeInteger(v),'OVERFLOW');return v},0);
export const last=(rows,type)=>rows.findLast(r=>r.type===type);
export function businessDay(now,policy){
 check(policy&&/^([01]\d|2[0-3]):[0-5]\d$/.test(policy.cutoff)&&text(policy.zone),'NEEDS_CONFIG');
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:policy.zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));
 const day=parts.year+'-'+parts.month+'-'+parts.day;
 return parts.hour+':'+parts.minute<policy.cutoff?new Date(Date.parse(day)-86400000).toISOString().slice(0,10):day;
}
export function split(amount,bps){
 check(integer(amount)&&integer(bps)&&bps<=10000);
 const n=BigInt(amount)*BigInt(bps);
 check(n%10000n===0n,'ROUNDING_POLICY_REQUIRED');
 const kitchen=Number(n/10000n);
 return {kitchen,outlet:amount-kitchen};
}
export function scope(db,user,id,permission='read'){
 check(db.branches.some(b=>b.active&&b.id===id),'UNKNOWN_BRANCH');
 const rows=db.journal.filter(v=>v.branch===id);
 const grant=last(rows.filter(v=>v.member===user.id),'grant');
 check(user.owner||(grant?.rights.includes('read')&&grant.rights.includes(permission)),'FORBIDDEN');
 return rows;
}
// Apply a correction against its original cash-flow column, including partial edits.
export function flowRow(e){
 return e.type==='adjust'&&e.operation?{...e,from:e.to,to:e.from,amount:-e.amount}:e;
}
export function project(db,branch){
 const rows=db.journal.filter(r=>r.branch===branch);
 const sales=db.ledger.sales.filter(o=>o.branch===branch).map(o=>({...o,type:'sale'}));
 const obligations=[...sales,...rows.filter(e=>['bill','close','receivable'].includes(e.type))].map(o=>{
  const paid=(o.paid||0)+sum(db.journal.filter(e=>e.ref===o.id&&(e.type==='payment'&&(e.saleBranch||e.branch)===branch||e.type==='accept'&&e.origin===branch)),e=>e.amount);
  return {...o,paid,due:Math.max(0,o.amount-paid),excess:Math.max(0,paid-o.amount)};
 });
 const funds=rows.filter(e=>e.type==='fund').map(f=>{
  const balance=f.opening+sum(rows,e=>(e.to===f.id?e.amount:0)-(e.from===f.id?e.amount:0));
  check(Number.isSafeInteger(balance),'OVERFLOW');
  return {...f,balance,...(route()?.oldId===f.id?{archived:true}:{})};
 });
 return {sales,rows,obligations,funds};
}
// Revision is a precondition, not part of the business payload.
export function requestFingerprint(user,{revision,...payload}){
 const canonical=JSON.stringify([user.id,payload],(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
  ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
 return createHash('sha256').update(canonical).digest('hex');
}
export function command(db,user,input,source,now=Date.now(),expenseCalendar=null){
 const {id,type,branch}=input;
 check(/^[a-f0-9-]{32,36}$/.test(id)&&input.confirmed===true&&text(user.id));
 const permission=['policyDraft','reportConfig','policy','fund','grant','rule','categories'].includes(type)?'configure':['accept','approve','extend','close','resolve'].includes(type)?'approve':'write';
 const rows=scope(db,user,branch,permission);
 const fingerprint=requestFingerprint(user,input);
 const old=db.journal.find(e=>e.id===id);
 if(old){check(old.source===source&&(old.fingerprint===fingerprint||old.fingerprint===createHash('sha256').update(JSON.stringify([user.id,input])).digest('hex')),'CONFLICT');return {duplicate:true,id}}
 const e={id,type,branch,actor:user.id,source,at:now,fingerprint};
 if(type==='reportConfig'){
  check(user.owner&&source==='portal','FORBIDDEN');
  check(Number.isSafeInteger(input.revision)&&input.revision===db.revision,'VERSION_CONFLICT');
  return {...e,config:validateReport(input.config)};
 }
 if(type==='proposal'){
  const {draft}=input;
  check(draft&&text(draft.note)&&integer(draft.amount)&&draft.amount>0&&['expense','payment','income','purchase'].includes(draft.type)&&/^[a-f0-9]{64}$/.test(draft.digest));
  check(!rows.some(r=>r.draft?.digest===draft.digest),'DUPLICATE_DOCUMENT');
  return {...e,draft:{type:draft.type,note:draft.note,amount:draft.amount,digest:draft.digest}};
 }
 if(input.proposal){
  const draft=rows.find(r=>r.type==='proposal'&&r.id===input.proposal)?.draft;
  check(draft&&draft.amount===input.amount&&draft.type===type&&!rows.some(r=>r.proposal===input.proposal),'INVALID_PROPOSAL');
  scope(db,user,branch,'approve');
  e.proposal=input.proposal;
 }
 if(type==='grant'){
  check(user.owner&&text(input.member)&&Array.isArray(input.rights)&&input.rights.every(x=>['read','approve','write','configure'].includes(x))&&Array.isArray(input.funds)&&input.funds.every(text),'FORBIDDEN');
  check(!input.member.endsWith(':')&&(!input.rights.length||input.rights.includes('read'))&&
   input.funds.every(id=>rows.some(f=>f.type==='fund'&&f.id===id)),'INVALID_GRANT');
  return {...e,member:input.member,rights:input.rights,funds:input.funds};
 }
 if(type==='categories'){
  const list=input.categories;
  check(Array.isArray(list)&&list.length&&list.every(c=>text(c.id)&&text(c.name))&&new Set(list.map(c=>c.id)).size===list.length);
  return {...e,categories:list.map(({id,name})=>({id,name}))};
 }
 if(type==='policyDraft'){
  const {zone,cutoff,bps,kitchen,ownership,costSource}=input;
  check(user.owner&&source==='portal'&&!last(rows,'policy'),'FORBIDDEN');
  businessDay(now,input);
  check(integer(bps)&&bps<=10000&&branch!==kitchen&&db.branches.some(b=>b.active&&b.id===kitchen));
  check(['own','partner'].includes(ownership)&&['kitchen','outlet'].includes(costSource));
  return {...e,zone,cutoff,bps,kitchen,ownership,costSource};
 }
 if(type==='policy'){
  const {zone,cutoff,bps,kitchen,effective,limit,allowDebt}=input;
  const day=businessDay(now,input);
  check(!db.ledger.sales.some(o=>!o.branch),'UNASSIGNED_ORDERS');
  check(!db.ledger.events.some(v=>!v.branch),'UNASSIGNED_TRANSACTIONS');
  check(!rows.some(r=>r.type==='policy'&&r.effective===effective),'VERSION_CONFLICT');
  check(/^\d{4}-\d\d-\d\d$/.test(effective)&&new Date(effective).toISOString().startsWith(effective)&&effective>=day);
  check(integer(bps)&&bps<=10000&&integer(limit)&&typeof allowDebt==='boolean');
  check(db.branches.some(b=>b.active&&b.id===kitchen)&&branch!==kitchen);
  check(!rows.some(v=>v.type==='close'&&v.day>=effective),'DAY_CLOSED');
  const {ownership,costSource}=input;
  if(ownership!=null||costSource!=null)check(['own','partner'].includes(ownership)&&['kitchen','outlet'].includes(costSource),'NEEDS_CONFIG');
  return {...e,zone,cutoff,bps,kitchen,effective,limit,allowDebt,...(ownership?{ownership,costSource}:{})};
 }
 const policy=rows.filter(r=>r.type==='policy'&&r.effective<=businessDay(now,r)).sort((a,b)=>a.effective.localeCompare(b.effective)).at(-1);
 const {funds,obligations,sales}=project(db,branch);
 if(['topupDraft','topupCancel','topupWarning','capital'].includes(type)||type==='transfer'&&input.topupId){
  return topupCommand({db,user,input,e,rows,funds,day:businessDay(now,policy||expenseCalendar),check});
 }
 if(type==='fund'){
  if(input.last4!==undefined){
   check(user.owner&&source==='portal'&&input.kind==='bank'&&typeof input.last4==='string'&&/^[0-9]{4}$/.test(input.last4));
   e.last4=input.last4;
  }
  check(text(input.name)&&integer(input.opening)&&['bank','cash'].includes(input.kind));
  if(input.observedAt!==undefined){
   check(user.owner&&source==='telegram'&&input.kind==='bank'&&Number.isSafeInteger(input.observedAt)&&input.observedAt>0&&input.observedAt<=now);
   e.observedAt=input.observedAt;
  }
  return {...e,name:input.name,kind:input.kind,opening:input.opening};
 }
 const fund=key=>{
  check(!funds.some(x=>x.id===key&&x.archived)||['count','adjust'].includes(type)||rows.some(x=>x.type==='wireRequest'&&x.plan?.id===id&&[x.plan.to,x.plan.from].includes(key)),'ARCHIVED_FUND');
  const f=funds.find(x=>x.id===key);
  check(f&&(user.owner||last(rows.filter(r=>r.member===user.id),'grant')?.funds.includes(key)),'FORBIDDEN');
  return f;
 };
 if(type==='close'){
  check(policy,'NEEDS_CONFIG');
  const day=input.day;
  check(/^\d{4}-\d\d-\d\d$/.test(day)&&day<=businessDay(now,policy)&&!rows.some(x=>x.type==='close'&&x.day===day),'DAY_CLOSED');
  const p=rows.filter(v=>v.type==='policy'&&v.effective<=day).sort((a,b)=>a.effective.localeCompare(b.effective)).at(-1);
  check(p,'NEEDS_CONFIG');
  const selected=sales.filter(x=>x.day===day),revenue=sum(selected,o=>o.amount);
  const share=split(revenue,p.bps);
  check(selected.length>0,'NO_SALES');
  const pending=sum(obligations.filter(o=>o.type==='close'),o=>o.due);
  const transferDue=p.ownership==='own'?revenue:share.kitchen;
  check(pending+transferDue<=p.limit&&(p.allowDebt||!pending),'DEBT_LIMIT');
  return {...e,day,revenue,amount:transferDue,kitchenShare:share.kitchen,ownership:p.ownership,costSource:p.costSource,outlet:share.outlet,kitchen:p.kitchen,bps:p.bps,policy:p.id,orders:selected.map(o=>o.id)};
 }
 if(type==='accept'){
  const sent=db.journal.find(x=>x.type==='remit'&&x.id===input.ref&&x.kitchen===branch);
  check(sent&&!rows.some(x=>x.type==='accept'&&x.transfer===sent.id),'CONFLICT');
  return {...e,day:businessDay(now,last(rows,'policy')||db.journal.find(r=>r.id===sent.policy)),transfer:sent.id,origin:sent.branch,ref:sent.ref,amount:sent.amount,to:fund(input.to).id};
 }
 if(type==='evidence'||type==='explain'){
  check((obligations.some(x=>x.id===input.ref)||rows.some(x=>x.id===input.ref))&&text(input.note));
  return {...e,ref:input.ref,note:input.note};
 }
 const calendar=policy||db.journal.findLast(r=>r.type==='policy'&&r.kitchen===branch);
 // Receipts and expenses need a business date even before settlement is configured.
 e.day=businessDay(now,calendar||(['income','expense','payment','adjust'].includes(type)?expenseCalendar:null));
 if(input.photo20||input.partner20||input.intake20){
  check(user.owner&&source==='telegram'&&['income','expense','payment'].includes(type),'FORBIDDEN');
  check(!rows.some(r=>r.type==='close'&&r.day===e.day),'DAY_CLOSED');
  if(input.intake20){check(input.intake20===e.day,'DAY_CLOSED');e.intake20=true}
  if(input.invoice24){
   const {fileId,hash,document}=input.invoice24;
   check(/^[a-f0-9]{64}$/.test(hash)&&/^[\w-]{1,512}$/.test(fileId));
   check(!db.journal.some(x=>x.invoice24?.hash===hash||x.photo20?.hash===hash&&x.amount),'DUPLICATE_DOCUMENT');
   e.invoice24={fileId,hash,document:!!document};
  }
  if(input.photo20){
   const {hash,fileId,stamp}=input.photo20;
   check(/^[a-f0-9]{64}$/.test(hash)&&/^[\w-]{1,512}$/.test(fileId)&&typeof stamp==='string'&&stamp.length<32);
   check(!db.journal.some(r=>r.amount&&r.photo20?.hash===hash),'BANK_CONFLICT');
   e.photo20={hash,fileId,stamp,document:input.photo20.document===true};
  }
  if(input.partner20){
   const {name,bank,tail,dir,kind}=input.partner20;
   check(text(name)&&text(bank)&&!/[0-9]{5}/.test(name+bank)&&/^\d{4}$/.test(tail)&&['in','out'].includes(dir)&&text(kind));
   e.partner20={name,bank,tail,dir,kind};
   if(input.partner20.contact){
    const {contact,version}=input.partner20;
    const latest=db.journal.findLast(x=>x.type==='payee24'&&x.actor===user.id&&x.contact===contact);
    check(latest&&latest.id===version,'CONTACT_CHANGED');
    Object.assign(e.partner20,{contact,version});
   }
  }
 }
 const {amount,ref,note,bankRef}=input;
 check(integer(amount)&&text(note));
 if(type==='payment'&&input.operation){
  check(user.owner&&source==='telegram','FORBIDDEN');
  const original=rows.find(x=>x.id===input.adjustRef&&x.type==='payment'&&x.intake20&&!x.operation);
  check(original,'INVALID_ADJUSTMENT');
  const prior=rows.findLast(x=>x.type==='payment'&&x.adjustRef===original.id);
  const {version,newAmount,operation}=input;
  check(version===(prior?.id||original.id)&&amount===(prior?prior.newAmount:original.amount)&&amount>0,'INVALID_ADJUSTMENT');
  check(operation==='edit'?integer(newAmount)&&newAmount>0&&newAmount!==amount:['reverse','cancel'].includes(operation)&&newAmount===0);
  check(!rows.some(x=>x.type==='close'&&[original.day,e.day].includes(x.day)),'DAY_CLOSED');
  const debt=obligations.find(o=>o.id===original.ref),delta=newAmount-amount;
  check(debt&&debt.due>=delta&&debt.paid+delta>=0,'BALANCE_CHANGED');
  const side=original.to?'to':'from',account=fund(original[side]);
  check(Number.isSafeInteger(account.balance+(original.to?delta:-delta)),'OVERFLOW');
  return {...e,adjustRef:original.id,ref:original.ref,oldAmount:amount,newAmount,amount:delta,version,note,operation,[side]:account.id};
 }
 if(type==='adjust'){
  scope(db,user,branch,'approve');
  const original=rows.find(r=>r.id===ref&&['income','expense','purchase','transfer','capital'].includes(r.type));
  if(input.operation){
   check(user.owner&&source==='telegram'&&original,'FORBIDDEN');
   const prior=rows.findLast(x=>x.type==='adjust'&&x.ref===ref);
   const oldAmount=prior?prior.newAmount:original.amount;
   const {operation,newAmount,version}=input;
   check(version===(prior?.id||ref)&&amount===oldAmount&&amount>0,'INVALID_ADJUSTMENT');
   check(operation==='edit'?integer(newAmount)&&newAmount>0&&newAmount!==amount:['reverse','cancel'].includes(operation)&&newAmount===0);
   check(!rows.some(x=>x.type==='close'&&[original.day,e.day].includes(x.day)),'DAY_CLOSED');
   const delta=oldAmount-newAmount;
   if(original.from){
    const f=fund(original.from);
    check(Number.isSafeInteger(f.balance+delta)&&!(original.type==='transfer'&&delta<0&&f.balance+delta<0),'SECOND_REQUIRED');
    e.to=f.id;
   }
   if(original.to){
    const f=fund(original.to);
    check(Number.isSafeInteger(f.balance-delta),'OVERFLOW');
    e.from=f.id;
   }
   return {...e,ref,operation,version,oldAmount,newAmount,amount:delta,note,reverses:original.type};
  }
  check(original&&!rows.some(r=>r.type==='adjust'&&r.ref===ref)&&amount===original.amount,'INVALID_ADJUSTMENT');
  check(!rows.some(x=>x.type==='close'&&x.day===e.day),'DAY_CLOSED');
  if(original.from)e.to=fund(original.from).id;
  if(original.to)e.from=fund(original.to).id;
  return {...e,ref,amount,note,reverses:original.type};
 }
 if(type==='count'){
  const f=fund(input.fund);
  return {...e,fund:f.id,expected:f.balance,actual:amount,difference:amount-f.balance,note};
 }
 check(amount>0);
 Object.assign(e,{amount,note});
 if(input.recurring){
  check(type==='bill'&&['rent','utilities','salary','software','tax','other'].includes(input.recurring)&&integer(input.dueAt));
  e.recurring=input.recurring;
 }
 if(input.dueAt!=null){check(integer(input.dueAt));e.dueAt=input.dueAt}
 switch(type){
  case 'income':case 'expense':case 'purchase':case 'bill':case 'receivable':{
   const categories=last(rows,'categories')?.categories||(input.intake20?(db.categories||expenseCalendar?.categories):null);
   if(categories){
    const selected=categories.find(c=>c.id===input.category);
    check(selected,'CATEGORY_REQUIRED');e.category=selected;
   }
   if(input.partyId&&['bill','receivable'].includes(type)){
    check(typeof input.partyId==='string'&&/^[a-zA-Z0-9._-]{1,64}$/.test(input.partyId));
    e.partyId=input.partyId;
   }
   if(input.party){check(text(input.party));e.party=input.party.trim()}
   check(text(input.document),'DOCUMENT_REQUIRED');
   check(!rows.some(v=>v.document===input.document.trim().toUpperCase()),'DUPLICATE_DOCUMENT');
   e.document=input.document.trim().toUpperCase();
   check(!db.ledger.sales.some(o=>[o.id,o.code].some(k=>k&&k.toUpperCase()===e.document)),'USE_ORDER_PAYMENT');
   check(!db.inbound?.some(r=>r.id.toUpperCase()===e.document&&r.id!==input.inbound),'USE_PURCHASE');
   if(type==='income')e.to=fund(input.to).id;
   if(['expense','purchase'].includes(type))e.from=fund(input.from).id;
   if(type==='expense'||type==='income')check(!rows.some(x=>x.type==='close'&&x.day===e.day),'DAY_CLOSED');
   if(type==='purchase'||input.inbound){
    check(['bill','purchase'].includes(type),'INBOUND_CONFLICT');
    check(db.inbound?.some(r=>r.id===input.inbound&&r.purchase?.mode!=='none'&&r.branch===branch)&&!rows.some(r=>r.inbound===input.inbound),'INBOUND_CONFLICT');
    check(!input.recurring,'INBOUND_CONFLICT');
    e.inbound=input.inbound;
   }
   break;
  }
  case 'transfer':
   e.from=fund(input.from).id;e.to=fund(input.to).id;check(e.from!==e.to);break;
  case 'payment':case 'remit':{
   let targets=obligations;
   if(input.saleBranch){
    check(type==='payment'&&source==='bank'&&user.id==='bank:mona'&&user.owner&&input.saleBranch!==branch,'FORBIDDEN');
    scope(db,user,input.saleBranch,'write');
    targets=project(db,input.saleBranch).obligations.filter(v=>v.type==='sale');
    e.saleBranch=input.saleBranch;
   }
   const o=targets.find(v=>v.id===ref);
   check(o&&o.due>0&&o.due===input.expected,'BALANCE_CHANGED');
   check((type==='remit')===(o.type==='close'));
   e.ref=ref;e.expected=o.due;
   if(type==='remit'){
    check(!rows.some(r=>r.type==='remit'&&r.ref===ref&&!db.journal.some(a=>a.transfer===r.id)),'AWAITING_CONFIRMATION');
    e.kitchen=o.kitchen;e.policy=o.policy;
   }
   if(['sale','receivable'].includes(o.type))e.to=fund(input.to).id;else e.from=fund(input.from).id;
   e.excess=Math.max(0,amount-o.due);break;
  }
  default:throw Error('INVALID_ENTRY');
 }
 if([e.from,e.to].some(k=>k&&fund(k).kind==='bank')){
  if(!bankRef&&source==='telegram'&&user.owner){
   const near=similar(db,e,now);
   if(near){check(input.review===near.id,'CHECK_DUPLICATE');e.review=near.id}
   return e;
  }
  check(typeof bankRef==='string'&&/^[a-z0-9._/-]{2,80}$/i.test(bankRef),'BANK_REF');
  e.bankRef=bankRef.toUpperCase();
  check(![...db.journal,...db.ledger.events].some(r=>r.bankRef===e.bankRef),'BANK_CONFLICT');
 }
 return e;
}

export function report(db,branch,start,end){
 const period=x=>x.day>=start&&x.day<=end;
 const {sales,rows}=project(db,branch);
 const orders=sales.filter(period),entries=rows.filter(period);
 const revenue=sum(orders,x=>x.amount);
 const closes=db.journal.filter(x=>x.type==='close'&&period(x)&&x.costSource==='kitchen');
 const charged=db.ledger.sales.filter(period).filter(o=>{
  const close=closes.find(x=>x.branch===o.branch&&x.day===o.day&&x.orders.includes(o.id));
  return (close?.kitchen??o.branch)===branch;
 });
 const costs=charged.every(x=>integer(x.cost))?sum(charged,x=>x.cost):null;
 const expenses=sum(entries,x=>x.type==='expense'?x.amount:x.reverses==='expense'?-x.amount:0);
 const income=sum(entries,x=>x.type==='income'?x.amount:x.reverses==='income'?-x.amount:0);
 const received=sum(entries.filter(x=>x.type==='payment'&&x.to),x=>x.amount);
 const receipts=sum(entries.map(flowRow).filter(x=>x.to&&x.type!=='transfer'&&x.reverses!=='transfer'),x=>x.amount);
 const payouts=sum(entries.map(flowRow).filter(x=>x.from&&x.type!=='transfer'&&x.reverses!=='transfer'),x=>x.amount);
 const kitchenShare=sum(entries.filter(x=>x.type==='close'),x=>x.kitchenShare??x.amount);
 const contributions=sum(db.journal.filter(x=>x.type==='close'&&x.kitchen===branch&&period(x)),x=>x.kitchenShare??x.amount);
 const complete=orders.every(o=>entries.some(x=>x.type==='close'&&x.orders.includes(o.id)));
 return {branch,revenue,received,receipts,payouts,costs,expenses,income,kitchenShare,contributions,
  allocated:revenue-kitchenShare+contributions,profit:costs===null||!complete?null:revenue-kitchenShare+contributions+income-expenses-costs};
}
export function consolidated(db,user,start,end){
 check(user.owner,'FORBIDDEN');
 const list=db.branches.map(b=>report(db,b.id,start,end));
 const assigned=db.ledger.sales.every(o=>db.branches.some(b=>b.id===o.branch));
 return {list,revenue:assigned?sum(list,r=>r.revenue):null,
  profit:assigned&&list.every(r=>r.profit!==null)?sum(list,r=>r.profit):null};
}
