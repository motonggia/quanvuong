import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { pbkdf2Sync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { handle } from '../api/portal.js';
import { databaseAdapter } from '../server/db.js';
import { CUSTOMER_HEADERS,syncCustomers } from '../server/customer-sync.js';

const db=new DatabaseSync(':memory:');
db.exec(readFileSync('backend-reference/drizzle/0000_accounts.sql','utf8'));
db.exec("ALTER TABLE accounts ADD COLUMN display_name TEXT NOT NULL DEFAULT ''; ALTER TABLE accounts ADD COLUMN address TEXT NOT NULL DEFAULT '';");
const DB={
 prepare(sql){return {bind(...v){return {
 run:async()=>/^\s*SELECT/i.test(sql)?{rows:db.prepare(sql).all(...v)}:{rowCount:Number(db.prepare(sql).run(...v).changes)},
 first:async()=>db.prepare(sql).get(...v)??null
 }}}},
 async batch(s){db.exec('BEGIN');try{for(const q of s)await q.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}},
 async withCustomerSyncLock(task){return task(this)}
};
const sheet=[Array.from(CUSTOMER_HEADERS),['MANUAL','Manual row','0999999999','manual','note','']];
let writeCount=0,fail=false;
const request=async(path,opt)=>{
 if(fail)throw Error('Google Sheets API failed: 503');
 if(path.startsWith('/values/'))return {values:structuredClone(sheet)};
 assert.equal(path,'/values:batchUpdate');const body=JSON.parse(opt.body);assert.equal(body.valueInputOption,'RAW');
 for(const row of body.data){let idx=Number(row.range.match(/!A(\d+):/)[1])-1;sheet[idx]=row.values[0];}
 writeCount++;return {};
};
const env={DB,HNT_SEED_SALT:'test-salt',HNT_PEPPER:'test-pepper',syncCustomers:DB=>syncCustomers(DB,{request})};
const password='mock-admin-password';
env.HNT_SEED_HASH=pbkdf2Sync(password+env.HNT_PEPPER,env.HNT_SEED_SALT,100000,32,'sha256').toString('hex');
const domain='https://local.invalid';
const get=(p,cookie)=>handle(new Request(domain+p,{headers:cookie?{cookie}:{}}),()=>env);
const post=(p,body,cookie,origin=domain)=>handle(new Request(domain+p,{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded',...(cookie?{cookie}:{})},body:new URLSearchParams(body)}),()=>env);
let r=await post('/api/tai-khoan',{action:'sync'});assert.equal(r.status,403);assert.equal(writeCount,0);
r=await post('/dang-nhap',{username:'motonggia',password});assert.equal(r.status,303);const admin=r.headers.get('set-cookie').split(';')[0];
r=await post('/api/tai-khoan',{action:'sync'},admin);assert.equal((await r.json()).sheetSync.verified,0);assert.equal(writeCount,0);
const customer={phone:'0900000001',name:'=literal name',address:'Test address',password:'mock-customer-password'};
r=await post('/api/tai-khoan',customer,admin);assert.equal(r.status,201);assert.equal((await r.json()).sheetSync.verified,1);
assert.equal(sheet.length,3);assert.deepEqual(sheet[2].slice(0,5),['KH-0900000001','=literal name','0900000001','Test address','Hoạt động']);
assert(!JSON.stringify(sheet).includes(customer.password));assert(!JSON.stringify(sheet).includes('motonggia'));assert.equal(sheet[1][0],'MANUAL');
r=await post('/api/tai-khoan',customer,admin);assert.equal(r.status,409);assert.equal(sheet.length,3);
r=await post('/dang-nhap',{username:customer.phone,password:customer.password});assert.equal(r.status,303);const cust=r.headers.get('set-cookie').split(';')[0];
r=await get('/api/tai-khoan',cust);assert.equal(r.status,403);
r=await post('/api/tai-khoan',{action:'sync'},cust);assert.equal(r.status,403);
r=await post('/api/tai-khoan',{action:'lock',phone:customer.phone},admin);assert.equal((await r.json()).sheetSync.status,'ok');assert.equal(sheet[2][4],'Đã khóa');
r=await get('/quan-tri',cust);assert.match(await r.text(),/Tài khoản quản trị/);
r=await post('/api/tai-khoan',{action:'unlock',phone:customer.phone},admin);assert.equal((await r.json()).sheetSync.status,'ok');assert.equal(sheet[2][4],'Hoạt động');
r=await post('/api/tai-khoan',{action:'update_profile',phone:customer.phone,name:'New name',address:'New address'},admin);assert.equal((await r.json()).sheetSync.status,'ok');assert.equal(sheet[2][1],'New name');assert.equal(sheet[2][3],'New address');
r=await post('/api/tai-khoan',{action:'reset_password',phone:customer.phone,password:'new-mock-password'},admin);assert.equal((await r.json()).sheetSync.status,'ok');assert(!JSON.stringify(sheet).includes('new-mock-password'));
let w=writeCount;r=await post('/api/tai-khoan',{action:'sync'},admin);assert.equal((await r.json()).sheetSync.changed,0);assert.equal(writeCount,w);
fail=true;r=await post('/api/tai-khoan',{action:'update_profile',phone:customer.phone,name:'Pending name',address:'Pending address'},admin);assert.equal(r.status,200);assert.equal((await r.json()).sheetSync.status,'pending');assert.equal(db.prepare('SELECT display_name FROM accounts WHERE username=?').get(customer.phone).display_name,'Pending name');assert.equal(sheet[2][1],'New name');
fail=false;r=await post('/api/tai-khoan',{action:'sync'},admin);assert.equal((await r.json()).sheetSync.status,'ok');assert.equal(sheet[2][1],'Pending name');
sheet.push(['OTHER','Duplicate','0900000001','','','']);w=writeCount;r=await post('/api/tai-khoan',{action:'sync'},admin);assert.equal((await r.json()).sheetSync.status,'pending');assert.equal(writeCount,w);sheet.pop();
r=await post('/api/tai-khoan',{action:'sync'},admin,'https://foreign.invalid');assert.equal(r.status,403);
r=await get('/quan-tri',admin);const html=await r.text();assert.match(html,/ĐỒNG BỘ LẠI/);for(const js of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(js[1]);
const calls=[];let released=0;const c={query:async(q)=>{calls.push(q);return {rows:q.includes('pg_try_advisory')?[{acquired:true}]:[]}},release:()=>released++};const pg=databaseAdapter({connect:async()=>c});
assert.deepEqual(await pg.withCustomerSyncLock(async()=>({status:'ok'})),{status:'ok'});assert.equal(released,1);assert.deepEqual(calls,['BEGIN','SELECT pg_try_advisory_xact_lock($1) AS acquired','COMMIT']);
console.log('PASS: customer create/duplicate/lock/unlock/edit/reset, no secrets/admin in Sheets, retry after failure, no duplicate rows, admin and origin restrictions, locking and browser script syntax.');
