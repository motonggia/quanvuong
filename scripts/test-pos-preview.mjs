import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
const fixture={branch:'Điểm bán mẫu',branchId:'demo',day:'2027-01-01',labels:{xoi:'XÔI',chao:'CHÁO'},tables:[{id:'t1',label:'Bàn 01'},{id:'t2',label:'Bàn 02'}],
 products:['Xôi trứng','Xôi thịt','Cháo trắng','Cháo thịt','Xôi chả','Xôi thập cẩm','Cháo trứng','Xôi ruốc'].map((name,i)=>({sku:'D'+i,menu:name.startsWith('Xôi')?'xoi':'chao',unit:'suất',name,price:[20000,30000,10000,25000,22000,35000,20000,21000][i],step:1})),
 orders:[{code:'MẪU 01',service:'Bàn 01',items:'2 × Xôi trứng',amount:40000,payment:'Chưa thanh toán',delivery:'Đang chế biến'},{code:'MẪU 02',service:'Mang về',items:'1 × Cháo thịt',amount:25000,payment:'Đã thanh toán',paid:true,delivery:'Đã giao'}].map(o=>({...o,day:'2027-01-01',branch:'demo'}))};
const build=data=>readFileSync('server/pos/preview.html','utf8').replace('/*MODEL*/null',()=>JSON.stringify(data).replaceAll('<','\\u003c'));
const html=build(fixture);
const browser=await puppeteer.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:true});
try{
 for(const width of [320,390,768,1280]){
  const p=await browser.newPage(),errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  await p.setViewport({width,height:740,hasTouch:true,isMobile:true});
  await p.setRequestInterception(true);
  const model=structuredClone(fixture);
  model.orders.push({...model.orders[0],branch:'other',code:'HIDDEN'},{...model.orders[1],day:'2026-12-31',code:'YESTERDAY'});
  p.on('request',r=>r.isNavigationRequest()?r.respond({status:200,contentType:'text/html',body:build(model)}):r.abort());
  await p.goto('https://pos-'+width+'.invalid/');
  const txt=selector=>p.$eval(selector,n=>n.innerText);
  assert.doesNotMatch(await txt('#list'),/HIDDEN|YESTERDAY/);
  assert.equal((await p.$$('#list article')).length,2);
  await p.tap('#mode');await p.reload();assert.ok(await p.$('#list table'));
  await p.tap('#new');await p.select('#service','t1');
  await p.tap('[data-tab="1"]');assert.doesNotMatch(await txt('#items'),/Cháo/);
  await p.type('#search','trung');assert.equal((await p.$$('#items article')).length,1);
  await p.tap('#items [data-d="1"]');await p.tap('#items [data-d="1"]');
  assert.match(await txt(width<800?'#basket':'#side'),/40.000đ/);
  if(width<800)await p.tap('#basket');
  const area=width<800?'#detail':'#side';
  await p.tap(area+' [data-d="-1"]');await p.tap(area+' [data-pay]');
  assert.match(await txt('#detail'),/20.000đ/);
  await p.tap('[data-method=cash]');assert.match(await txt('#state'),/Chưa ghi/);
  await p.evaluate(()=>window.dispatchEvent(new Event('offline')));
  assert.ok(await p.$eval('#pay',b=>b.disabled));
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);await p.close();
  console.log('PASS POS preview mobile/touch',width);
 }
 if(process.argv[2])writeFileSync(process.argv[2],html);
}finally{await browser.close()}
