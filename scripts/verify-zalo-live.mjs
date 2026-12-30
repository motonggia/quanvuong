import assert from 'node:assert/strict';
import {zaloEnabled,zaloConfigured,zaloStockEnabled,verifyZaloBot,sendZaloText,sendZaloPhoto} from '../server/zalo.js';
import {googleRpc} from '../server/google-data.js';
import {buildInvoiceArtifacts} from '../server/invoice-render.js';

// Build-time setup only: never reveal the token or any unrelated messages.
async function setup(){
 const env=process.env,commit=env.QV_ZALO_SETUP_COMMIT;
 if(env.VERCEL_ENV!=='production'||!commit||commit!==env.VERCEL_GIT_COMMIT_SHA)return;
 let token=env.ZALO_BOT_TOKEN;
 assert(typeof token==='string'&&/^[A-Za-z0-9:._-]{10,256}$/.test(token),'ZALO_TOKEN_INVALID');
 const call=async(method,body={})=>{
  try{
   const r=await fetch('https://bot-api.zaloplatforms.com/bot'+token+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
   let json;try{json=await r.json()}catch{}
   return {http:r.status,ok:r.ok&&json?.ok===true,result:json?.result,code:Number(json?.error_code)||0};
  }catch{return {http:0,ok:false}}
 };
 const me=await call('getMe');
 if(!me.ok||!me.result){console.log('ZALO_SETUP_PROFILE_FAILED HTTP='+me.http);return}
 const account=String(me.result.account_name||'');
 const name=/^[A-Za-z0-9._-]{1,64}$/.test(account)?account:'(hidden)';
 console.log('ZALO_SETUP_PROFILE_OK account='+name+' groups='+String(me.result.can_join_groups===true));
 const hook=await call('getWebhookInfo');
 const active=hook.ok&&typeof hook.result?.url==='string'&&hook.result.url.length>0;
 console.log('ZALO_SETUP_WEBHOOK '+(hook.ok?(active?'configured':'not_configured'):'unknown HTTP='+hook.http+' CODE='+hook.code));
 const capability=await googleRpc({op:'zalo_capabilities'});assert.equal(capability.version,1);console.log('PASS live Zalo delivery ledger (read only)');
 const ownUrl='https://quanvuong.online/api/zalo-pair';
 if(env.QV_ZALO_PAIR_WEBHOOK==='cleanup'){
  if(active&&hook.result.url===ownUrl){const removed=await call('deleteWebhook');console.log('ZALO_PAIR_WEBHOOK_CLEANUP '+(removed.ok?'OK':'FAILED'));assert(removed.ok,'ZALO_PAIR_CLEANUP_FAILED')}
  else if(active)throw Error('ZALO_OTHER_WEBHOOK_CONFIGURED');
  else if(hook.ok||hook.code===404)console.log('ZALO_PAIR_WEBHOOK_ALREADY_ABSENT');
  else throw Error('ZALO_WEBHOOK_STATUS_UNKNOWN');
  return;
 }
 if(env.QV_ZALO_PAIR_WEBHOOK==='true'){
  assert(/^[a-f0-9]{64}$/.test(env.QV_ZALO_PAIR_SECRET||'')&&Number(env.QV_ZALO_PAIR_UNTIL)>Date.now(),'ZALO_PAIR_CONFIG_INVALID');
  if(active&&hook.result.url!==ownUrl)throw Error('ZALO_OTHER_WEBHOOK_CONFIGURED');
  if(!active&&!hook.ok&&hook.code!==404)throw Error('ZALO_WEBHOOK_STATUS_UNKNOWN');
  if(active&&hook.result.url===ownUrl){
   const probe=await call('testWebhook');
   const outcome=String(probe.result?.outcome||'');
   console.log('QV_ZALO_PROBE '+(/^webhook\.[a-z0-9._-]+$/.test(outcome)?outcome:'unknown')+' verified='+String(probe.result?.ok===true));
   if(probe.result?.ok===true)return;
  }
  const r=await call('setWebhook',{url:ownUrl,secret_token:env.QV_ZALO_PAIR_SECRET});
  console.log('ZALO_PAIR_WEBHOOK_CONFIG '+(r.ok?'OK':'FAILED')+' CODE='+r.code);
  assert(r.ok&&r.result?.url===ownUrl,'ZALO_PAIR_REGISTER_FAILED');
  return;
 }
 const challenge=env.QV_ZALO_GROUP_CHALLENGE;
 if(!challenge)return;
 // Discovery only for a newly authorized bot with an explicit challenge. Never remove or change a webhook; getUpdates rejects existing webhook configurations.
 if(!/^QV-CONNECT-[A-F0-9]{12}$/.test(challenge)||active||me.result.can_join_groups!==true){console.log('ZALO_SETUP_DISCOVERY_BLOCKED');return}
 for(let i=0;i<6;i++){
  const u=await call('getUpdates',{timeout:'10'});
  if(!u.ok){console.log('ZALO_SETUP_DISCOVERY_STATUS HTTP='+u.http+' CODE='+u.code);if(u.code===408)continue;return}
  const m=u.result?.message;
  if(u.result?.event_name==='message.text.received'&&m?.from?.is_bot===false&&String(m.chat?.chat_type).toUpperCase()==='GROUP'&&/^zgr-[A-Za-z0-9_-]{4,100}$/.test(m.chat.id||'')&&typeof m.text==='string'&&m.text.split(/\s+/).includes(challenge)&&Number.isFinite(Number(m.date))&&Math.abs(Date.now()-Number(m.date))<60*60000){
   console.log('ZALO_SETUP_GROUP_MATCH '+m.chat.id);return
  }
 }
 console.log('ZALO_SETUP_GROUP_NOT_FOUND');
}

async function verify(){
 if(process.argv.includes('--setup-only')){await setup();return}
 if(process.env.VERCEL_ENV==='production'&&process.env.QV_FINANCE11==='true'){
  assert(zaloEnabled()&&/^[1-9]\d*$/.test(process.env.TELEGRAM_MANAGER_CHAT_ID)&&/^-[1-9]\d*$/.test(process.env.TELEGRAM_GROUP_CHAT_ID)&&process.env.TELEGRAM_BOT_TOKEN,'SLIP_TARGETS_MISSING');
  console.log('QV_SLIP18_TARGETS_CONFIGURED 3 no test sends');
 }
 if(process.env.VERCEL_ENV!=='production'||(process.env.QV_ZALO_ENABLED!=='true'&&process.env.QV_ZALO_STOCK_ENABLED!=='true')){console.log('Zalo live verification skipped: feature disabled or non-production');return}
 assert(zaloConfigured()&&zaloStockEnabled(),'ZALO_CONFIG_MISSING');
 const capability=await googleRpc({op:'zalo_capabilities'});assert.equal(capability.version,1);
 assert.equal(await verifyZaloBot(),'sent','ZALO_GET_ME_FAILED');console.log('PASS live Zalo Bot API connection and delivery ledger');
 const commit=process.env.QV_ZALO_TEST_COMMIT;
 if(process.env.QV_ZALO_ENABLED==='true'&&commit&&commit===process.env.VERCEL_GIT_COMMIT_SHA){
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
