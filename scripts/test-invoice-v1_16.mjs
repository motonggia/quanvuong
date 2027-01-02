import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { invoiceCode,renderInvoiceV116,validateInvoiceDelivery } from '../server/invoice-v1_16.js';

const day='2026-12-28',code=invoiceCode(day,1);
const input={day,code,delivery:{name:'Khách Hàng Kiểm Thử',phone:'0900000000',address:'Số 01, ngõ 43 Phạm Ngọc Thạch, Đống Đa, Hà Nội',time:'08:30'},lines:[
 {name:'Xôi chín (gạo nếp cái)',unit:'kg',qty:3,price:26000},
 {name:'Thịt kho (miếng 50g chín)',unit:'miếng',qty:5,price:13000},
 {name:'Trứng ốp',unit:'quả',qty:2,price:4000},
 {name:'Nước thịt (túi 1kg)',unit:'kg',qty:3,price:18000},
 {name:'Hành phi',unit:'kg',qty:1,price:135000}
],total:340000,preview:true};
assert.equal(code,'QV20261228-001');
assert.equal(invoiceCode(day,1000),'QV20261228-1000');
assert.throws(()=>invoiceCode('2026-02-30',1),/CODE_INVALID/);
assert.throws(()=>validateInvoiceDelivery({...input.delivery,phone:'123'}),/FIELD_INVALID/);
assert.throws(()=>renderInvoiceV116({...input,preview:false}),/NOT_CONFIGURED/);
assert.throws(()=>renderInvoiceV116({...input,total:1}),/TOTAL_INVALID/);
const h=renderInvoiceV116(input);
const rows=h.match(/<tbody>([\s\S]*?)<\/tbody>/)[1];
assert.equal((rows.match(/<tr>/g)||[]).length,18);
assert.equal((rows.match(/<td class="num center"><\/td><td><\/td>/g)||[]).length,13);
assert(h.includes('QV 281226 001 — Ngày đặt hàng: 28/12/2026'));
assert.equal(h.split('QV 281226 001').length,3);
assert(h.includes('340.000đ'));
assert(h.includes('Chưa cấu hình'));
assert(!h.includes('Nguyễn Văn A')&&!h.includes('Món bổ sung')&&!h.includes('QV2812001'));
assert(h.includes('@page{size:A5 portrait;margin:0}'));
assert(h.includes('width:148mm;height:210mm'));
const bad=renderInvoiceV116({...input,delivery:{...input.delivery,name:'<img src=x onerror=alert(1)>'}});
assert(bad.includes('&lt;img src=x onerror=alert(1)&gt;')&&!bad.includes('<img src=x onerror=alert(1)>'));
if(process.argv.includes('--preview'))writeFileSync(new URL('../invoice-preview.html',import.meta.url),h);
console.log('PASS invoice V1.16 exact A5 geometry, 18 rows, validated totals, escaping, missing payment guard');

assert(renderInvoiceV116({...input,legacy:true,delivery:{name:'—',phone:'—',address:'Nhận tại cửa hàng',time:'—'}}).includes('Nhận tại cửa hàng'));

if(!process.argv.includes('--preview')||process.argv.includes('--check-time')){
 const {default:chromium}=await import('@sparticuz/chromium');
 const {default:puppeteer}=await import('puppeteer-core');
 const browser=await puppeteer.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:true});
 try{
  const page=await browser.newPage();
  await page.setOfflineMode(true);
  await page.setViewport({width:560,height:794,deviceScaleFactor:2});
  await page.setContent(renderInvoiceV116({...input,invoiceTime:'14:28',delivery:{...input.delivery,day:'2026-12-29'}}));
  await page.evaluate(()=>document.fonts.ready);
  const fits=await page.evaluate(()=>{
   const meta=document.querySelector('.meta'),customer=document.querySelector('.customer');
   return meta.innerText.includes('28/12/2026 14:28')&&meta.scrollWidth<=meta.clientWidth&&meta.getBoundingClientRect().bottom<=customer.getBoundingClientRect().top&&customer.innerText.includes('29/12/2026');
  });
  assert.ok(fits);
  if(process.argv.includes('--sample'))await (await page.$('.sheet')).screenshot({path:'/workspace/QV-mau-gio-dat.png'});
  console.log('PASS A5 invoice creation time and delivery separation');
 }finally{await browser.close()}
}
