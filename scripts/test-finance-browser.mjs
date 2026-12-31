import {render} from '../server/reports/templates.js';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {financeUI} from '../server/finance-ui.js';
import {view} from '../server/f11/service.js';
import {financeView} from '../server/finance.js';
const dash=JSON.parse(readFileSync('server/portal.js','utf8').split('const DASH=')[1].split(';\n')[0]);
const browser=await puppeteer.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:true});
try{
for(const role of ['customer','admin']){
 const p=await browser.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.setRequestInterception(true);
 const html=dash.replace('__FINANCE_UI__',()=>role==='admin'?financeUI:'').replace('__QV_USER__',JSON.stringify({username:'test',role}));
 const fake={branches:[{id:'A',active:true,name:'Test'}],ledger:{sales:[],events:[]},journal:[],categories:[]};
 const data={catalog:{products:[{sku:'P1',name:'Test',price:1000,unit:'kg'}],profile:{name:'Test',phone:'0900000000',address:'Test'},enabled:true,invoiceEnabled:true},vouchers:[{label:'Don 01',id:'test',ref:'REF',kind:'order',size:1024,at:'2026-12-30T00:00:00+07:00'}],finance11:view(fake,{owner:true},{branch:'A'},Date.now()),finance:financeView({sales:[{id:'D1',amount:5000,paid:0,day:'2026-12-29',customer:'KH'}],events:[],bills:[]}),master:{data:{suppliers:[],items:[{active:true,kind:'product',sku:'P1',name:'Món',batchMode:true}]}},audit:[{id:'DEMO',after:'NEW'}],operations:{text:'Tình trạng gửi thử'}};
 p.on('request',r=>r.respond(r.isNavigationRequest()?{contentType:'text/html',body:html}:{contentType:'application/json',body:JSON.stringify(new URL(r.url()).searchParams.has("reportCode")?{text:render("BC14",{},0)}:data[new URL(r.url()).searchParams.get('action')]||[])}));
 await p.goto('https://test.invalid');
 assert.deepEqual(errors,[]);
 if(role==='admin'){
 await p.evaluate(()=>financePage());
 const body=await p.evaluate(()=>document.body.innerText);
 assert.ok(body.includes(process.env.QV_FINANCE11==='true'?'Trung tâm tài chính':'Công nợ khách hàng'),body.slice(-200));
 assert.ok(body.includes('Xem trước sản xuất'));
 if(process.env.QV_FINANCE11==='true'){
  assert.ok(body.includes('Chứng từ'));
  await p.evaluate(()=>voucherPage());
  assert.match(await p.evaluate(()=>document.body.innerText),/Don 01/);
  assert.ok(await p.evaluate(()=>document.querySelector('#app a[download]').href.includes('download=1')));
  await p.evaluate(()=>{const q=document.querySelector('#app input');q.value='missing';q.oninput()});
  assert.ok(!(await p.evaluate(()=>document.body.innerText)).includes('Don 01'));
  await p.evaluate(()=>center11());
  await p.evaluate(()=>{
   const panel=[...document.querySelectorAll('details')].find(d=>d.textContent.includes('Báo cáo V1.1 · toàn hệ thống'));
   panel.open=true;
   if(panel.querySelectorAll('option').length!==15)throw Error('Missing report');
   panel.querySelector('button').click();
  });
  await p.waitForFunction(()=>[...document.querySelectorAll('pre')].some(x=>x.textContent.includes('■ 05 | PHÂN TÍCH AI ■\n⚪ Chưa xác định\n\nQUANVUONG.ONLINE')),{timeout:3000});
  assert.equal(await p.evaluate(()=>document.querySelectorAll('#app details:last-child tbody tr').length),78);
  assert.match(await p.evaluate(()=>document.body.innerText),/Cần cấu hình/);
 }
 await p.evaluate(()=>auditPage());
 assert.ok((await p.evaluate(()=>document.body.innerText)).includes('Tình trạng gửi thử'));
 await p.waitForSelector('input[placeholder*="Tìm người"]');
 }else {
  assert(!html.includes('function financePage'));
  await p.setViewport({width:375,height:812,isMobile:true});
  await p.waitForSelector('input[type=date]',{timeout:4000});
  const chosen=await p.evaluate(()=>{
   const click=t=>[...document.querySelectorAll('button')].find(b=>b.textContent.startsWith(t)).click();
   click('Ngày kia');click('10:00');click('+');
   return [document.querySelector('input[type=date]').value,document.querySelector('input[type=time]').value];
  });
  assert.equal(chosen[1],'10:00');
  const posted=p.waitForRequest(r=>r.url().includes('action=place'),{timeout:4000});
  await p.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='ĐẶT HÀNG'&&b.classList.contains('block')).click());
  const body=JSON.parse((await posted).postData());
  assert.equal(body.delivery.day,chosen[0]);
  assert.equal(body.requestId.slice(0,8),chosen[0].replaceAll('-',''));
 }
 assert.deepEqual(errors,[]);
}
console.log('PASS browser dashboard customer, finance and audit');
}finally{await browser.close()}
