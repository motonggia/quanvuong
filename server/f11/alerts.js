import {configOf,posted} from './internal.js';
import {createHash,randomUUID} from 'node:crypto';
import {check,last,scope} from './ledger.js';
import {catalog} from './catalog.js';
import {detect,factsFor,configured,reminders} from './rules.js';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export const settings=rows=>Object.fromEntries(rows.filter(v=>v.type==='rule').map(v=>[v.code,v.config]));
const hasText=v=>typeof v==='string'&&v.trim().length>0&&v.length<=500;
export function alertAction(db,user,x,source,now){
 const {branch,id,type,ref,code}=x;
 const rows=scope(db,user,branch,type==='rule'?'configure':['resolve','extend'].includes(type)?'approve':'write');
 check(x.confirmed===true&&/^[a-f0-9-]{32,36}$/.test(id));
 const event={branch,id,type,actor:user.id,at:now,source};
 if(type==='rule'){
  check(user.owner&&Object.hasOwn(catalog,code)&&x.config&&typeof x.config==='object'&&!Array.isArray(x.config));
  const config=x.config;
  if(config.active)check(configured(code,config),'NEEDS_CONFIG');
  return {...event,code,config};
 }
 const issue=rows.find(v=>v.type==='open'&&v.id===ref);
 check(issue&&!rows.some(v=>v.ref===ref&&v.type==='resolve'),'CLOSED');
 check(user.owner||[issue.assignee,issue.approver].includes(user.id),'FORBIDDEN');
 check(hasText(x.note));
 if(['resolve','extend'].includes(type))check(user.id===issue.approver||(user.owner&&issue.approver==='owner'),'FORBIDDEN');
 if(type==='extend'){
  check(settings(rows)[issue.code]?.allowExtension===true&&Number.isSafeInteger(x.deadline)&&x.deadline>now,'INVALID_EXTENSION');
  event.deadline=x.deadline;
 }
 if(type==='resolve'){
  const active=detect(factsFor(db,branch,issue.day),settings(rows),now);
  check(configured(issue.code,settings(rows)[issue.code])&&!active.has(issue.key),'STILL_OPEN');
  if(issue.code==='06.03'&&rows.some(e=>e.id===issue.sourceId&&e.type==='expense')){
   check(rows.some(e=>e.ref===issue.id&&e.type==='evidence'||e.ref===issue.sourceId&&['adjust','evidence'].includes(e.type)),'STILL_OPEN');
  }
  if(issue.sourceId&&issue.sourceId!==issue.day&&['sale','receivable','payable','settlement'].includes(issue.kind)){
   const fact=factsFor(db,branch).find(f=>f.id===issue.sourceId&&f.kind===issue.kind);
   check(fact&&fact.due===0&&!fact.excess&&!fact.pending,'STILL_OPEN');
  }
 }
 check(['extend','resolve','explain','evidence','requestExtension'].includes(type));
 return {...event,ref,note:x.note};
}
export function monitor(db,branch,now,day){
 const rows=db.journal.filter(v=>v.branch===branch),cfg=settings(rows);
 const inputs=factsFor(db,branch,day);
 const days=new Set(rows.filter(v=>v.type==='open'&&v.day&&v.day!==day&&!rows.some(r=>r.ref===v.id&&r.type==='resolve')).map(v=>v.day));
 for(const old of days)inputs.push(...factsFor(db,branch,old).filter(v=>v.day===old));
 const active=detect(inputs,cfg,now);
 const open=[],jobs=[],cases=[];
 for(const [key,v] of active){
  const prior=rows.findLast(e=>e.type==='open'&&e.key===key);
  if(prior&&!rows.some(e=>e.ref===prior.id&&e.type==='resolve'))continue;
  if(prior&&cfg[v.code].mode==='once')continue;
  open.push({type:'open',id:randomUUID(),branch,actor:'system',source:'cron',at:now,key,code:v.code,kind:v.kind,sourceId:v.id,day:v.day,deadline:v.deadline,assignee:v.assignee,approver:v.approver});
 }
 for(const issue of rows.filter(e=>e.type==='open')){
  const history=rows.filter(r=>r.ref===issue.id);
  const closed=last(history,'resolve'),extension=last(history,'extend');
  const fact=active.get(issue.key)||inputs.find(v=>v.id===issue.sourceId&&v.kind===issue.kind);
  const v={...fact,...issue,status:closed?'closed':'open',extended:!!extension,explained:!!last(history,'explain'),deadline:extension?.deadline??fact?.deadline??issue.deadline,pendingReceipt:fact?.pendingReceipt??fact?.pending,history};
  const delivered=history.filter(r=>r.type==='delivery'&&r.result==='sent');
  v.sent=delivered.length;
  cases.push(v);
  if(!configured(v.code,cfg[v.code]))continue;
  if(!closed&&(!active.has(v.key)||extension&&v.deadline>now))continue;
  for(const rule of [v.code,...Object.keys(reminders)]){
   const c=cfg[rule];
   if(!configured(rule,c)||rule==='TB.18'||!!closed!==(rule==='TB.16'))continue;
   if(rule!==v.code&&!reminders[rule](v,c,now))continue;
   if(c.channel==='zalo'&&v.code==='10.04')continue;
   const previous=(rule==='TB.17'?rows:history).filter(e=>e.rule===rule);
   const sent=previous.filter(e=>e.result==='sent');
   const once=c.mode==='once'||rule==='TB.16';
   const next=sent.length?(once?Infinity:sent.at(-1).at+c.interval):now;
   if(next!==Infinity)v.next=Math.min(v.next??Infinity,next);
   if(now<next)continue;
   const job=hash([branch,rule==='TB.17'?'summary':issue.id,rule,sent.length]);
   const attempts=previous.filter(e=>e.type==='claim'&&e.job===job);
   const result=previous.findLast(e=>e.type==='delivery'&&e.job===job);
   if(attempts.length&&result?.attempt!==attempts.length)continue;
   if(attempts.length&&result?.result!=='cancelled'){
    const retry=cfg['TB.18'];
    if(!configured('TB.18',retry)||result?.attempt!==attempts.length||!reminders['TB.18']({retryable:result.result==='retry',attempts:attempts.length,retryAt:result.at+retry.interval},retry,now))continue;
   }
   jobs.push({job,ref:issue.id,rule,code:v.code,attempt:attempts.length+1,channel:c.channel,recipient:rule==='TB.15'?c.supervisor:c.recipient,issue:v});
  }
 }
 // Snapshot recipients at posting. Revocation also stops pending deliveries.
 const pair=configOf(rows);
 if(pair)for(const issue of posted(rows)){
  const origin=rows.find(r=>r.id===issue.notificationConfig);
  for(const recipient of origin?.targets||[]){
   if(!pair.targets.includes(recipient))continue;
   const job=hash(['internal',issue.id,recipient]),previous=rows.filter(r=>r.job===job);
   const n=previous.filter(r=>r.type==='claim').length,result=previous.findLast(r=>r.type==='delivery');
   if(n&&result?.attempt!==n)continue;
   const retry=cfg['TB.18'];
   if(n&&result.result!=='cancelled'&&!(configured('TB.18',retry)&&reminders['TB.18']({retryable:result.result==='retry',attempts:n,retryAt:result.at+retry.interval},retry,now)))continue;
   jobs.push({job,ref:issue.id,rule:'internal',code:'internal',attempt:n+1,channel:recipient==='stock-group'?'zalo':'telegram',recipient,issue});
  }
 }
 const summary=jobs.filter(j=>j.rule==='TB.17');
 if(summary.length){
  const primary=summary[0];
  primary.summary=cases.filter(v=>v.status==='open'&&active.has(v.key)).map(v=>v.code+' · '+v.sourceId);
  return {open,cases,jobs:jobs.filter(j=>j.rule!=='TB.17'||j===primary)};
 }
 return {open,cases,jobs};
}
export async function tick(rpc,branch,send,clock=Date.now,day){
 const read=()=>rpc({op:'f11_read'});
 const append=(db,event)=>rpc({op:'f11_append',revision:db.revision,event});
 const audit=(type,j)=>({type,id:randomUUID(),at:clock(),actor:'system',source:'cron',branch,ref:j.ref,code:j.code,rule:j.rule,job:j.job,attempt:j.attempt,channel:j.channel,recipient:j.recipient});
 for(let i=0;i<20;i++){
  const db=await read(),m=monitor(db,branch,clock(),day);
  const j=m.jobs[0];
  if(!m.open.length&&!j)return;
  const event=m.open[0]||audit('claim',j);
  try{await append(db,event)}catch(e){if(e.message==='VERSION_CONFLICT')continue;throw e}
  if(event.type==='open')continue;
  const latest=await read();
  const withoutClaim={...latest,journal:latest.journal.filter(e=>e.id!==event.id)};
  const current=monitor(withoutClaim,branch,clock(),day).jobs.find(v=>v.job===j.job&&v.recipient===j.recipient&&v.channel===j.channel);
  let result='cancelled';
  if(current){
   try{result=await send(current)}catch{result='unknown'}
   if(!['sent','failed','unknown','retry'].includes(result))result='unknown';
  }
  const finish={...audit('delivery',j),result};
  for(let k=0;k<4;k++){
   try{await append(await read(),finish);break}catch(e){if(e.message!=='VERSION_CONFLICT'||k===3)throw e}
  }
 }
}
