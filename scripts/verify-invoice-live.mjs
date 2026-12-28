import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {googleRpc} from '../server/google-data.js';
import {buildInvoiceArtifacts} from '../server/invoice-render.js';
import {photoTargets,sendInvoicePhoto} from '../server/invoice-service.js';
async function verify(){
 if(process.env.VERCEL_ENV!=='production'||process.env.QV_INVOICE_ENABLED!=='true'){console.log('Invoice live verification skipped: feature disabled or non-production');return}
 const capability=await googleRpc({op:'invoice_capabilities'});assert.equal(capability.version,1);
 const qr=spawnSync(process.execPath,['scripts/test-invoice-payment.mjs','--configured'],{stdio:'inherit',env:process.env});
 assert.equal(qr.status,0);
 console.log('PASS live bridge invoice capability and configured bank QR (no transaction)');
 const commit=process.env.QV_INVOICE_TEST_COMMIT;
 if(commit&&commit===process.env.VERCEL_GIT_COMMIT_SHA){
  const targets=photoTargets();assert(targets.includes('manager')&&targets.includes('group'));
  const test={code:'QV20261228-999',day:'2026-12-28',delivery:{name:'KIỂM THỬ - KHÔNG THANH TOÁN',phone:'0900000000',address:'DỮ LIỆU KIỂM THỬ - KHÔNG GIAO HÀNG',time:'08:30'},lines:[{name:'Xôi chín - kiểm thử',unit:'kg',qty:1,price:26000}],total:26000,test:true};
  const env={QV_PAYMENT_BANK_NAME:'VietinBank',QV_PAYMENT_BANK_BIN:'970415',QV_PAYMENT_ACCOUNT:'000000000001',QV_PAYMENT_ACCOUNT_NAME:'TEST ACCOUNT'};
  const {png}=await buildInvoiceArtifacts(test,{env,formats:['png']});
  for(const t of targets){const result=await sendInvoicePhoto(t,test,png);assert.equal(result,'sent');console.log('PASS invoice image delivered to '+t+' (test data only)')}
 }
}
try{await verify()}catch(e){console.error('FAIL invoice live check',/^[A-Z_]+$/.test(e.message||'')?e.message:'VERIFY_FAILED');process.exitCode=1}
