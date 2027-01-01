import {spawnSync} from 'node:child_process';
if(process.env.VERCEL_ENV==='production'&&process.env.QV_ZALO_SETUP_COMMIT===process.env.VERCEL_GIT_COMMIT_SHA){
 const setup=spawnSync(process.execPath,['scripts/verify-zalo-live.mjs','--setup-only'],{stdio:'inherit',env:process.env});if(setup.status!==0)process.exit(setup.status??1);
}
const env={...process.env};delete env.QV_INCOME_SWITCH;delete env.QV_FINANCE11;delete env.QV_DATA_BACKEND;delete env.QV_ORDERS_ENABLED;delete env.TELEGRAM_BOT_TOKEN;delete env.TELEGRAM_GROUP_CHAT_ID;delete env.QV_INVOICE_ENABLED;delete env.QV_ZALO_ENABLED;delete env.ZALO_BOT_TOKEN;delete env.ZALO_REPORT_CHAT_ID;delete env.TELEGRAM_MANAGER_CHAT_ID;
for(const name of ['test-mona','test-mona-income','test-receipts29','test-delivery-day','test-income','test-conversation','test-directory','test-wire','test-photo20','test-topup','test-slip18','test-summary17','test-slips','test-slip-jobs','test-greetings','test-chat-cache','test-private-chat','test-fund-labels','test-owner-group-menu','test-opening-draft','test-vouchers','test-setup-finance11','test-reports','test-f11','test-f11-assistant','test-f11-rules','test-f11-jobs','test-f11-integration','test-portal','test-finance','test-customer-sync','test-orders','test-monthly-excel','test-google-data','test-google-bridge','test-business-source','test-telegram','test-telegram-stock','test-telegram-owner','test-telegram-inbound','test-stock-report-schedule','test-invoice-v1_16','test-invoice-payment','test-invoice-service','test-zalo','test-zalo-pair']){
 const r=spawnSync(process.execPath,['scripts/'+name+'.mjs'],{stdio:'inherit',env});
 if(r.error||r.status!==0)process.exit(r.status||1);
}
if(process.env.VERCEL_ENV==="preview"){
 const {verifyPreviewClient}=await import("../server/mona-sandbox.js");
 try{console.log("QV_MONA_PROFILE",await verifyPreviewClient(process.env))}
 catch{console.error("QV_MONA_PROFILE FAILED");process.exit(1)}
}
const live=spawnSync(process.execPath,['scripts/verify-google-live.mjs'],{stdio:'inherit',env:process.env});if(live.status!==0)process.exit(live.status??1);
const telegram=spawnSync(process.execPath,['scripts/verify-telegram-live.mjs'],{stdio:'inherit',env:process.env});if(telegram.status!==0)process.exit(telegram.status??1);
const invoice=spawnSync(process.execPath,['scripts/verify-invoice-live.mjs'],{stdio:'inherit',env:process.env});if(invoice.status!==0)process.exit(invoice.status??1);
const zalo=spawnSync(process.execPath,['scripts/verify-zalo-live.mjs'],{stdio:'inherit',env:process.env});process.exit(zalo.status??1);
