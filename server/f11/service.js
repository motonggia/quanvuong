import {freezeSummary} from '../slip-summary.js';
import approvedCalendar from '../../docs/finance-v1.1/approved.json' with {type:'json'};
import {menu,preview} from '../reports/service.js';
import {configOf} from '../reports/config.js';
import {requestFingerprint,check,command,project,scope,last,report,consolidated,businessDay} from './ledger.js';
import {catalog} from './catalog.js';
import {configured} from './rules.js';
import {alertAction,monitor,settings} from './alerts.js';

export function calendar(db,branch,now){
 const policies=db.journal.filter(e=>e.type==='policy'&&(e.branch===branch||e.kitchen===branch)&&e.effective<=businessDay(now,e));
 const p=policies.sort((a,b)=>a.effective.localeCompare(b.effective)).at(-1);
 return p?businessDay(now,p):null;
}
// These detectors require external observations beyond the finance journal.
const observationRules=new Set(['01.05','02.07','04.06','05.06','06.04','06.05','06.06','08.01','08.02','08.03','08.05','10.03']);
export function view(db,user,{branch,start,end},now){
 const allowed=db.branches.filter(b=>{
  try{scope(db,user,b.id);return true}catch{return false}
 }).map(({id,name})=>({id,name}));
 if(!branch)return {branches:allowed,legacy:!!user.owner&&!db.journal.some(e=>e.type==='policy')};
 const rows=scope(db,user,branch),cfg=settings(rows);
 const today=calendar(db,branch,now);
 const {funds,obligations}=project(db,branch);
 const grant=last(rows.filter(e=>e.member===user.id),'grant');
 const rules=Object.entries(catalog).map(([code,name])=>({code,name,state:configured(code,cfg[code])?(observationRules.has(code)&&!db.connectedRules?.includes(code)?'Chờ nguồn dữ liệu':'Đang bật'):cfg[code]?.active===false?'Đã tắt':'Cần cấu hình',config:user.owner?cfg[code]:undefined}));
 const displayFunds=funds.filter(f=>user.owner||grant?.funds.includes(f.id));
 const businessDate=today?new Date(Date.parse(today)-86400000).toISOString().slice(0,10):null;
 const alerts=monitor(db,branch,now,businessDate).cases.filter(v=>user.owner||[v.approver,v.assignee].includes(user.id));
 const pending=db.journal.filter(e=>e.type==='remit'&&e.kitchen===branch&&!rows.some(a=>a.transfer===e.id)).map(({id,branch,amount})=>({id,branch,amount}));
 const a=start||today,b=end||today;
 if(a&&b)check(/^\d{4}-\d\d-\d\d$/.test(a)&&/^\d{4}-\d\d-\d\d$/.test(b)&&a<=b);
 const proposals=rows.filter(x=>x.type==='proposal'&&!rows.some(y=>y.proposal===x.id)).map(x=>({id:x.id,...x.draft}));
 const reversible=rows.filter(x=>['income','expense','purchase','transfer','capital'].includes(x.type)&&!rows.some(y=>y.type==='adjust'&&y.ref===x.id)&&[x.from,x.to].every(id=>!id||displayFunds.some(f=>f.id===id))).map(({id,note,amount})=>({id,note,amount}));
 const audit=user.owner?rows.slice(-100).reverse().map(({id,type,actor,source,at,ref})=>({id,type,actor,source,at,ref})):undefined;
 return {reports:user.owner?{menu,config:configOf(db)}:undefined,audit,proposals,reversible,branches:allowed,branch,today,rules,alerts,pending,funds:displayFunds,obligations,revision:db.revision,
  categories:last(rows,'categories')?.categories||db.categories,policy:last(rows,'policy'),policyDraft:user.owner?last(rows,'policyDraft'):undefined,inbound:(db.inbound||[]).filter(v=>v.purchase?.mode!=='none'&&v.branch===branch&&!rows.some(r=>r.inbound===v.id)),
  report:a&&b?report(db,branch,a,b):null,system:user.owner&&a&&b?consolidated(db,user,a,b):null};
}

export async function finance11(rpc,user,source,input,write=false,now=Date.now()){
 check(user?.id&&['portal','telegram','bank'].includes(source),'FORBIDDEN');
 const db=await rpc({op:'f11_read'});
 if(!write&&input.reportCode)return preview(rpc,db,user,input.reportCode,now);
 if(!write)return view(db,user,input,now);
 check(input&&input.confirmed===true&&input.id,'CONFIRM_REQUIRED');
 const existing=db.journal.find(v=>v.id===input.id);
 if(existing)check(existing.source===source&&existing.actor===user.id&&existing.branch===input.branch&&existing.type===input.type,'CONFLICT');
 const workflow=['rule','resolve','extend','requestExtension','evidence','explain'];
 const issue=workflow.includes(input.type)&&(input.type==='rule'||db.journal.some(r=>r.id===input.ref&&r.type==='open'));
 if(issue&&existing){
  scope(db,user,input.branch,input.type==='rule'?'configure':['resolve','extend'].includes(input.type)?'approve':'write');
  check(existing.fingerprint===requestFingerprint(user,input),'CONFLICT');
  return {duplicate:true,id:input.id};
 }
 const event=issue?alertAction(db,user,input,source,now):command(db,user,input,source,now,approvedCalendar);
 if(event.duplicate)return event;
 freezeSummary(db,event);
 if(issue)event.fingerprint=requestFingerprint(user,input);
 if(input.revision!=null)check(input.revision===db.revision,'VERSION_CONFLICT');
 try{return await rpc({op:'f11_append',event,revision:db.revision})}
 catch(error){
  // Reconcile a lost response or competing writer without resubmitting money.
  const latest=await rpc({op:'f11_read'}).catch(()=>null);
  const saved=latest?.journal.find(e=>e.id===event.id);
  if(!saved)throw error;
  check(saved.source===source&&saved.actor===user.id&&saved.branch===event.branch&&saved.type===event.type&&saved.fingerprint===event.fingerprint,'CONFLICT');
  return {duplicate:true,id:event.id};
 }
}
