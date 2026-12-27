import { getEnvironment } from '../server/db.js';
import { sheetsRequest } from '../server/google-sheets.js';
const tabs=['BANG_GIA','KHO_THANH_PHAM','KHO_NGUYEN_LIEU'];
const query='/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&'+tabs.map(n=>'ranges='+encodeURIComponent("'"+n+"'!A:F")).join('&');
async function seed(){
 const env=await getEnvironment(); if(!env)throw Error('ENV');
 const r=await sheetsRequest(query);const ranges=r.valueRanges||[];
 if(ranges.length!==3)throw Error('RANGES');
 const [catalog,finished,raw]=ranges.map(v=>(v.values||[]).slice(1));
 if(catalog.length!==9||finished.length!==8||raw.length!==3)throw Error('ROW_COUNT');
 const codes=new Set(catalog.map(x=>x[0]));
 if(codes.size!==9||Array.from({length:9},(_,i)=>'QV0'+(i+1)).some(s=>!codes.has(s)))throw Error('CATALOG');
 for(const [sku,name,unit,price,active] of catalog)if(!name||!unit||!Number.isSafeInteger(price)||price<=0||typeof active!=='boolean')throw Error('CATALOG');
 const inventory=[...finished.map(x=>[...x,'KHO_THANH_PHAM']),...raw.map(x=>[...x,'KHO_NGUYEN_LIEU'])];
 const seen=new Set();
 for(const [sku,name,unit,opening,current,date,warehouse] of inventory){
  if(!sku||seen.has(sku)||!name||!unit||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!(opening===''||opening==null||Number.isFinite(opening))||!(current===''||current==null||Number.isFinite(current))||((opening===''||opening==null)!==(current===''||current==null)))throw Error('INVENTORY');
  if((opening===''||opening==null)&&!['QV08','QV09'].includes(sku))throw Error('INVENTORY');
  seen.add(sku);
 }
 if([...codes].some(c=>!seen.has(c))||!seen.has('NL01')||!seen.has('NL02'))throw Error('INVENTORY');
 return env.DB.withCustomerSyncLock(async DB=>{
  const a=await DB.prepare('SELECT count(*)::int n FROM qv_private.qv_products').bind().first();
  const b=await DB.prepare('SELECT count(*)::int n FROM qv_private.qv_inventory').bind().first();
  if(a.n||b.n)throw Error('EXISTING_DATA');
  for(const [sku,name,unit,price,active] of catalog)await DB.prepare('INSERT INTO qv_private.qv_products(sku,name,unit,price,active) VALUES(?,?,?,?,?)').bind(sku,name,unit,price,active).run();
  for(const [sku,name,unit,opening,current,date,warehouse] of inventory){
   const base=opening===''||opening==null?null:opening,delta=base===null?0:Math.round((current-base)*1000)/1000;
   await DB.prepare('INSERT INTO qv_private.qv_inventory(sku,name,unit,warehouse,opening,movement,snapshot_date) VALUES(?,?,?,?,?,?,?::date)').bind(sku,name,unit,warehouse,base,delta,date).run();
  }
  const p=(await DB.prepare('SELECT sku,name,unit,price,active FROM qv_private.qv_products ORDER BY sku').bind().run()).rows;
  const inv=(await DB.prepare('SELECT sku,warehouse,opening,movement,snapshot_date::text FROM qv_private.qv_inventory ORDER BY sku').bind().run()).rows;
  for(const [sku,name,unit,price,active] of catalog){const row=p.find(x=>x.sku===sku);if(!row||row.name!==name||row.unit!==unit||row.price!==price||row.active!==active)throw Error('VERIFY');}
  for(const [sku,name,unit,opening,current,date,warehouse] of inventory){const row=inv.find(x=>x.sku===sku);if(!row||row.warehouse!==warehouse||row.snapshot_date!==date||(opening===''||opening==null?row.opening!==null:Number(row.opening)!==opening||Math.abs(Number(row.opening)+Number(row.movement)-current)>0.00001))throw Error('VERIFY');}
  return {status:'ok',products:p.length,stockRows:inv.length,unknown:inv.filter(x=>x.opening===null).length};
 });
}
if(process.env.VERCEL_ENV!=='production')console.log('QV_ORDER_SEED: SKIPPED');
else try{const result=await seed();if(result.status!=='ok')throw Error('BUSY');console.log('QV_ORDER_SEED: VERIFIED '+JSON.stringify(result));}catch(error){console.error('QV_ORDER_SEED: FAILED '+(/^[A-Z_]+$/.test(String(error?.message))?error.message:'UNAVAILABLE'));process.exitCode=1;}
