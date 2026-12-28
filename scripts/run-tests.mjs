import {spawnSync} from 'node:child_process';
if(process.env.VERCEL_ENV==='production'&&process.env.QV_ZALO_SETUP_COMMIT===process.env.VERCEL_GIT_COMMIT_SHA){
 const setup=spawnSync(process.execPath,['scripts/verify-zalo-live.mjs','--setup-only'],{stdio:'inherit',env:process.env});if(setup.status!==0)process.exit(setup.status??1);
}
const env={...process.env};delete env.QV_DATA_BACKEND;delete env.QV_ORDERS_ENABLED;delete env.TELEGRAM_BOT_TOKEN;delete env.TELEGRAM_GROUP_CHAT_ID;delete env.QV_INVOICE_ENABLED;delete env.QV_ZALO_ENABLED;delete env.ZALO_BOT_TOKEN;delete env.ZALO_REPORT_CHAT_ID;delete env.TELEGRAM_MANAGER_CHAT_ID;
for(const name of ['test-portal','test-customer-sync','test-orders','test-monthly-excel','test-google-data','test-google-bridge','test-business-source','test-telegram','test-telegram-stock','test-telegram-owner','test-telegram-inbound','test-stock-report-schedule','test-invoice-v1_16','test-invoice-payment','test-invoice-service','test-zalo','test-zalo-pair']){
 const r=spawnSync(process.execPath,['scripts/'+name+'.mjs'],{stdio:'inherit',env});
 if(r.error||r.status!==0)process.exit(r.status||1);
}
const live=spawnSync(process.execPath,['scripts/verify-google-live.mjs'],{stdio:'inherit',env:process.env});if(live.status!==0)process.exit(live.status??1);
const telegram=spawnSync(process.execPath,['scripts/verify-telegram-live.mjs'],{stdio:'inherit',env:process.env});if(telegram.status!==0)process.exit(telegram.status??1);
const invoice=spawnSync(process.execPath,['scripts/verify-invoice-live.mjs'],{stdio:'inherit',env:process.env});if(invoice.status!==0)process.exit(invoice.status??1);
const zalo=spawnSync(process.execPath,['scripts/verify-zalo-live.mjs'],{stdio:'inherit',env:process.env});if(zalo.status!==0)process.exit(zalo.status??1);
const p=process.env;
if(p.VERCEL_ENV==='production'&&p.VERCEL_GIT_COMMIT_REF==='codex/test-seven-478500'&&Date.now()<1798492043000&&p.QV_ONE_INVOICE_478500?.startsWith('{')){
 try{
  const {googleRpc}=await import('../server/google-data.js');
  const {paymentConfig,readPaymentQR,paymentMemo}=await import('../server/invoice-payment.js');
  const {buildInvoiceArtifacts}=await import('../server/invoice-render.js');
  const {photoTargets,sendInvoicePhoto}=await import('../server/invoice-service.js');
  const env={...p,QV_ZALO_ENABLED:'true'};
  if(!['group','zalo'].every(t=>photoTargets(env).includes(t)))throw Error('TARGETS');
  const products=await googleRpc({op:'catalog'});
  const lines=['Xôi chín','Thịt kho 50g chín','Chả lợn','Trứng ốp','Trứng kho','Hành phi','Nước thịt'].map((name,i)=>{
   const item=products.find(x=>x.sku==='QV0'+(i+1));
   if(!item||item.name!==name||item.price!==[26000,13000,115000,4000,4000,135000,18000][i]||item.step!==[5,10,0.5,1,1,1,1][i]||item.unit!==['kg','miếng','kg','quả','quả','kg','kg'][i])throw Error('CATALOG');
   return {...item,qty:item.step,amount:item.step*item.price};
  });
  const total=lines.reduce((a,l)=>a+l.amount,0);
  if(total!==478500)throw Error('TOTAL');
  const invoice={test:true,code:'QV20261229-99001',day:'2026-12-29',delivery:JSON.parse(p.QV_ONE_INVOICE_478500),lines,total};
  const {png}=await buildInvoiceArtifacts(invoice,{env,formats:['png']});
  const qr=readPaymentQR(png),bank=paymentConfig(env);
  if(qr.bin!==bank.bin||qr.account!==bank.account||qr.amount!==total||qr.memo!==paymentMemo(invoice.code))throw Error('QR_MISMATCH');
  console.log('SEVEN_VERIFIED',lines.length,total,qr.memo);
  const request=async(url,opts)=>{
   opts.body.set('caption','KIỂM THỬ · KHÔNG THANH TOÁN · KHÔNG GIAO HÀNG\n'+qr.memo+' · 7 món · 478.500đ\nVietQR thật, chỉ quét để kiểm tra.');
   return fetch(url,opts);
  };
  for(const t of ['group','zalo']){
   console.log('SEVEN_ATTEMPT',t);
   console.log('SEVEN_RESULT',t,await sendInvoicePhoto(t,invoice,png,{env,request}));
  }
 }catch(e){console.log('SEVEN_ABORT',/^[A-Z_]+$/.test(e.message)?e.message:'CHECK')}
}
