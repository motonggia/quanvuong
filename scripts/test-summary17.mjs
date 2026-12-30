import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {freezeSummary,managerialSlip,externalSlip} from '../server/slip-summary.js';
import {describeSlip,renderSlip,slipHTML} from '../server/slips.js';
const day='2026-06-15',branch='test';
const journal=[
 {type:'fund',id:'a',name:'THU • 0001',kind:'bank',opening:5000000},
 {type:'fund',id:'b',name:'CHI • 0002',kind:'bank',opening:1000000},
 {type:'bill',id:'doc',party:'Nhà cung cấp mẫu',partyId:'x',amount:1500000},
 {type:'bill',id:'other',partyId:'x',amount:100000},
 {type:'bill',id:'different',party:'Nhà cung cấp mẫu',partyId:'y',amount:777},
 {type:'payment',ref:'doc',from:'b',amount:400000,day:'2026-06-14'},
 {type:'income',to:'b',amount:400000,day:'2026-06-14'}
].map(o=>({...o,branch}));
journal.push({type:'fund',branch:'other',id:'foreign',opening:9999});
const db={branches:[{id:branch,name:'Bếp mẫu'}],journal,ledger:{sales:[{id:'sale',branch,customer:'Khách mẫu',amount:2000000,paid:250000},{id:'more',branch,customer:'Khách mẫu',amount:350000}]}};
const post=(id,time,fields)=>{
 const e={id,branch,actor:'Quản lý mẫu',day,at:Date.parse(day+'T'+time+':00+07:00'),note:'Thanh toán',...fields};
 freezeSummary(db,e,{});
 journal.push(e);
 return e;
};
const pt=post('pt','08:30',{type:'payment',to:'a',amount:1250000,ref:'sale',excess:0});
const nb=post('nb','09:00',{type:'transfer',from:'a',to:'b',amount:2000000,note:'Chuyển nội bộ'});
const pc=post('pc','09:30',{type:'payment',from:'b',amount:875500,ref:'doc',excess:0});
assert.equal(pt.summary17.total,7250000);
assert.equal(pt.summary17.debt.total,850000);
assert.equal(nb.summary17.total,7250000);
assert.equal(pc.summary17.accounts[0].before,3000000);
assert.equal(pc.summary17.accounts[0].after,2124500);
assert.equal(pc.summary17.total,6374500);
assert.equal(pc.summary17.net,374500);
assert.equal(pc.summary17.debt.total,324500);
assert.equal(pc.summary17.debt.left,224500);
journal.push({branch,id:'unlinked',type:'bill',amount:1});
const next=post('extra','10:00',{type:'payment',from:'b',amount:1,ref:'doc',excess:0});
assert.equal(next.summary17.debt.total,null);
for(const e of [pt,nb,pc]){
 const orig=describeSlip(db,e,1),d=managerialSlip(orig,e);
 assert.ok(d.caption.length<=1024);
 assert.ok(d.caption.endsWith('QUANVUONG.ONLINE'));
 if(e===pc){
  assert.match(d.caption,/2,1245tr/);
  assert.match(d.caption,/\+374,5k/);
  assert.match(d.caption,/324,5k/);
  assert.match(slipHTML(d,true),/2.124.500đ/);
 }
 if(e!==nb){
  const outside=externalSlip(orig,e);
  assert.doesNotMatch(slipHTML(outside,true)+outside.caption,/Tổng số dư|Tổng nợ|Tổng phải thu|0001 ·|Quản lý mẫu|324,5k|850k|Số dư trước|Tổng chi/);
 }
 if(process.argv.includes('--save'))writeFileSync('/workspace/shared/downloads/QV17-'+d.kind+'.png',await renderSlip(d,true));
}
console.log('PASS 17 posting snapshots, payer isolation, partial debt, unknown party, daily net, fund transfer, restricted content');
