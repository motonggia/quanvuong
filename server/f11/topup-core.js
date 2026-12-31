import {similar} from './bank-review.js';
// No account numbers in source. Ambiguous account labels must not select a direction.
export function role(f){
 if(f.archived||f.kind!=='bank')return null;
 if(['THU','CHI'].includes(f.role))return f.role;
 const words=new Set(String(f.name||'').toUpperCase().replace(/CHI NHÁNH/g,'').split(/[^\p{L}]+/u));
 if(words.has('THU')===words.has('CHI'))return null;
 return words.has('CHI')?'CHI':'THU';
}
export function parseTopup(text,optional=false){
 if(optional&&!text.includes("|"))text+=" | ";
 const [raw,ref,note,...extra]=text.trim().split('|').map(v=>v.trim());
 if(extra.length||(!ref?!optional:!/^[a-zA-Z0-9._/-]{2,80}$/.test(ref)))return null;
 const match=raw.toLowerCase().match(/^(\d+)(?:,(\d+))?\s*(k|tr)$/);
 let amount;
 if(match){
  const width=match[3]==='tr'?6:3;
  if((match[2]||'').length>width)return null;
  amount=Number(match[1]+(match[2]||'').padEnd(width,'0'));
 }else if(/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(raw))amount=Number(raw.replaceAll('.',''));
 if(!Number.isSafeInteger(amount)||amount<=0||note&&(/[<>\r\n]/.test(note)||note.length>160))return null;
 return {value:amount,reference:ref.toUpperCase(),memo:note||''};
}
export function topupCommand({db,user,input,e,rows,funds,day,check}){
 check(user.owner===true&&e.source==='telegram','FORBIDDEN');
 const {type,at}=e;
 if(type==='topupDraft')check(input.topupId==null);
 const draft=rows.find(r=>r.type==='topupDraft'&&r.id===input.topupId);
 if(type!=='topupDraft'){
  check(draft&&draft.actor===user.id&&!rows.some(r=>r.topupId===draft.id&&r.type!=='topupWarning'),'STALE_TOPUP');
  if(type==='topupCancel')return {...e,topupId:draft.id};
  check(day===draft.day&&at>=draft.at&&at-draft.at<=600000,'STALE_TOPUP');
 }
 const {destination,origin,value,reference,memo}=draft||input;
 const to=funds.find(f=>f.id===destination&&role(f)==='CHI');
 const from=origin&&funds.find(f=>f.id===origin&&role(f)==='THU');
 check(to&&(!origin||from&&from.id!==to.id),'INVALID_PAIR');
 check(Number.isSafeInteger(value)&&value>0&&Number.isSafeInteger(to.balance+value)&&(!from||Number.isSafeInteger(from.balance-value)));
 check(typeof memo==='string'&&memo.length<=160&&!/[<>\r\n]/.test(memo));
 const near=similar(db,{branch:e.branch,amount:value,from:origin,to:destination,reference},at);
 if(near){
  if(!draft)e.review=near.id;
  else{
   check(draft.review===near.id&&input.review===near.id,'BALANCE_CHANGED');
   e.review=near.id;
  }
 }
 if(reference)check(typeof reference==='string'&&/^[A-Z0-9._/-]{2,80}$/.test(reference),'BANK_REF');
 if(reference)check(![...db.journal,...(db.ledger.events||[])].some(r=>r.bankRef?.toUpperCase()===reference),'BANK_CONFLICT');
 check(!rows.some(r=>r.type==='close'&&r.day===day),'DAY_CLOSED');
 const photo20=(draft||input).photo20;
 if(photo20){
  check(/^[a-f0-9]{64}$/.test(photo20.hash)&&/^[\w-]{1,512}$/.test(photo20.fileId)&&typeof photo20.stamp==='string'&&photo20.stamp.length<32);
  check(!db.journal.some(r=>r.amount&&r.photo20?.hash===photo20.hash),'BANK_CONFLICT');
  e.photo20=photo20;
 }
 const shortfall=from?Math.max(0,value-from.balance):0;
 if(!draft)return {...e,day,destination,origin:origin||null,value,reference,memo,shortfall,beforeTo:to.balance,beforeFrom:from?from.balance:null};
 check(to.balance===draft.beforeTo&&(!from||from.balance===draft.beforeFrom),'BALANCE_CHANGED');
 const warning=rows.find(r=>r.type==='topupWarning'&&r.topupId===draft.id);
 if(type==='topupWarning'){
  check(shortfall>0&&!warning,'SECOND_REQUIRED');
  return {...e,topupId:draft.id,shortfall};
 }
 check(type===(from?'transfer':'capital'));
 if(shortfall)check(warning&&warning.actor===user.id&&warning.id===input.warning,'SECOND_REQUIRED');
 return {...e,day,topupId:draft.id,amount:value,...(reference?{bankRef:reference}:{}),to:destination,
  ...(from?{from:origin}:{party:'Chủ quán'}),...(warning?{warning:warning.id}:{}),
  note:(from?'Chuyển THU → CHI':'Chủ quán bổ sung quỹ')+(memo?' · '+memo:'')};
}
