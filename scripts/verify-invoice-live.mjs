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

async function sampleDelivery(){
 const p=process.env;
 if(p.VERCEL_ENV!=='production'||p.VERCEL_GIT_COMMIT_REF!=='qv-vercel-staging'||Date.now()>1798446708032||!p.QV_SAMPLE_DELIVERY?.startsWith('1798446708032:'))return;
 const [,telegram,zalo,expected,buyer]=p.QV_SAMPLE_DELIVERY.split(':');
 const dest={...p,QV_ZALO_ENABLED:'true',ZALO_REPORT_CHAT_ID:zalo};
 assert.equal(p.TELEGRAM_GROUP_CHAT_ID===telegram,true,'GROUP_MISMATCH');
 assert(['group','zalo'].every(t=>photoTargets(dest).includes(t)),'MISSING_TARGET');
  const env=p;
  const test={code:'QV20261228-10002',day:'2026-12-28',delivery:{name:buyer,phone:'0900000000',address:'Nhận tại quán',time:'16:00'},lines:[{name:'Hành phi',unit:'phần',qty:1,price:2000}],total:2000};
  const {readPaymentQR}=await import('../server/invoice-payment.js');
  const {png}=await buildInvoiceArtifacts(test,{env,formats:['png']});
  const qr=readPaymentQR(png);
  if(qr.bin!=='970415'||qr.account!==expected||qr.amount!==2000||qr.memo!=='QV2026122810002'||env.QV_PAYMENT_ACCOUNT_NAME!=='DINH NAM DINH')throw Error('QR_MISMATCH');
  console.log('SAMPLE_QR_OK',qr.amount,qr.memo);

 for(const t of ['group','zalo']){
  const request=async (...args)=>{
   args[1].body.set('caption','HÓA ĐƠN '+test.code+' • Chỉ chủ quán quét QR 2.000đ thay bản 1.000đ. Không giao hàng.');
   const r=await fetch(...args);
   const j=await r.clone().json().catch(()=>null);
   console.log('SAMPLE_API',t,r.status,Number(j?.error_code)||0,Boolean(j?.result?.message_id));
   return r;
  };
  console.log('SAMPLE_RESULT',t,await sendInvoicePhoto(t,test,png,{env:dest,request}));
 }
}
if(!process.exitCode)await sampleDelivery().catch(e=>console.log('SAMPLE_ABORT',/^[A-Z_]+$/.test(e.message)?e.message:'CHECK_FAILED'));
