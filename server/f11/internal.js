// Append-only bank transfers. Only the posting event carries from/to and a
// signed delta, so a revision-checked journal append changes both funds once.
import {scope,check,project,businessDay,requestFingerprint} from './ledger.js';
import approved from '../../docs/finance-v1.1/approved.json' with {type:'json'};
import {money,stamp} from '../reports/format.js';
export const rights=['create','confirm','edit','cancel','history','reconcile'];
const valid=s=>typeof s==='string'&&s.trim().length>0&&s.length<=240&&!/[\r\n<>]/.test(s);
const positive=n=>Number.isSafeInteger(n)&&n>0;
const allowed=(cfg,user,op)=>user.owner===true||cfg?.grants?.some(g=>g.member===user.id&&g.rights.includes(op));
export const configOf=rows=>rows.findLast(e=>e.type==='internal'&&e.op==='setup');
export const posted=rows=>rows.filter(e=>e.type==='internal'&&['posted','reconciled'].includes(e.op));
export function current(rows){
 const map=new Map();
 for(const e of posted(rows))map.set(e.tx,e);
 return [...map.values()];
}
function open(rows,d){
 return !rows.some(e=>e.type==='internal'&&(e.replaces===d.id||e.draftId===d.id&&['posted','discard'].includes(e.op)));
}
export function access(rows,user){
 const cfg=configOf(rows);
 return rights.filter(k=>allowed(cfg,user,k));
}
export function internalView(rows,user,now=Date.now()){
 const cfg=configOf(rows),permissions=access(rows,user);
 if(!permissions.length)return null;
 const canRead=permissions.includes('history');
 const drafts=rows.filter(e=>e.type==='internal'&&e.op==='draft'&&open(rows,e)&&now-e.at<=600000&&cfg?.id===e.configId&&(permissions.includes('confirm')||e.actor===user.id));
 const safe=e=>{const {image,...rest}=e;return {...rest,display:e.before?describe(e):undefined,hasImage:!!image}};
 return {permissions,configured:!!cfg,config:user.owner?cfg:undefined,
  drafts:drafts.map(d=>({...safe(d),warning:rows.findLast(e=>e.op==='warning'&&e.draftId===d.id)?.id})),
  transactions:current(rows).filter(e=>canRead||permissions.includes('reconcile')||permissions.includes('edit')||permissions.includes('cancel')).map(safe),
  history:canRead?rows.filter(e=>e.type==='internal'&&e.op!=='setup').map(safe):[]};
}
export function parseAmount(s){
 const raw=String(s).toLowerCase().trim().replace(/\s/g,'').replace(/(?:vnd|đ|₫)$/,'');
 const m=raw.match(/^(\d+)(?:[.,](\d+))?(tr|k)$/);
 let n;
 if(m){
  const digits=m[3]==='tr'?6:3;
  if((m[2]||'').length>digits)return null;
  n=Number(m[1]+(m[2]||'').padEnd(digits,'0'));
 }else if(/^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)$/.test(raw))n=Number(raw.replace(/[.,]/g,''));
 return positive(n)?n:null;
}
export function describe(d){
 const lines=['QUÁN VUÔNG | TÀI CHÍNH','■ CHUYỂN TIỀN NỘI BỘ ■','',
  '▪ Số tiền: '+money(d.value),'▪ Tài khoản THU: '+money(d.before[0])+' → '+money(d.after[0]),
  '▪ Tài khoản CHI: '+money(d.before[1])+' → '+money(d.after[1])];
 if(d.op!=='draft'&&d.after[0]<0)lines.push('🔴 Số dư THU âm '+money(d.after[0]));
 if(d.mode!=='create')lines.push('▪ '+(d.mode==='cancel'?'Hủy ghi nhận':'Chỉnh sửa')+' · Số tiền cũ '+money(d.oldValue),'▪ Lý do: '+d.reason);
 if(d.note)lines.push('▪ Nội dung: '+d.note);
 if(d.bankRefText)lines.push('▪ Mã ngân hàng: '+d.bankRefText);
 lines.push('▪ '+stamp(d.occurredAt)+' · '+d.tx);
 if(d.shortage&&d.op==='draft')lines.push('🔴 Thiếu '+money(d.shortage)+' · Cần xác nhận lần hai');
 if(d.similar&&d.op==='draft')lines.push('🟡 Đã có khoản cùng số tiền trong ngày. Kiểm tra đây là lần chuyển khác.');
 lines.push(d.status==='cancelled'?'⚪ Đã hủy':d.op==='draft'?'🟡 Chưa ghi sổ':d.status==='matched'?'🟢 Đã đối soát':d.status==='missing'?'🔴 Đã trừ THU, chưa nhận ở CHI':'🟡 Chờ đối soát');
 return lines.join('\n')+'\n\nQUANVUONG.ONLINE';
}
function validateConfig(x,owner,funds){
 check(owner===true,'FORBIDDEN');
 const {income,expense,grants=[],targets=['owner']}=x;
 check(income!==expense&&[income,expense].every(id=>funds.some(f=>f.id===id&&f.kind==='bank')),'INVALID_PAIR');
 check(Array.isArray(grants)&&grants.length<=30&&grants.every(g=>typeof g?.member==='string'&&/^(tg:[1-9]\d{0,18}|web:[\w.-]{1,64})$/.test(g.member)&&Array.isArray(g.rights)&&g.rights.length<=6&&g.rights.every(k=>rights.includes(k)))&&new Set(grants.map(g=>g.member)).size===grants.length,'INVALID_GRANT');
 check(Array.isArray(targets)&&targets.length<=32&&targets.every(t=>['owner','stock-group'].includes(t)||grants.some(g=>g.member===t&&t.startsWith('tg:')&&g.rights.includes('history'))),'INVALID_TARGET');
 return {income,expense,grants:grants.map(({member,rights})=>({member,rights})),targets:[...new Set(targets)]};
}
export function internalCommand(db,user,x,source,now){
 const {branch,id,op}=x;
 check(['portal','telegram'].includes(source)&&x.confirmed===true&&typeof id==='string'&&/^[a-f0-9-]{32,36}$/.test(id)&&db.branches.some(b=>b.active&&b.id===branch),'INVALID_ENTRY');
 if(source==='portal')scope(db,user,branch);
 const {rows,funds}=project(db,branch),cfg=configOf(rows);
 const event={id,branch,type:'internal',actor:user.id,source,op,at:now,fingerprint:requestFingerprint(user,x)};
 const prior=db.journal.find(e=>e.id===id);
 if(prior){check(prior.actor===user.id&&prior.source===source&&prior.fingerprint===event.fingerprint,'CONFLICT');return {duplicate:true,id}}
 if(op==='setup')return {...event,...validateConfig(x,user.owner,funds)};
 check(cfg,'PAIR_REQUIRED');
 const permission=k=>check(allowed(cfg,user,k),'FORBIDDEN');
 const day=businessDay(now,approved);
 const latest=current(rows);
 const balances=(a,b)=>[a,b].map(k=>funds.find(f=>f.id===k&&f.kind==='bank')?.balance);
 const currentTx=tx=>latest.find(e=>e.tx===tx);
 if(op==='reconcile'){
  permission('reconcile');
  const old=currentTx(x.tx);
  check(old&&old.id===x.version&&old.status!=='cancelled'&&['missing','matched'].includes(x.status)&&x.status!==old.status,'STALE_TRANSFER');
  const {from,to,amount,bankRef,day:previousDay,...rest}=old;
  return {...rest,...event,op:'reconciled',notificationConfig:cfg.id,day,previous:old.id,status:x.status};
 }
 if(op==='draft'){
  const mode=x.mode||'create';
  check(['create','edit','cancel'].includes(mode));permission(mode);
  const replaces=x.replaces&&rows.find(r=>r.type==='internal'&&r.op==='draft'&&r.id===x.replaces);
  if(x.replaces)check(replaces&&replaces.actor===user.id&&open(rows,replaces)&&replaces.mode===mode&&replaces.version===x.version,'STALE_TRANSFER');
  const old=mode==='create'?null:currentTx(x.tx);
  if(mode!=='create'){
   check(old&&old.id===x.version&&old.status!=='cancelled','STALE_TRANSFER');
   check(valid(x.reason),'REASON_REQUIRED');
  }
  const income=old?.income??cfg.income,expense=old?.expense??cfg.expense;
  check((x.from==null||x.from===income)&&(x.to==null||x.to===expense),'DIRECTION');
  const value=mode==='cancel'?0:x.amount;
  check(mode==='cancel'||positive(value),'INVALID_AMOUNT');
  const oldValue=old?.value??0,delta=value-oldValue;
  const before=balances(income,expense),after=[before[0]-delta,before[1]+delta];
  check([...before,...after].every(Number.isSafeInteger),'OVERFLOW');
  const occurredAt=old?.occurredAt??replaces?.occurredAt??x.occurredAt??now;
  check(positive(occurredAt)&&occurredAt<=now,'INVALID_TIME');
  check(x.bankRef==null||typeof x.bankRef==='string','BANK_REF');
  const bankRefText=(x.bankRef||old?.bankRefText||'').toUpperCase();
  check(!bankRefText||/^[A-Z0-9._/-]{2,80}$/.test(bankRefText),'BANK_REF');
  const note=x.note||old?.note||'Chuyển tiền nội bộ';
  check(valid(note));
  if(x.image)check(source==='telegram'&&/^[a-f0-9]{64}$/.test(x.image.hash)&&/^[\w-]{1,500}$/.test(x.image.fileId),'INVALID_IMAGE');
  const d={...event,day,mode,replaces:x.replaces||undefined,tx:old?.tx??id,version:old?.id,oldValue,delta,value,income,expense,before,after,note,
   reason:old?x.reason:undefined,bankRefText,occurredAt,createdBy:old?.createdBy??user.id,configId:cfg.id,
   shortage:delta>0?Math.max(0,-after[0]):0,image:x.image?{hash:x.image.hash,fileId:x.image.fileId,document:x.image.document===true}:old?.image,status:'draft'};
  d.similar=similar(d,latest);
  unique(d,db);return d;
 }
 const d=rows.find(r=>r.id===x.draftId&&r.type==='internal'&&r.op==='draft');
 check(d&&open(rows,d),'STALE_TRANSFER');
 const base={...event,draftId:d.id,tx:d.tx,day};
 if(op==='discard'){
  check(user.owner||d.actor===user.id||allowed(cfg,user,'cancel'),'FORBIDDEN');
  return {...base,status:'discarded'};
 }
 check(['confirm','again'].includes(op));permission('confirm');

 check(cfg.id===d.configId&&currentTx(d.tx)?.id===d.version&&d.day===day&&now-d.at<=600000&&now>=d.at,'STALE_TRANSFER');
 check(!rows.some(r=>r.type==='close'&&r.day===day),'DAY_CLOSED');
 check(balances(d.income,d.expense).every((n,i)=>n===d.before[i]),'BALANCE_CHANGED');
 unique(d,db);
 check(d.similar===similar(d,latest),'STALE_TRANSFER');
 const warning=rows.findLast(e=>e.type==='internal'&&e.op==='warning'&&e.draftId===d.id);
 if(d.shortage||d.similar){
  if(op==='confirm'){
   check(!warning,'SECOND_CONFIRM_REQUIRED');
   return {...base,op:'warning',status:'warning',shortage:d.shortage,similar:d.similar};
  }
  check(warning&&warning.id===x.warning&&warning.actor===user.id,'SECOND_CONFIRM_REQUIRED');
 }else check(op==='confirm');
 return {...d,...base,op:'posted',notificationConfig:cfg.id,approvedBy:user.id,confirmedAt:now,requestedBy:d.actor,
  warning:warning?.id,from:d.income,to:d.expense,amount:d.delta,
  ...(d.bankRefText&&d.mode!=='cancel'?{bankRef:d.bankRefText}:{}),
  status:d.mode==='cancel'?'cancelled':'pending'};
}
function similar(d,list){
 return d.mode!=='cancel'&&list.some(t=>t.tx!==d.tx&&t.status!=='cancelled'&&t.value===d.value&&businessDay(t.occurredAt,approved)===businessDay(d.occurredAt,approved));
}
function unique(d,db){
 const others=[...db.journal,...(db.ledger.events||[])].filter(e=>e.tx!==d.tx&&e.op!=='draft');
 if(d.bankRefText)check(!others.some(e=>e.bankRef?.toUpperCase()===d.bankRefText),'BANK_CONFLICT');
 if(d.image)check(!others.some(e=>e.image?.hash===d.image.hash),'DUPLICATE_VOUCHER');
}
