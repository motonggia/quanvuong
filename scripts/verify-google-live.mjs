import assert from 'node:assert/strict';
import {getEnvironment} from '../server/db.js';
import {googleRpc,googleEnabled,getStock,getHistory,products} from '../server/google-data.js';
async function verify(){
 if(!process.env.QV_BRIDGE_URL&&!process.env.QV_BRIDGE_SECRET){console.log('Google live verification skipped: not configured');return}
 const mergeCommit=process.env.QV_ONION_MERGE_COMMIT;
 if(mergeCommit&&mergeCommit===process.env.VERCEL_GIT_COMMIT_SHA&&process.env.VERCEL_ENV==='production'){
  const m=await googleRpc({op:'merge_onion',actual:8});assert.equal(m.merged,true);console.log('QV_ONION_MERGE_OK');
 }
 const probe=await googleRpc({op:'probe'}),raw=await googleRpc({op:'snapshot'});
 const stock=getStock(raw),history=getHistory(raw);
 if(process.env.VERCEL_ENV==='production'){
 const {createHash}=await import('node:crypto');
 const found=history.find(h=>createHash('sha256').update(h.id).digest('hex')==='e7a0a606c3a8d0cedf65be82a51e63f1a57c5a859c18fc370c6b2f0cc3f61092');
 if(found){
 const list=await googleRpc({op:'invoice_list',customer:null});
 console.log('ORDER_CHECK',found.day,history.filter(h=>h.day===found.day).length,list.find(i=>i.id===found.id)?.code||'NO_INVOICE');
 }else console.log('ORDER_CHECK missing');
 }
 assert.equal(probe.driveReady,true);assert.equal(stock.length,stock.some(s=>s.sku==='NL02')?11:10);
 if(googleEnabled()){const capability=await googleRpc({op:'inbound_capabilities'});assert.equal(capability.version,1);console.log('PASS Live stock inbound capability');const report=await googleRpc({op:'stock_report_capabilities'});assert.equal(report.version,1);console.log('PASS Live stock report delivery ledger');}
 for(const p of products){const s=stock.find(x=>x.sku===p.sku);assert.ok(s&&s.name===p.name&&s.unit===p.unit)}
 if(!googleEnabled()){
  const env=await getEnvironment();assert.ok(env);
  const {DB}=env;
  const orders=(await DB.prepare('SELECT id,customer,request_id,order_date::text as day,receiving,total,status,sheet_synced_at FROM qv_private.qv_orders ORDER BY id').bind().run()).rows;
  const lines=(await DB.prepare('SELECT order_id,sku,name,unit,quantity,unit_price,amount,balance_after FROM qv_private.qv_order_lines ORDER BY order_id,sku').bind().run()).rows;
  const inv=(await DB.prepare('SELECT sku,name,unit,warehouse,opening,movement FROM qv_private.qv_inventory ORDER BY sku').bind().run()).rows;
  const archives=await DB.prepare('SELECT count(*)::int AS n FROM qv_private.qv_monthly_exports').bind().first();
  assert.equal(archives.n,0);assert.equal(history.length,orders.length);
  assert.equal(probe.counts[0],orders.length);assert.equal(probe.counts[1],lines.length);assert.equal(probe.counts[2],lines.length);
  for(const o of orders){const h=history.find(x=>x.id===o.id);assert.ok(o.sheet_synced_at&&h&&h.customer===o.customer&&h.day===o.day&&h.receiving===o.receiving&&h.amount===Number(o.total)&&h.status===o.status);
   const rr=raw[0].find(x=>x[0]===o.id);assert.equal(rr[7],o.request_id);
   const ls=lines.filter(x=>x.order_id===o.id);assert.equal(h.lines.length,ls.length);
   for(const l of ls){const v=h.lines.find(x=>x.sku===l.sku);assert.ok(v&&v.name===l.name&&v.unit===l.unit&&v.qty===l.quantity&&v.price===l.unit_price&&v.amount===Number(l.amount));
   const e=raw[2].find(x=>x[0]===o.id+':'+l.sku);assert.ok(e&&e[5]===-l.quantity&&e[6]===(l.balance_after===null?'':Number(l.balance_after)));}}
  assert.equal(inv.length,stock.length);
  for(const i of inv){const s=stock.find(x=>x.sku===i.sku);assert.ok(s&&s.name===i.name&&s.unit===i.unit&&s.warehouse===i.warehouse&&s.opening===(i.opening===null?null:Number(i.opening))&&s.current===(i.opening===null?null:Number(i.opening)+Number(i.movement))&&s.movement===Number(i.movement))}
  console.log('PASS Live Google bridge, private Drive, matching legacy orders='+orders.length+' lines='+lines.length+' stock='+stock.length);
 }else console.log('PASS Live Google backend, private Drive, valid orders='+history.length+' stock='+stock.length);
}
try{await verify()}catch(e){console.error('FAIL Google live verification: '+(/^[A-Z_]{3,40}$/.test(e.message||'')?e.message:e.code==='ERR_ASSERTION'?'DATA_MISMATCH':'CONNECTION_ERROR'));process.exitCode=1}
