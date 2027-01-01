import {writeFile} from 'node:fs/promises';
import {previousOrders} from '../server/invoice-routing.js';
import {dataView} from '../server/google-data.js';
import {setupIncome,switchIncome} from './setup-income.mjs';
import {verifyDirectory} from '../server/f11/directory.js';
import {role} from '../server/f11/topup-core.js';
import {setupGreetings} from './setup-greetings.mjs';
import {chatCache,readChat,snapshotForChat} from '../server/assistant-cache.js';
import {createWirePayment} from '../server/invoice-payment.js';
import {receivingConfig} from '../server/f11/transfer-first.js';
import {fundLine,suffix} from '../server/f11/fund-labels.js';
import {verifyFinance} from './verify-finance-release.mjs';
import {checkSource} from './check-business-source.mjs';
import assert from 'node:assert/strict';
import {googleRpc,getStock,getHistory} from '../server/google-data.js';
async function verify(){
 if(process.env.VERCEL_ENV==='production'){await checkSource();console.log('PASS Sheets and bridge snapshots match')}
 if(!process.env.QV_BRIDGE_URL&&!process.env.QV_BRIDGE_SECRET){console.log('Google live verification skipped: not configured');return}
 const schedule=await googleRpc({op:'schedule'});console.log('QV_STOCK_SCHEDULE',schedule.slots.join(','),schedule.targets.join(','));
 if(process.env.VERCEL_ENV==='production'){const status=await googleRpc({op:'ops_status'});assert(Array.isArray(status.reports));console.log('QV_OPS_STATUS',status.backup?.verified===true,status.reports.slice(0,4).map(r=>r.slot+'='+Object.keys(r.states).filter(k=>r.states[k]==='sent').join(',')).join(' '))}
 const products=await googleRpc({op:'catalog'});
 const {data:stockConfig}=await googleRpc({op:'master'});
 const names=['gạo nếp','gạo tẻ','xôi chín','cháo'];
 const rice=names.map(name=>stockConfig.items.filter(i=>i.active&&i.name.toLowerCase().startsWith(name)).map(i=>[i.kind,i.unit,!!i.lotSource,!!i.recipe?.length]));
 console.log('QV_RICE_READY',JSON.stringify({branch:stockConfig.branches.some(b=>b.active&&b.id===stockConfig.branch),rice}));
 if(process.env.VERCEL_ENV==='production'){const ledger=await googleRpc({op:'finance'}),audit=await googleRpc({op:'audit_list'});assert(Array.isArray(ledger.sales)&&Array.isArray(audit));console.log('PASS Google finance and audit')}
 const probe=await googleRpc({op:'probe'}),raw=await googleRpc({op:'snapshot'});
 const stock=getStock(raw),history=getHistory(raw);
 assert(history.every(o=>/^QV \d{6} \d{3,}$/.test(o.orderCode)));
 assert.equal(new Set(history.map(o=>o.orderCode)).size,history.length);
 console.log('PASS live order codes, unique and formatted',history.length);
 assert.equal(probe.driveReady,true);assert.equal(stock.length,new Set(stock.map(i=>i.sku)).size);
 {const capability=await googleRpc({op:'inbound_capabilities'});assert.equal(capability.version,1);if(process.env.VERCEL_ENV==='production'){assert.deepEqual(capability.features,[47,48,51]);console.log('QV_BRIDGE_47_48_51_OK')}console.log('PASS Live stock inbound capability');const report=await googleRpc({op:'stock_report_capabilities'});assert.equal(report.version,1);console.log('PASS Live stock report delivery ledger');}
 for(const p of products){const s=stock.find(x=>x.sku===p.sku);assert.ok(s&&s.name===p.name&&s.unit===p.unit)}
 console.log("PASS Google backend and private Drive",history.length,stock.length);
 if(process.env.VERCEL_ENV==='production'){
  const current=snapshotForChat(await googleRpc({op:'master'}),raw,Date.now());
  assert.ok(products.every(p=>current.products.some(i=>i.active&&i.sku===p.sku&&i.price===p.price&&i.step===(p.step??1))));
  console.log('QV_CHAT_SOURCE_OK',current.products.length,current.stock.length);
  const cache=chatCache(process.env);
  if(cache&&process.env.RUNTIME_CACHE_ENDPOINT&&process.env.RUNTIME_CACHE_HEADERS){
   const warm=await readChat(googleRpc,cache);
   const check=await readChat(async()=>{throw Error('MISS')},cache);
   console.log('QV_CHAT_WARM',!!warm.data&&check.data?.at===warm.data.at);
  }
  await verifyFinance();
  const wishes=await setupGreetings();
  console.log('QV_WISHES_VERIFIED',wishes.length,wishes.some(r=>r[0]==='Âm lịch'),wishes.some(r=>r[0]==='Dương lịch'));
  assert.equal(await googleRpc({op:'tg_book_version'}),1);
  const db=await googleRpc({op:'f11_read'});
  {
   const {receipts,receiptButtons}=await import('../server/reports/receipts.js');
   const {pending,text}=receipts(db,Date.now());
   const actor='tg:'+process.env.TELEGRAM_MANAGER_CHAT_ID;
   const buttons=receiptButtons(pending,actor);
   assert(buttons.flat().every(b=>Buffer.byteLength(b.callback_data)<=64));
   assert(pending.every(p=>text.includes(p.code)));
   assert(pending.filter(p=>p.actor===actor).slice(0,12).every(p=>buttons.some(row=>row[0].callback_data==='wf:inspect:'+p.id)));
   console.log('QV_RECEIPTS_READ_ONLY pending='+pending.length+' owner='+pending.filter(p=>p.actor===actor).length);
  }
  if(process.env.VERCEL_ENV==='production'){
   verifyDirectory(db,process.env);
   console.log('QV_DIRECTORY_KEY_VERIFIED');
  }
  if(process.env.QV_BANK_SUFFIXES){
   const suffixes=JSON.parse(process.env.QV_BANK_SUFFIXES);
   const verified=db.journal.filter(f=>f.type==='fund'&&f.kind==='bank'&&Object.hasOwn(suffixes,f.id)&&
    fundLine({...f,balance:f.opening},process.env).startsWith(f.name+' • '+suffixes[f.id]+' · '));
   console.log('QV_BANK_LABELS_MATCHED',verified.length);
  }
  const banks=db.journal.filter(f=>f.type==='fund'&&db.branches.some(b=>b.active&&b.id===f.branch));
  const dest=banks.filter(f=>role(f)==='CHI');
  if(process.env.VERCEL_ENV==='production'&&process.env.QV_RECEIVING_QR){
   const target=JSON.parse(process.env.QV_RECEIVING_QR);
   const f=dest.find(x=>x.id===target.fund);
   if(!f||!suffix(f,process.env)||!target.account.endsWith(suffix(f,process.env)))throw Error('RECEIVING_FUND_MISMATCH');
   const config=receivingConfig(process.env,f.id,suffix(f,process.env));
   const pending=db.journal.filter(p=>p.type==='wireRequest'&&p.plan.type==='capital'&&p.plan.to===f.id&&!p.plan.photo20&&!db.journal.some(x=>x.wireId===p.id&&x.type!=='wireCheck'));
   for(const p of pending){
    if(p.tail!==suffix(f,process.env))throw Error('RECEIVING_TAIL_MISMATCH');
    await createWirePayment(p.memo,p.plan.amount,config);
   }
   console.log('QV_RECEIVING_QR_OK pending='+pending.length);
  }
  console.log('QV_TOPUP_AVAILABLE',JSON.stringify({destinations:dest.length,paired:dest.filter(d=>banks.some(f=>f.branch===d.branch&&role(f)==='THU')).length}));
  console.log('QV_BOOK_BRIDGE_OK',JSON.stringify({branches:db.branches.filter(x=>x.active).length,banks:db.journal.filter(x=>x.type==='fund'&&x.kind==='bank').length,policies:db.journal.filter(x=>x.type==='policy').length}));
  const docs=await googleRpc({op:'voucher_list'});
  assert.ok(Array.isArray(docs)&&docs.every(d=>!d.file&&!d.data));
  console.log('QV_VOUCHER_PRIVATE_INDEX_OK');
  const result=await setupIncome(googleRpc,process.env);
  if(result)console.log(result);
  if(process.env.QV_PREVIOUS_PAYMENT_ACCOUNT){
   const cfg=JSON.parse(process.env.QV_INCOME_SETUP);
   const state=result?await googleRpc({op:"f11_read"}):db;
   const fund=state.journal.find(x=>x.id===cfg.id&&x.type==="fund");
   const ids=previousOrders(dataView(raw),fund?.at);
   await writeFile(new URL("../server/previous-orders.js",import.meta.url),"export default "+JSON.stringify(ids)+";\n");
   console.log("QV_PREVIOUS_ORDERS",ids.length);
   const cutoff=await switchIncome(googleRpc,process.env);
   if(cutoff){
    const history=previousOrders(dataView(await googleRpc({op:"snapshot"})),cutoff);
    await writeFile(new URL("../server/pre-switch.js",import.meta.url),"export default "+JSON.stringify(history)+";\n");
    console.log("QV_SWITCH historical invoices",history.length);
   }
  }
 }
}
try{await verify()}catch(e){console.error('FAIL Google live verification: '+(/^[A-Z_]{3,40}$/.test(e.message||'')?e.message:e.code==='ERR_ASSERTION'?'DATA_MISMATCH':'CONNECTION_ERROR'));process.exitCode=1}
if(!process.exitCode&&process.env.VERCEL_ENV==='production'&&process.env.QV_LOT_SETUP){
 const config=JSON.parse(process.env.QV_LOT_SETUP);
 if(config.commit&&config.commit===process.env.VERCEL_GIT_COMMIT_SHA){
  const {configureLots}=await import('./setup-lots.mjs');
  try{await configureLots(googleRpc,config);console.log('QV_LOT_SETUP_OK')}
  catch(e){console.error('QV_LOT_SETUP_FAILED',e.code||'CONFIG');process.exitCode=1}
 }
}
