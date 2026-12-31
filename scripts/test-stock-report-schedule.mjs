import assert from 'node:assert/strict';
import fs from 'node:fs';
import {handleStockReportSchedule} from '../api/stock-report.js';
const cfg=JSON.parse(fs.readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
assert.equal(cfg.schedules['qv-stock'].schedule,'*/30 * * * *');
assert.equal(cfg.schedules["qv-finance11"].schedule,"*/30 * * * *");
assert.ok(cfg.crons.some(c=>c.path==='/api/monthly-archive'));
const env={CRON_SECRET:'s'.repeat(32),TELEGRAM_MANAGER_CHAT_ID:'123',TELEGRAM_GROUP_CHAT_ID:'-1000',TELEGRAM_BOT_TOKEN:'test-only'};
const stock=[{sku:'QV08',name:'Hành phi',unit:'kg',warehouse:'KHO_THANH_PHAM',current:8}];
const calls=[],sent=[],claims=new Map();
let loads=0,fail='';
const rpc=async p=>{
 if(p.op==='schedule')return {slots:['06:00','14:00','22:00'],targets:['manager','group','zalo']};
 if(p.op==='f11_read')return {branches:[{id:'S',active:true},{id:'K',active:true}],ledger:{sales:[]},journal:[{type:'wireRequest',actor:'tg:123',id:'a'.repeat(32),code:'PT-TEST',kind:'PT',plan:{amount:1000,note:'Test'},at:Date.parse('2026-12-27T12:00:00Z')},{type:'policyDraft',branch:'S',kitchen:'K'}]};
 if(p.op==='stock'){loads++;return {rows:[[[]],[[]],[[]],[[],['QV08','Hành phi','kg',8,8]],[[]]]}}
 calls.push(p);const s=claims.get(p.slot)||{};
 if(p.op==='stock_report_claim'){
  const targets=(p.targets||['manager','group']).filter(t=>!s[t]||s[t]==='retry');for(const t of targets)s[t]='claimed';claims.set(p.slot,s);return {targets};
 }
 if(p.op==='stock_report_finish'){Object.assign(s,p.states);return {recorded:true};}
 throw Error('unexpected mutation');
};
const opts={env,loadStock:async()=>{loads++;return stock},send:async(m,p)=>{assert.equal(m,'sendMessage');sent.push(p);if(fail&&p.chat_id==='-1000')throw Error(fail);return {message_id:2};},rpc};
const req=(name='qv-stock',at='2026-12-27T23:00:00Z',secret=env.CRON_SECRET,method='GET')=>new Request('https://quanvuong.online/api/stock-report',{method,headers:{authorization:'Bearer '+secret,'ce-vssschedulename':name,'ce-vssscheduledat':at}});
const call=(request,now='2026-12-27T23:10:00Z')=>handleStockReportSchedule(request,{...opts,now:new Date(now)});
assert.equal((await call(req(undefined,undefined,'wrong'))).status,401);
assert.equal((await call(req(undefined,undefined,undefined,'POST'))).status,405);
for(const bad of [req('bad'),req('qv-stock','2026-12-27T23:01:00Z')]){
 assert.equal((await(await call(bad)).json()).status,'skipped');
}
assert.equal((await(await call(req(),'2026-12-28T01:00:00Z')).json()).status,'skipped');assert.equal(loads,0);assert.equal(calls.length,0);
assert.deepEqual(await(await call(req())).json(),{status:'ok',delivered:2,failed:0});
assert.deepEqual(sent.map(x=>x.chat_id).sort(),['-1000','123']);
for(const p of sent){assert.match(p.text,/28\/12\/2026 \| 06:10/);assert.match(p.text,/ĐẦU NGÀY/);assert.equal(p.parse_mode,undefined);assert.equal(p.reply_markup.inline_keyboard[0][0].callback_data,'nk:menu');}
for(const p of sent){
 assert.match(p.text,/PHIẾU ĐANG TREO/);assert.match(p.text,/PT-TEST/);
 assert.equal(p.reply_markup.inline_keyboard.flat().some(b=>b.callback_data.startsWith('wf:inspect:')),p.chat_id==='123');
}
assert.equal(calls[0].slot,'20261228-06');assert.equal((await(await call(req())).json()).status,'duplicate');assert.equal(sent.length,2);
fail='TELEGRAM_HTTP_429';
const afternoon=req('qv-stock','2026-12-28T07:00:00Z');
assert.equal((await call(afternoon,'2026-12-28T07:08:00Z')).status,503);
fail='';
assert.equal((await(await call(afternoon,'2026-12-28T07:09:00Z')).json()).delivered,1);assert.equal(sent.at(-1).chat_id,'-1000');
assert.equal((await(await call(afternoon,'2026-12-28T07:10:00Z')).json()).status,'duplicate');
fail='TELEGRAM_CONNECTION_ERROR';
const evening=req('qv-stock','2026-12-28T15:00:00Z');
assert.equal((await(await call(evening,'2026-12-28T15:10:00Z')).json()).status,'partial_or_failed');
assert.equal((await(await call(evening,'2026-12-28T15:11:00Z')).json()).status,'duplicate');
console.log('PASS Scheduled Telegram stock: Vietnam schedule/time, both recipients, report button, authenticated slot only, duplicate and per-recipient retry guards; no inventory mutations.');

const zEnv={...env,QV_ZALO_ENABLED:'true',ZALO_BOT_TOKEN:'1234:fake-zalo-token',ZALO_REPORT_CHAT_ID:'zgr-test-report'};
let zCalls=0;
const zReq=req('qv-stock','2026-12-28T23:00:00Z');
const runZ=()=>handleStockReportSchedule(zReq.clone(),{...opts,env:zEnv,now:new Date('2026-12-28T23:10:00Z'),sendZalo:async(text,{env})=>{
 assert.equal(env.ZALO_REPORT_CHAT_ID,'zgr-test-report');assert.match(text,/ĐẦU NGÀY/);assert(!text.includes('<b>'));zCalls++;return zCalls===1?'retry':'sent';
}});
fail='';
assert.equal((await(await runZ()).json()).delivered,3);assert.equal((await(await runZ()).json()).status,'duplicate');assert.equal(zCalls,2);
console.log('PASS Zalo scheduled stock: plain-text report, 3 recipients, retry only Zalo, no duplicate Telegram messages.');
const empty=await handleStockReportSchedule(req('qv-stock','2026-12-29T23:00:00Z'),{...opts,now:new Date('2026-12-29T23:05:00Z'),rpc:p=>p.op==='stock'?Promise.reject(Error('unavailable')):rpc(p),send:()=>assert.fail('empty schedule')});
assert.equal(empty.status,503);
for(const hour of ['06','14','22']){
 const at=new Date('2026-12-31T'+hour+':00:00+07:00');
 const start=sent.length,notifications=[];
 const run=()=>handleStockReportSchedule(req('qv-stock',at.toISOString()),{
  ...opts,env:{...zEnv,QV_ZALO_ENABLED:"false",QV_ZALO_STOCK_ENABLED:"true"},now:at,sendZalo:async(text,{env})=>{
   notifications.push(env.ZALO_REPORT_CHAT_ID);
   assert.ok(text.startsWith('QUÁN VUÔNG | '+({'06':'ĐẦU NGÀY','14':'GIỮA NGÀY','22':'CUỐI NGÀY'})[hour]));
   assert.equal(text,sent[start].text);assert.equal(text,sent[start+1].text);
   assert.ok(text.endsWith('QUANVUONG.ONLINE'));
   if(hour==='06')assert.match(text,/Bếp trung tâm: 1/);
   else assert.match(text,/Doanh thu \(1 điểm\): 0đ/);
   return 'sent';
  }
 });
 assert.equal((await(await run()).json()).delivered,3);
 assert.equal((await(await run()).json()).status,'duplicate');
 assert.deepEqual(notifications,['zgr-test-report']);
 assert.deepEqual(sent.slice(start).map(p=>p.chat_id).sort(),['-1000','123']);
}
console.log('PASS 06/14/22 Vietnam, same Zalo group, Telegram owner + group, no replay');

const at07=new Date('2027-01-01T06:00:00+07:00');
const notices=[],before07=sent.length;
let attempts07=0;
const simultaneous=async()=> (await handleStockReportSchedule(req('qv-stock',at07.toISOString()),{
 ...opts,env:zEnv,now:at07,sendZalo:async()=>{attempts07++;throw Error('timeout')},
 alert:async(label,state)=>notices.push([label,state])
})).json();
const results07=await Promise.all([simultaneous(),simultaneous()]);
assert.equal(results07.filter(x=>x.status==='duplicate').length,1);
assert.equal((await simultaneous()).status,'duplicate');
assert.equal(attempts07,1);
assert.deepEqual(notices,[['BC01 06:00','unknown']]);
assert.deepEqual(sent.slice(before07).map(p=>p.chat_id).sort(),['-1000','123']);
assert.deepEqual(claims.get('20270101-06'),{manager:'sent',group:'sent',zalo:'unknown'});
console.log('PASS concurrent year boundary, Zalo timeout alerts once, no blind retries');
