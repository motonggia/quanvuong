import assert from 'node:assert/strict';
import {zaloConfigured,zaloEnabled,verifyZaloBot,sendZaloText,sendZaloPhoto} from '../server/zalo.js';
import {googleRpc} from '../server/google-data.js';
import {buildInvoiceArtifacts} from '../server/invoice-render.js';
async function verify(){
 if(process.env.VERCEL_ENV!=='production'||process.env.QV_ZALO_ENABLED!=='true'){console.log('Zalo live verification skipped: feature disabled or non-production');return}
 assert(zaloConfigured()&&zaloEnabled(),'ZALO_CONFIG_MISSING');
 const capability=await googleRpc({op:'zalo_capabilities'});assert.equal(capability.version,1);
 assert.equal(await verifyZaloBot(),'sent','ZALO_GET_ME_FAILED');console.log('PASS live Zalo Bot API connection and delivery ledger');
 const commit=process.env.QV_ZALO_TEST_COMMIT;
 if(commit&&commit===process.env.VERCEL_GIT_COMMIT_SHA){
  const test={code:'QV20261228-999',day:'2026-12-28',delivery:{name:'KIỂM THỬ - KHÔNG THANH TOÁN',phone:'0900000000',address:'DỮ LIỆU KIỂM THỬ - KHÔNG GIAO HÀNG',time:'08:30'},lines:[{name:'Xôi chín - kiểm thử',unit:'kg',qty:1,price:26000}],total:26000,test:true};
  const env={QV_PAYMENT_BANK_NAME:'VietinBank',QV_PAYMENT_BANK_BIN:'970415',QV_PAYMENT_ACCOUNT:'000000000001',QV_PAYMENT_ACCOUNT_NAME:'TEST ACCOUNT'};
  const {png}=await buildInvoiceArtifacts(test,{env,formats:['png']});
  assert.equal(await sendZaloText('✅ QUÁN VUÔNG — KIỂM THỬ KẾT NỐI\nTin kiểm thử, không phải nhập kho hay đơn hàng thật.'),'sent','ZALO_TEST_TEXT_FAILED');
  console.log('PASS test text delivered to configured Zalo report group');
  assert.equal(await sendZaloPhoto(test,png),'sent','ZALO_TEST_PHOTO_FAILED');
  console.log('PASS test invoice image delivered to configured Zalo report group (test data only)');
 }
}
try{await verify()}catch(e){console.error('FAIL Zalo live verification: '+(/^[A-Z_]+$/.test(e.message||'')?e.message:'VERIFY_FAILED'));process.exitCode=1}
