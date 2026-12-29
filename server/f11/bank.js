// No provider is trusted by default. Adapter must authenticate the original bank payload.
import {check} from './ledger.js';
import {finance11} from './service.js';
import {createHash} from 'node:crypto';
export async function reconcileBank(rpc,adapter,raw){
 check(adapter?.verifyAndRead,'BANK_UNAVAILABLE');
 const record=await adapter.verifyAndRead(raw);
 check(record?.verified===true&&record.direction==='credit'&&record.currency==='VND'&&
  Number.isSafeInteger(record.amount)&&record.amount>0&&/^[A-Z0-9._/-]{2,80}$/i.test(record.reference),'UNVERIFIED_BANK');
 const db=await rpc({op:'f11_read'});
 const key=record.reference.toUpperCase();
 const match=db.journal.filter(r=>r.type==='fund'&&r.kind==='bank'&&r.id===record.fund);
 check(match.length===1,'UNMATCHED_FUND');
 const branch=match[0].branch;
 const existing=[...db.ledger.events,...db.journal].find(e=>e.bankRef===key);
 if(existing){
  check(existing.to===record.fund&&existing.amount===record.amount&&existing.ref===record.order,'BANK_CONFLICT');
  return {duplicate:true,id:existing.id};
 }
 const sale=db.ledger.sales.find(o=>o.branch===branch&&o.id===record.order);
 check(sale,'UNMATCHED_ORDER');
 const received=db.journal.filter(r=>r.branch===branch&&r.type==='payment'&&r.ref===sale.id).reduce((s,r)=>s+r.amount,sale.paid);
 const id=createHash('sha256').update('bank:'+key).digest('hex').slice(0,32);
 return finance11(rpc,{id:'bank:verified',owner:true},'bank',{branch,id,revision:db.revision,confirmed:true,type:'payment',ref:sale.id,expected:sale.amount-received,amount:record.amount,to:record.fund,bankRef:key,note:'Đối soát ngân hàng'},true);
}
