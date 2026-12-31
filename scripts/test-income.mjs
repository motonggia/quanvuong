import assert from 'node:assert/strict';
import {setupIncome} from './setup-income.mjs';
const cfg={commit:'test',opening:0,id:'a'.repeat(32),tail:'0111',destination:'0222',bin:'970415'};
const env={VERCEL_ENV:'production',VERCEL_GIT_COMMIT_SHA:'test',QV_INCOME_SETUP:JSON.stringify(cfg),QV_FINANCE11:'true',QV_FINANCE11_OWNER:'test',QV_PAYMENT_ACCOUNT:'11000111',QV_PAYMENT_BANK_NAME:'Bank',QV_PAYMENT_BANK_BIN:cfg.bin,QV_PAYMENT_ACCOUNT_NAME:'TEST NAME',QV_RECEIVING_QR:JSON.stringify({fund:'dest',account:'11000222'})};
const db={ledger:{sales:[]},branches:[{id:'k',active:true}],revision:1,journal:[{type:'fund',id:'dest',name:'CHI',kind:'bank',branch:'k',opening:11,last4:'0222'}]};
const rpc=async p=>{
 if(p.op==='f11_read')return db;
 assert.equal(p.op,'f11_append');assert.equal(p.revision,db.revision++);
 db.journal.push(p.event);return {id:p.event.id};
};
await setupIncome(rpc,{...env,VERCEL_ENV:'preview'});
await setupIncome(rpc,{...env,VERCEL_GIT_COMMIT_SHA:'other'});
await assert.rejects(setupIncome(rpc,{...env,QV_PAYMENT_ACCOUNT:'11000999'}));
assert.equal(db.journal.length,1);
assert.match(await setupIncome(rpc,env),/zeroBalance=true/);await setupIncome(rpc,env);
assert.equal(db.journal.length,2);assert.equal(db.journal[1].last4,cfg.tail);
assert.ok(!JSON.stringify(db).includes(env.QV_PAYMENT_ACCOUNT));
db.journal[1].id='existing';
await assert.rejects(setupIncome(rpc,env));assert.equal(db.journal.length,2);
console.log('PASS THU setup, QR, conflict and repeat');
import {previousOrders,invoiceEnv} from '../server/invoice-routing.js';
import {createInvoicePayment} from '../server/invoice-payment.js';
const orders=[{id:'old',date:'2025-01-01T12:00:00+07:00'},{id:'new',date:'2025-01-01T12:01:00+07:00'}];
const ids=previousOrders(orders,Date.parse(orders[1].date));
env.QV_PREVIOUS_PAYMENT_ACCOUNT='99990000';
for(const o of orders){
 const selected=invoiceEnv(o.id,env,ids);
 assert.equal(selected.QV_PAYMENT_ACCOUNT,o.id==='old'?'99990000':'11000111');
 await createInvoicePayment('QV20250101-001',12345,selected);
}
console.log('PASS invoice QR before and after fund activation');
