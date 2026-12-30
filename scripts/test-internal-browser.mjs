import {finance11} from '../server/f11/service.js';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {financeUI} from '../server/finance-ui.js';
import {view} from '../server/f11/service.js';
const dash=JSON.parse(readFileSync('server/portal.js','utf8').split('const DASH=')[1].split(';\n')[0]);
const browser=await puppeteer.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:true});
try{
 const p=await browser.newPage(),errors=[];
 const db={branches:[{id:'A',name:'Test',active:true}],journal:['a','b'].map((id,i)=>({branch:'A',id,name:id,kind:'bank',type:'fund',opening:i?0:500})),ledger:{sales:[],events:[]},categories:[],revision:2};
 const rpc=async x=>{
  if(x.op==='f11_read')return structuredClone(db);
  assert.equal(x.revision,db.revision++);
  db.journal.push(x.event);return {id:x.event.id};
 };
 const html=dash.replace('__FINANCE_UI__',()=>financeUI).replace('__QV_USER__',JSON.stringify({username:'test',role:'admin'}));
 p.on('pageerror',err=>errors.push(err.message));
 p.on('dialog',dialog=>dialog.accept());
 await p.setRequestInterception(true);
 p.on('request',async r=>{
  if(r.isNavigationRequest())return r.respond({contentType:'text/html',body:html});
  const q=new URL(r.url()).searchParams,write=r.method()==='POST';
  const data=q.get('action')==='finance11'?await finance11(rpc,{id:'web:test',owner:true},'portal',write?JSON.parse(r.postData()):Object.fromEntries(q),write):[];
  return r.respond({contentType:'application/json',body:JSON.stringify(data)});
 });
 await p.goto('https://test.invalid');
 await p.evaluate(()=>center11());
 const step=async(label,values=[])=>{
  await p.waitForFunction(name=>[...document.querySelectorAll('details')].find(d=>d.textContent.startsWith('Chuyển tiền nội bộ'))?.querySelectorAll('button')?.values().some(b=>b.textContent===name),{timeout:3000},label);
  await p.evaluate((label,values)=>{
   const box=[...document.querySelectorAll('details')].find(d=>d.textContent.startsWith('Chuyển tiền nội bộ'));
   if(label==='Lưu cấu hình')box.querySelectorAll('select').forEach((s,i)=>s.value=values[i]);
   if(label==='Xem trước')box.querySelector('input[type=number]').value=values[0];
   [...box.querySelectorAll('button')].find(b=>b.textContent===label).click();
  },label,values);
 };
 await step('Lưu cấu hình',['a','b']);
 await step('Xem trước',[510]);
 await step('Xác nhận');
 await step('Xác nhận lần hai');
 await step('Đã nhận đủ');
 await p.waitForFunction(()=>document.body.textContent.includes('🟢 Đã đối soát'),{timeout:3000});
 assert.deepEqual(errors,[]);
 assert.deepEqual(db.journal.slice(2).map(r=>r.op),['setup','draft','warning','posted','reconciled']);
 assert.deepEqual(view(db,{owner:true},{branch:'A'},Date.now()).funds.map(f=>f.balance),[-10,510]);
 console.log('PASS isolated portal configuration, overdraft, second confirmation and reconciliation');
}finally{await browser.close()}
