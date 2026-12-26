import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { pbkdf2Sync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import worker from '../worker/index.js';
const db=new DatabaseSync(':memory:');db.exec(readFileSync('drizzle/0000_accounts.sql','utf8'));
const DB={prepare(sql){return {bind(...v){return {run:async()=>db.prepare(sql).run(...v),first:async()=>db.prepare(sql).get(...v)}},run:async()=>db.prepare(sql).run()}},async batch(s){db.exec('BEGIN');try{for(const i of s)await i.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};
const env={DB,HNT_SEED_SALT:'test-salt',HNT_PEPPER:'local-test-pepper'};const password='local-test-password';env.HNT_SEED_HASH=pbkdf2Sync(password+env.HNT_PEPPER,env.HNT_SEED_SALT,100000,32,'sha256').toString('hex');
const origin='https://test.invalid';
const get=(path,cookie)=>worker.fetch(new Request(origin+path,{headers:cookie?{cookie}:{}}),env);
const post=(path,body,cookie)=>worker.fetch(new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded',...(cookie?{cookie}:{})},body:new URLSearchParams(body)}),env);
let r=await get('/');assert.equal(r.status,200);assert.equal(r.headers.get('referrer-policy'),'same-origin');assert.match(await r.text(),/Tên tài khoản/);assert.equal(db.prepare('SELECT count(*) n FROM accounts').get().n,1);
for(const badOrigin of ['null','https://untrusted.invalid',undefined]){
 const headers={'content-type':'application/x-www-form-urlencoded'};
 if(badOrigin!==undefined)headers.origin=badOrigin;
 const rejected=await worker.fetch(new Request(origin+'/login',{method:'POST',headers,body:new URLSearchParams({username:'motonggia',password})}),env);
 assert.equal(rejected.status,403);
}
r=await post('/login',{username:'motonggia',password:'wrong'});assert.equal(r.status,401);
r=await post('/login',{username:'motonggia',password});assert.equal(r.status,303);const c=r.headers.get('set-cookie').split(';')[0];
r=await get('/',c);assert.match(await r.text(),/QUẢN LÝ TÀI KHOẢN/);
r=await get('/password');assert.equal(r.status,303);r=await post('/password',{old:password,next:'new-local-test-pass',confirm:'new-local-test-pass'},c);assert.equal(r.status,303);
r=await get('/',c);assert.match(await r.text(),/Tên tài khoản/);
r=await post('/login',{username:'motonggia',password});assert.equal(r.status,401);
r=await post('/login',{username:'motonggia',password:'new-local-test-pass'});assert.equal(r.status,303);
r=await post('/logout',{},r.headers.get('set-cookie').split(';')[0]);assert.equal(r.status,303);
assert.equal(db.prepare('SELECT count(*) n FROM sessions').get().n,0);
console.log('PASS: form referrer policy, cross-origin rejection, bootstrap, login, authentication, change password, session revocation, logout.');
