import assert from 'node:assert/strict';
import {createInvoicePayment,paymentMemo,readPaymentQR} from '../server/invoice-payment.js';
import {buildInvoiceArtifacts} from '../server/invoice-render.js';
import {PNG} from 'pngjs';
import {writeFile} from 'node:fs/promises';
const synthetic={QV_PAYMENT_BANK_NAME:'VietinBank',QV_PAYMENT_BANK_BIN:'970415',QV_PAYMENT_ACCOUNT:'000000000001',QV_PAYMENT_ACCOUNT_NAME:'TEST ACCOUNT'};
const collection=process.argv.includes('--collection');
const live=collection||process.argv.includes('--configured');
const env=live?process.env:synthetic;
if(live&&env.QV_INCOME_SWITCH){const {route,incomePayment}=await import("../server/income-switch.js");Object.assign(env,incomePayment(route(env)))}
if(collection){
 const {collectionEnv}=await import('../server/invoice-routing.js');
 const routed=collectionEnv('verify-new-invoice',env);
 assert.ok(routed.QV_VERIFIED_VA&&routed.QV_VERIFIED_VA===env.QV_EXPECT_VA);
 Object.assign(env,routed);
}
const code='QV20261228-001',total=340000;
const p=await createInvoicePayment(code,total,env);
assert.equal(paymentMemo(code),'QV 281226 001');
assert.equal(paymentMemo('QV20261228-002'),'QV 281226 002');
assert.equal(paymentMemo('QV20270101-001'),'QV 010127 001');
assert.equal(paymentMemo('QV20261228-1000'),'QV 281226 1000');
assert.throws(()=>paymentMemo('QV20261228-000'));
assert.throws(()=>paymentMemo('QV20260229-001'));
const encoded=Buffer.from(p.qrDataUri.split(',')[1],'base64');
assert.deepEqual(readPaymentQR(encoded),{bin:env.QV_PAYMENT_BANK_BIN,account:env.QV_PAYMENT_ACCOUNT,amount:total,memo:paymentMemo(code)});
await assert.rejects(createInvoicePayment(code,0,env));
await assert.rejects(createInvoicePayment(code,total,{}));
await assert.rejects(createInvoicePayment(code,total,{...env,QV_PAYMENT_ACCOUNT:'bad'}));
console.log('PASS QR independently decoded: bank, account, total, memo, CRC; no payment sent');
const invoice={...(collection?{id:"verify-new-invoice"}:{}),code,day:'2026-12-28',delivery:{name:'Khách Hàng Kiểm Thử',phone:'0900000000',address:'Số 01, ngõ 43 Phạm Ngọc Thạch, Đống Đa, Hà Nội',day:'2027-01-02',time:'08:30'},lines:[
 {name:'Xôi chín (gạo nếp cái)',unit:'kg',qty:3,price:26000},
 {name:'Thịt kho (miếng 50g chín)',unit:'miếng',qty:5,price:13000},
 {name:'Trứng ốp',unit:'quả',qty:2,price:4000},
 {name:'Nước thịt (túi 1kg)',unit:'kg',qty:3,price:18000},
 {name:'Hành phi',unit:'kg',qty:1,price:135000}
],total};
const output=await buildInvoiceArtifacts(invoice,{env});
assert(output.pdf.subarray(0,4).toString()==='%PDF');
assert.equal(output.layout.rows,18);
assert.equal(output.layout.overflow,0);
assert.deepEqual(readPaymentQR(output.png),{bin:env.QV_PAYMENT_BANK_BIN,account:env.QV_PAYMENT_ACCOUNT,amount:total,memo:paymentMemo(code)});
console.log('PASS QR scanned from actual rendered A5 invoice PNG, not just original QR; layout and PDF generated');
if(process.argv.includes('--save')&&!live){await writeFile('invoice-test.png',output.png);await writeFile('invoice-test.pdf',output.pdf)}
