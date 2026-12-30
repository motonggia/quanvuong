import {current as currentTransfers} from './internal.js';
import {catalog} from './catalog.js';
import {check,project,report,consolidated} from './ledger.js';
const valid=n=>Number.isSafeInteger(n)&&n>=0;
const due=(v,c,t)=>v.due>0&&valid(v.dueAt)&&v.dueAt>t&&v.dueAt-t<=c.lead;
const today=(v,c,t)=>v.due>0&&valid(v.dueAt)&&t>=v.dueAt&&t-v.dueAt<c.window;
const late=(v,c,t)=>v.due>0&&valid(v.dueAt)&&v.dueAt<t;
const mismatch=v=>v.excess>0||v.paid>0&&v.due>0;
const unpaid=v=>v.due>0;
const conditions={
 sale:[v=>v.due>0&&!v.paid,v=>v.due>0&&v.paid>0,v=>v.excess>0,v=>v.duplicate,v=>v.refundPending],
 day:[v=>v.unclosed],
 count:[v=>v.difference>0,v=>v.difference<0],
 fund:[v=>v.balance<0,(v,c)=>v.balance<c.minimum],
 reconciliation:[(v,c)=>Math.abs(v.difference)>c.tolerance,v=>v.uncounted],
 bank:[v=>v.unmatched],
 transfer:[v=>v.pending],
 settlement:[v=>v.unsettled,v=>v.due>0&&!v.paid&&!v.pending,v=>v.paid>0&&v.due>0,v=>v.excess>0,v=>v.pending,late,(v,c)=>v.due>c.limit,v=>v.wrongRatio],
 receivable:[unpaid,due,today,late,mismatch,v=>v.unconfirmed],
 payable:[unpaid,due,today,late,mismatch,v=>v.duplicate,v=>v.available<v.due],
 expense:[v=>v.unconfirmed,unpaid,v=>v.requiresEvidence&&!v.evidence,v=>v.duplicate,v=>v.exceedsAuthority,v=>v.wrongBranch],
 recurring:['rent','utilities','salary','software','tax','other'].map(k=>v=>v.category===k&&unpaid(v)),
 stock:[(v,c)=>Math.abs(v.difference)>c.tolerance,v=>v.loss>0,v=>v.discarded&&!v.expensed,(v,c)=>v.cost>c.maximum,v=>v.unmatched],
 profit:['product','outlet','kitchen','system'].map(k=>v=>v.level===k&&Number.isFinite(v.profit)&&v.profit<0),
 workflow:[v=>v.pending,v=>v.open&&!v.assignee,v=>v.unsynced,v=>v.deliveryFailed]
};
const ids=Object.keys(catalog).filter(k=>!k.startsWith('TB.'));
export const detectors=Object.fromEntries(Object.entries(conditions).flatMap(([kind,group])=>group.map(test=>[kind,test])).map(([kind,test],i)=>[ids[i],{kind,test}]));
check(Object.keys(detectors).length===60);
export const reminders={
 'TB.01':(v,c,t)=>v.deadline>t&&v.deadline-t<=c.lead,
 'TB.02':(v,c,t)=>valid(v.deadline)&&t>=v.deadline&&t-v.deadline<c.window,
 'TB.03':(v,c,t)=>valid(v.deadline)&&t>=v.deadline+c.window,
 'TB.04':v=>v.due>0&&!v.paid,
 'TB.05':v=>v.due>0&&v.paid>0,
 'TB.06':v=>v.excess>0,
 'TB.07':v=>v.pendingReceipt,
 'TB.08':v=>v.pendingApproval,
 'TB.09':v=>v.unsettled,
 'TB.10':v=>v.unmatched,
 'TB.11':v=>Math.abs(v.difference)>0,
 'TB.12':v=>v.needsExplanation&&!v.explained,
 'TB.13':v=>v.status==='open',
 'TB.14':(v,c,t)=>v.extended&&v.deadline<=t,
 'TB.15':(v,c,t)=>valid(v.deadline)&&t>=v.deadline+c.escalate,
 'TB.16':v=>v.status==='closed',
 'TB.17':v=>v.status==='open',
 'TB.18':(v,c,t)=>v.retryable&&v.attempts<c.maxAttempts&&t>=v.retryAt
};
export function configured(code,c){
 if(!Object.hasOwn(catalog,code)||c?.active!==true||!c.assignee||!c.approver||!c.recipient||!['telegram','zalo'].includes(c.channel)||!['once','repeat'].includes(c.mode))return false;
 const destination=c.channel==='telegram'?'owner':'stock-group';
 if(c.recipient!==destination||code==='TB.15'&&c.supervisor!==destination)return false;
 if(code==='06.03'&&c.requiresEvidence!==true)return false;
 if(code==='10.04'&&c.channel!=='telegram')return false;
 if(['TB.02','TB.03','04.03','05.03'].includes(code)&&!c.window)return false;
 if(c.mode==='repeat'&&(!valid(c.interval)||!c.interval))return false;
 const fields={'02.04':'minimum','02.05':'tolerance','03.07':'limit','04.02':'lead','05.02':'lead','08.01':'tolerance','08.04':'maximum','04.03':'window','05.03':'window','TB.01':'lead','TB.02':'window','TB.03':'window','TB.15':'escalate','TB.18':'maxAttempts'};
 return (!fields[code]||valid(c[fields[code]]))&&(code!=='TB.15'||!!c.supervisor)&&(code!=='TB.18'||c.maxAttempts>1&&valid(c.interval)&&c.interval>0);
}
export function detect(facts,settings,now){
 const found=new Map();
 for(const v of facts)for(const [code,d] of Object.entries(detectors)){
  const c=settings[code];
  if(d.kind!==v.kind||!configured(code,c)||!d.test(v,c,now))continue;
  const key=JSON.stringify([v.branch,code,v.id]);
  found.set(key,{...v,key,code,status:'open',deadline:v.dueAt,assignee:c.assignee,approver:c.approver});
 }
 return found;
}
export function factsFor(db,branch,day){
 const {rows,obligations,funds}=project(db,branch);
 const facts=funds.map(f=>({...f,kind:'fund'}));
 for(const t of currentTransfers(rows)){
  if(t.status==='pending'||t.status==='missing')facts.push({kind:'transfer',branch,pending:true,id:t.tx,pendingReceipt:true,amount:t.value,due:t.value,paid:0});
 }
 const settingsEvidence=rows.findLast(x=>x.type==='rule'&&x.code==='06.03')?.config?.requiresEvidence===true;
 for(const item of db.observations||[]){
  if(item.branch===branch&&Object.values(detectors).some(d=>d.kind===item.kind))facts.push(item);
 }
 for(const o of obligations){
  const v={...o,kind:o.type==='close'?'settlement':o.type==='bill'?'payable':'receivable'};
  if(o.recurring)facts.push({...v,kind:'recurring',category:o.recurring});
  if(o.type==='sale'){
   facts.push({...v,kind:'sale',duplicate:obligations.filter(r=>r.type==='sale'&&r.id===o.id).length>1});
   if(o.cost!=null){
    facts.push({kind:'stock',id:o.id,cost:o.cost});
    if(o.singleSku)facts.push({kind:'profit',level:'product',id:o.id,profit:o.amount-o.cost});
   }
  }
  if(o.type==='bill'){
   if(funds.length)v.available=funds.reduce((s,f)=>s+f.balance,0);
   if(!o.inbound)facts.push({...v,kind:'expense'});
  }
  if(o.type==='close'){
   v.pending=v.pendingReceipt=rows.some(r=>r.type==='remit'&&r.ref===o.id&&!db.journal.some(a=>a.transfer===r.id));
   v.unsettled=v.due>0;
   v.wrongRatio=BigInt(o.kitchenShare??o.amount)*10000n!==BigInt(o.revenue)*BigInt(o.bps);
  }
  facts.push(v);
 }
 for(const row of rows){
  if(row.type==='count'&&rows.findLast(x=>x.type==='count'&&x.fund===row.fund)===row)facts.push({...row,kind:'count',needsExplanation:row.difference!==0},{...row,kind:'reconciliation',needsExplanation:row.difference!==0});
  if(row.type==='remit'&&!db.journal.some(e=>e.transfer===row.id))facts.push({kind:'transfer',pending:true,id:row.id,pendingReceipt:true});
  if(row.type==='open'&&!row.assignee&&!rows.some(e=>e.ref===row.id&&e.type==='resolve'))facts.push({kind:'workflow',id:row.id,open:true});
  if(row.type==='proposal'&&!rows.some(e=>e.proposal===row.id)){
   facts.push({id:row.id,kind:'workflow',pending:true,pendingApproval:true,amount:row.draft.amount});
   if(row.draft.type==='expense')facts.push({id:row.id,kind:'expense',unconfirmed:true,amount:row.draft.amount});
  }
  if(row.type==='expense'&&!rows.some(x=>x.type==='adjust'&&x.ref===row.id)){
   facts.push({...row,kind:'expense',requiresEvidence:settingsEvidence,evidence:rows.some(x=>x.type==='evidence'&&(x.ref===row.id||rows.some(a=>a.type==='open'&&a.code==='06.03'&&a.sourceId===row.id&&a.id===x.ref)))});
  }
  if(row.type==='delivery'&&!['sent','cancelled'].includes(row.result)&&row.code!=='10.04'&&!rows.some(x=>x.type==='delivery'&&x.job===row.job&&x.result==='sent'))facts.push({id:row.job,kind:'workflow',deliveryFailed:true});
 }
 if(day){
  const r=report(db,branch,day,day);
  const unclosed=r.revenue>0&&!rows.some(e=>e.type==='close'&&e.day===day);
  facts.push({id:day,kind:'day',unclosed});
  if(unclosed)facts.push({id:day,kind:'settlement',unsettled:true});
  if(r.revenue>0)for(const f of funds)facts.push({id:f.id+'-'+day,kind:'reconciliation',uncounted:!rows.some(e=>e.type==='count'&&e.fund===f.id&&e.day===day)});

  const kitchen=db.journal.some(e=>e.type==='policy'&&e.kitchen===branch&&e.effective<=day);
  facts.push({id:day,kind:'profit',level:kitchen?'kitchen':'outlet',profit:r.profit});
  if(kitchen)facts.push({id:'system-'+day,kind:'profit',level:'system',profit:consolidated(db,{owner:true},day,day).profit});
 }
 return facts.map(v=>({...v,branch,day:v.day||day}));
}
