import assert from 'node:assert/strict';
import {handleTelegram} from '../api/telegram.js';
const env={QV_FINANCE11:'true',TELEGRAM_BOT_USERNAME:'TestBot',TELEGRAM_BOT_TOKEN:'33:test',TELEGRAM_WEBHOOK_SECRET:'s'.repeat(40),TELEGRAM_MANAGER_CHAT_ID:'101',TELEGRAM_GROUP_CHAT_ID:'-202'};
async function run(text,id=101,chat={type:'supergroup',id:-202}){
 const sent=[];
 const request=new Request('https://test.invalid',{method:'POST',headers:{'x-telegram-bot-api-secret-token':env.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify({message:{chat,from:{id,is_bot:false},text}})});
 const r=await handleTelegram(request,{env,send:async(method,p)=>{assert.equal(method,'sendMessage');assert.equal(p.chat_id,'101');sent.push(p);return {message_id:2,reply_markup:p.reply_markup}},rpc:async()=>assert.fail('no database access')});
 assert.equal(r.status,200);assert.ok(sent.length<=1);return sent[0];
}
assert.equal(await run('/menu',102),undefined);
assert.equal(await run('/menu',101,{type:'group',id:-203}),undefined);
assert.equal(await run('/menu@AnotherBot'),undefined);
const p=await run('/menu@TestBot');
assert.ok(p,'owner receives a private message from group menu');
assert.deepEqual(p,await run('/menu',101,{type:'group',id:-202}));
assert.deepEqual(p,await run('/help',101,{type:'private',id:101}));
const rows=p.reply_markup.inline_keyboard;
assert.deepEqual(rows.map(row=>row.length),[2,2,2,2,2,2,2,2,2,2,1,2,1,2]);
assert.equal(new Set(rows.flat().map(b=>b.callback_data)).size,26);
assert.deepEqual(rows.slice(8,11).flat().map(b=>b.text),['Cảnh báo','Quỹ tiền','Quyết toán','Cấu hình tài chính','Sổ quỹ']);
console.log('PASS group owner menu to private only, 26 distinct buttons, member, group and bot isolation');
