import assert from 'node:assert/strict';
import {financeSummary} from '../server/finance.js';
import {handleOrders} from '../api/orders.js';
const ledger={sales:[{amount:100000,paid:30000,cost:60000,day:'2026-12-01'}],bills:[{amount:90000,paid:10000}],events:[
 ['income',5000,'cash'],['expense',2000,'cash'],['supplier',10000,'bank'],['bill',90000,'credit'],['receipt',30000,'bank']
].map(([type,amount,method])=>({type,amount,method,day:'2026-12-01'}))};
assert.deepEqual(financeSummary(ledger),{revenue:100000,cost:60000,profit:43000,cash:3000,bank:20000,receipts:30000,income:5000,expenses:2000,payouts:10000,due:70000,payable:80000});
ledger.sales[0].cost=null;
assert.equal(financeSummary(ledger).profit,null);
assert.equal(financeSummary(ledger,'2027').revenue,0);
const entry={id:crypto.randomUUID(),confirmed:true};
let writes=0;
const call=(role,method='GET',confirm='0',action='finance')=>handleOrders(new Request('https://local.invalid/api/orders?action='+action,{method,headers:{cookie:'qv_session='+'a'.repeat(64),origin:'https://local.invalid','x-qv-confirm':confirm},body:method==='POST'?JSON.stringify(entry):undefined}),()=>({DB:{prepare:()=>({bind:()=>({first:()=>({role,username:'admin'})})})},googleRpc:p=>{if(p.op==='finance_add')writes++;return ledger}}));
assert.equal((await call('customer')).status,403);
assert.equal((await call('customer','GET','0','audit')).status,403);
assert.equal((await call('customer','POST','1')).status,403);
assert.equal((await call('admin','POST')).status,400);
assert.equal(writes,0);
assert.equal((await call('admin','POST','1')).status,200);
assert.equal(writes,1);
console.log('PASS private ledger, confirmed writes, cash vs revenue, supplier payments and missing costs');
