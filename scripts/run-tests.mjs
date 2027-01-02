import {spawnSync} from 'node:child_process';
if(process.env.VERCEL_ENV==='production'){
 const required=['QV_BRIDGE_URL','QV_BRIDGE_SECRET','TELEGRAM_BOT_TOKEN','TELEGRAM_MANAGER_CHAT_ID','TELEGRAM_GROUP_CHAT_ID','TELEGRAM_WEBHOOK_SECRET'];
 const missing=required.filter(key=>!process.env[key]?.trim());
 if(process.env.QV_INVOICE_ENABLED!=='true')missing.push('QV_INVOICE_ENABLED');
 if(![process.env.QV_ZALO_ENABLED,process.env.QV_ZALO_STOCK_ENABLED].includes('true'))missing.push('QV_ZALO_ENABLED/QV_ZALO_STOCK_ENABLED');
 if(missing.length){console.error('QV_REQUIRED_CONFIG',missing.join(','));process.exit(1)}
}
if(process.env.VERCEL_ENV==='production'&&process.env.TELEGRAM_KITCHEN_CHAT_ID){
 try{await (await import('./check-kitchen.mjs')).verifyKitchen(process.env)}catch(e){console.error('QV_KITCHEN_CHECK',/^(KITCHEN_|TELEGRAM_)[A-Z_0-9]+$/.test(e.message)?e.message:'FAILED');process.exit(1)}
}
if(process.env.VERCEL_ENV==='production'&&process.env.QV_POS_CONFIG)await (await import('./check-pos-read.mjs')).checkPos(process.env);
const mona=process.env.VERCEL_ENV==='production'&&process.env.QV_MONA_START?await import('./mona-collection.mjs'):null;
const prepared=await mona?.prepare(process.env).catch(e=>({error:e}));
await import('./isolated-tests.mjs');
const settings=await prepared;
if(settings?.error){const e=settings.error;console.error(/^MONA_[A-Z_0-9]+$/.test(e.message)?e.message:'MONA_DISCOVERY_FAILED');process.exit(1)}
if(process.env.VERCEL_ENV==='production'&&process.env.QV_ZALO_SETUP_COMMIT&&process.env.QV_ZALO_SETUP_COMMIT===process.env.VERCEL_GIT_COMMIT_SHA){
 const setup=spawnSync(process.execPath,['scripts/verify-zalo-live.mjs','--setup-only'],{stdio:'inherit',env:process.env});if(setup.status!==0)process.exit(setup.status??1);
}
if(process.env.VERCEL_ENV==="preview"){
 const {verifyPreviewClient}=await import("../server/mona-sandbox.js");
 try{console.log("QV_MONA_PROFILE",await verifyPreviewClient(process.env))}
 catch{console.error("QV_MONA_PROFILE FAILED");process.exit(1)}
}
const live=spawnSync(process.execPath,['scripts/verify-google-live.mjs'],{stdio:'inherit',env:process.env});if(live.status!==0)process.exit(live.status??1);
const telegram=spawnSync(process.execPath,['scripts/verify-telegram-live.mjs'],{stdio:'inherit',env:process.env});if(telegram.status!==0)process.exit(telegram.status??1);
const invoice=spawnSync(process.execPath,['scripts/verify-invoice-live.mjs'],{stdio:'inherit',env:process.env});if(invoice.status!==0)process.exit(invoice.status??1);
const zalo=spawnSync(process.execPath,['scripts/verify-zalo-live.mjs'],{stdio:'inherit',env:process.env});if(zalo.status!==0)process.exit(zalo.status??1);
try{await mona?.configure(process.env,settings)}catch(e){console.error(/^MONA_[A-Z_0-9]+$/.test(e.message)?e.message:'MONA_CONNECTION_FAILED');process.exit(1)}
