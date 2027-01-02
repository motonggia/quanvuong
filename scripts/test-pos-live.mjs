import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import {pos} from '../server/pos/live.js';
import {vietnamDay} from '../server/delivery-day.js';
import {readPaymentQR} from '../server/invoice-payment.js';
const user={username:'staff',role:'customer'},branch='A',day=vietnamDay();
const env={QV_MONA_SHARED_ACB:'true',QV_FINANCE11:'true',QV_INVOICE_ENABLED:'true',QV_MONA_INCOME_KEY:'x'.repeat(32),
 QV_INCOME_SETUP:JSON.stringify({id:'old',tail:'1111'}),
 QV_INCOME_SWITCH:JSON.stringify({id:'fund',account:'000000008888',bin:'970416',name:'ACB',holder:'TEST SHOP',opening:0,oldTail:'1111'}),
 QV_POS_CONFIG:JSON.stringify({branch,phone:'0900000000',address:'Shop',operators:[user]})};
const db={journal:[{type:'fund',kind:'bank',last4:'8888',branch:'B',id:'fund',opening:0}],branches:[{id:'B',active:true}],ledger:{sales:[],events:[]}};
let sends=0;
const rpc=async p=>{
 if(p.op==='master')return {data:{branch}};
 if(p.op==='pos_menu')return {branch:'Shop',version:3,products:[{sku:'X',name:'Xôi',price:20000,unit:'kg',step:1}]};
 if(p.op==='f11_read')return db;
 assert.equal(p.actor,owner.username);assert.equal(p.address,'Shop');assert.equal(p.op,'pos_kitchen');assert.equal(p.total,20000);assert.equal(p.branch,branch);
 const sale={id:'sale',code:'QV20261231-021',branch,day,amount:p.total,pos:{fundId:p.fundId,service:p.service,items:'Xôi',display:{invoicePrefix:'AA'}}};
 db.ledger.sales.push(sale);
 return {id:sale.id,invoiceCode:sale.code};
};
const url='https://shop.test/api/orders?action=pos';
assert.equal((await pos(new Request(url),{role:'admin'},rpc,null,env)).status,403);
assert.equal((await pos(new Request(url,{method:'POST',headers:{origin:'https://other.test','x-qv-confirm':'kitchen'}}),user,rpc,null,env)).status,403);
const owner={username:'owner',role:'admin'};
const productionConfig={...env,QV_FINANCE11_OWNER:owner.username,QV_POS_CONFIG:JSON.stringify({
 ownerOnly:true,operators:[user],branchSource:'stock',address:'Shop',phone:'0900000000'
})};
for(const other of [user,{...owner,role:'customer'},{...owner,username:'other'}])
 assert.equal((await pos(new Request(url),other,rpc,null,productionConfig)).status,403);
// Serverless functions do not guarantee the repository root as cwd.
const cwd=process.cwd();
try{
 process.chdir(new URL('../server',import.meta.url).pathname);
 const response=await pos(new Request(url),owner,rpc,null,productionConfig);
 assert.equal(response.status,200);
 assert.match(await response.text(),/TẠO ĐƠN BÁN HÀNG/);
}finally{process.chdir(cwd)}
assert.equal(JSON.parse(readFileSync('vercel.json','utf8')).functions['api/orders.js'].includeFiles,'server/pos/preview.html');
assert.equal((await pos(new Request(url,{method:'POST',headers:{'x-qv-branch':'B'}}),owner,rpc,null,productionConfig)).status,409);
const browser=await puppeteer.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:true});
try{
 const page=await browser.newPage();
 page.on('pageerror',e=>console.error(e.message));page.on('response',r=>console.log(r.status(),r.request().method()));
 await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
 await page.setRequestInterception(true);
 page.on('request',async r=>{
  if(r.url().startsWith('data:'))return r.continue();
  if(!r.url().startsWith(url))return r.abort();
  const req=new Request(r.url(),{method:r.method(),headers:{origin:new URL(page.url()==='about:blank'?url:page.url()).origin,...r.headers()},body:r.postData()});
  const response=await pos(req,owner,rpc,()=>sends++,productionConfig);
  await r.respond({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
 });
 await page.goto(url);await page.tap('#new');await page.tap('#items [data-d="1"]');await page.tap('#pay');
 assert.equal(db.ledger.sales.length,0);
 await page.tap('#sendKitchen');await new Promise(r=>setTimeout(r,1000));console.log(await page.$eval('#detail',n=>n.innerText));await page.waitForSelector('#detail img',{timeout:6000});
 const qr=readPaymentQR(Buffer.from((await page.$eval('#detail img',n=>n.src)).split(',')[1],'base64'));
 assert.equal(qr.account,'000000008888');assert.equal(qr.amount,20000);assert.equal(qr.memo,'QV 311226 021');
 db.journal.push({branch:'B',saleBranch:'A',type:'payment',ref:'sale',amount:20000,to:'fund'});
 await page.waitForFunction(()=>document.querySelector('#detail').innerText.includes('Đã thanh toán'),{timeout:15000});
 assert.equal(sends,1);assert.equal(db.ledger.sales.length,1);
 console.log('PASS POS browser → kitchen → verified QR → payment status');
}finally{await browser.close()}
const {readPos,reason}=await import('../server/pos/read.js');
let writes=0;
await assert.rejects(readPos('pos_kitchen',()=>writes++),/POS_READ_ONLY/);
assert.equal(writes,0);
assert.equal(reason(Error('private data')),'UNKNOWN');
const hit=new Set();
const flaky=async p=>{
 if(!hit.has(p.op)){hit.add(p.op);throw Error('BRIDGE_RESPONSE')}
 return rpc(p);
};
assert.equal((await pos(new Request(url),owner,flaky,null,productionConfig)).status,200);
assert.deepEqual([...hit],['master','f11_read','pos_menu']);
let attempts=0;
await assert.rejects(readPos('session',async()=>{attempts++;throw Error('UNAUTHORIZED')}),/UNAUTHORIZED/);
assert.equal(attempts,1);
console.log('PASS POS read-only recovery and no write retries');
