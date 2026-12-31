import assert from 'node:assert/strict';
import {receipts,receiptButtons} from '../server/reports/receipts.js';
import {shareWire} from '../server/slip-jobs.js';
const now=Date.parse('2027-01-01T07:00:00Z'),old=now-86400000;
const actor='tg:123',p={actor,share29:true,id:'a'.repeat(32),at:old,branch:'b',unit:'Test',type:'wireRequest',kind:'PT',code:'PT-001',memo:'QV PT001',tail:'1234',accounts:[],plan:{amount:3000000,type:'capital',to:'dest',note:'Vốn'}};
const db={revision:0,journal:[p]};
const rpc=async req=>{
 if(req.op==='f11_read')return structuredClone(db);
 assert.equal(req.op,'f11_append');
 if(req.revision!==db.revision)throw Error('VERSION_CONFLICT');
 db.revision++;db.journal.push(req.event);
};
const env={TELEGRAM_MANAGER_CHAT_ID:'123',TELEGRAM_GROUP_CHAT_ID:'-123',TELEGRAM_BOT_TOKEN:'123:test',QV_ZALO_ENABLED:'true',ZALO_BOT_TOKEN:'fake-token-001',ZALO_REPORT_CHAT_ID:'zgr-fake',QV_RECEIVING_QR:JSON.stringify({fund:'dest',name:'Test',account:'000000001234',holder:'TEST USER',bin:'970415'})};
let tg=0,z=0,owner=0;
const captions=[];
const request=async(url,{body})=>{
 const dest=body.get('chat_id');
 captions.push([dest,body.get('caption')]);
 if(dest==='-123'&&++tg===1)return Response.json({ok:false},{status:429});
 if(dest==='zgr-fake')z++;
 if(dest==='123')owner++;
 return Response.json({ok:true,result:{message_id:'1'}});
};
const options={request,wait:async()=>{},render:async d=>{
 assert.equal(!!d.qr,!d.status.startsWith('Đã hủy'));
 assert(!JSON.stringify(d.entries).includes('TEST USER'));
 return Buffer.alloc(200);
}};
await Promise.all([1,2].map(()=>shareWire(rpc,env,p.id,options)));
assert.deepEqual([tg,z,owner],[2,1,0]);
const pending=receipts(db,now);
assert.match(pending.text,/🔴 PT-001/);
assert.equal(receiptButtons(pending.pending,actor)[0][0].callback_data,'wf:inspect:'+p.id);
assert.equal(receiptButtons(pending.pending,'tg:999').length,0);
const posted={...db,journal:[p,{at:now,id:'b',type:'capital',amount:3000000,wireId:p.id}]};
assert.match(receipts(posted,now).text,/Phiếu cũ chốt hôm nay · 1 phiếu · 3tr/);
assert.equal(receipts(posted,now).pending.length,0);
const v={actor,share29:true,type:'wireVoid',id:'c'.repeat(32),at:now,wireId:p.id};
db.journal.push(v);
await shareWire(rpc,env,v.id,options);
assert.deepEqual([tg,z,owner],[3,2,1]);
assert.equal(receipts(db,now).pending.length,0);
db.journal.push({at:now,type:'expense',id:'d',amount:5000},{at:now,type:'adjust',ref:'d',operation:'edit',newAmount:6500},{at:now,type:'transfer',amount:1000,id:'f'});
const result=receipts(db,now).text;
assert.match(result,/Thực chi hôm nay · 1 phiếu · 6,5k/);
assert.match(result,/Đã chuyển nội bộ hôm nay · 1 phiếu · 1k/);
assert.match(result,/Thực thu hôm nay · 0 phiếu · 0đ/);
console.log('PASS 29-31 dispatch claims, QR, cancellation, retries, carry-forward, corrections and owner controls');

assert.deepEqual(captions.filter(([,c])=>c.includes('Chuyển xong!')),[
 ['zgr-fake','Phiếu thu · PT-001 · Chờ chuyển khoản · Chưa ghi sổ\nChuyển xong! Gửi lại ảnh thành công!']
]);
console.log('PASS Zalo pending PT reminder isolated from Telegram and cancellation');
{
 const {wireImage}=await import('../server/f11/transfer-first.js');
 const {PNG}=await import('pngjs');
 const {default:decode}=await import('jsqr');
 const test={...p,memo:'QV PT3112268000001',memoOnly:true};
 const plain=await wireImage({env,rpc},test);
 const img=PNG.sync.read(Buffer.from(plain.qr.split(',')[1],'base64'));
 assert.equal(decode(img.data,img.width,img.height).data,test.memo);
 assert(!JSON.stringify(plain.entries).includes('TEST USER'));
 assert.equal((await wireImage({env,rpc},{...test,plan:{...test.plan,photo20:true}})).qr,undefined);
 console.log('PASS 32 explicit text QR overrides saved account, suppressed after proof');
}
