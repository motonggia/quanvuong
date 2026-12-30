import {money} from '../reports/format.js';
export function similar(db,x,now=Date.now()){
 if(x.reference||x.bankRef||!x.amount)return;
 const minutes=Number(process.env.QV_BANK_REVIEW_MINUTES)||15;
 const account=id=>id&&db.journal.some(f=>f.type==='fund'&&f.branch===x.branch&&f.kind==='bank'&&f.id===id);
 const from=account(x.from),to=account(x.to);
 if(!from&&!to)return;
 for(let i=db.journal.length-1;i>=0;i--){
  const e=db.journal[i];
  if(e.branch!==x.branch||e.operation||e.type==='adjust'||!e.amount||!(from&&e.from===x.from||to&&e.to===x.to))continue;
  const change=db.journal.findLast(a=>a.type==='adjust'&&a.ref===e.id||a.adjustRef===e.id);
  if((change?change.newAmount:e.amount)!==x.amount||!(Math.abs(now-e.at)<=Math.max(1,minutes)*60000))continue;
  return e;
 }
}
export function warning(e,value){
 const at=new Date(e.at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
 return ['🟡 Có thể đã ghi giao dịch này',money(value)+' · '+at,e.note,'Cùng quỹ và cùng chiều. Chưa ghi thêm.'].filter(Boolean).join('\n');
}
