import {sendZaloText} from '../server/zalo.js';
import {publicEncrypt,createHash,timingSafeEqual} from 'node:crypto';
const json=(status,code=200)=>Response.json({status},{status:code,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
function equal(a,b){if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)}
// Temporary, authenticated pairing receiver. Never store message content or sender info.
export async function handleZaloPair(req,{env=process.env,now=Date.now(),log=console.log,send=sendZaloText}={}){
 if(req.method!=='POST')return json('method_not_allowed',405);
 if(env.QV_ZALO_PAIR_WEBHOOK!=='true'||!Number.isFinite(Number(env.QV_ZALO_PAIR_UNTIL))||now>Number(env.QV_ZALO_PAIR_UNTIL))return json('inactive',404);
 if(!/^[a-f0-9]{64}$/.test(env.QV_ZALO_PAIR_SECRET||'')||!equal(req.headers.get('x-bot-api-secret-token'),env.QV_ZALO_PAIR_SECRET))return json('unauthorized',401);
 if(Number(req.headers.get('content-length')||0)>65536)return json('invalid',413);
 let p;try{const raw=await req.text();if(Buffer.byteLength(raw)>65536)return json('invalid',413);p=JSON.parse(raw)}catch{return json('invalid',400)}
 const m=p?.message,challenge=env.QV_ZALO_GROUP_CHALLENGE;
 if(/^QV-CONNECT-[A-F0-9]{12}$/.test(challenge||'')&&p?.event_name==='message.text.received'&&m?.from&&m.from.is_bot!==true&&String(m.chat?.chat_type).toUpperCase()==='GROUP'&&/^zgr-[A-Za-z0-9_-]{4,100}$/.test(m.chat?.id||'')&&typeof m.text==='string'&&m.text.replace(/[\u200B-\u200D\uFEFF]/g,'').split(/\s+/).includes(challenge)){
  log('QV_ZALO_PAIR_GROUP '+m.chat.id);
  const state=await send('✅ QUÁN VUÔNG đã nhận mã kết nối nhóm. Đang chờ kiểm thử hóa đơn.',{env:{ZALO_BOT_TOKEN:env.ZALO_BOT_TOKEN,ZALO_REPORT_CHAT_ID:m.chat.id,QV_ZALO_ENABLED:'true'}});
  log('QV_ZALO_ACK '+state);
 }else if(p?.event_name==='message.text.received'){
  log('QV_ZALO_PAIR_UNMATCHED_TEXT');
 }
 return json('ok');
}
export async function POST(req){
 const until=1798492973000;
 if(process.env.VERCEL_ENV!=='production'||Date.now()>until)return json('inactive',404);
 const secret=process.env.QV_ZALO_PAIR_SECRET;
 if(!secret||!equal(req.headers.get('x-bot-api-secret-token'),secret))return json('unauthorized',401);
 if(Number(req.headers.get('content-length')||0)>65536)return json('invalid',413);
 let data;
 try{const raw=await req.text();if(Buffer.byteLength(raw)>65536)return json('invalid',413);data=JSON.parse(raw)}catch{return json('invalid',400)}
 const msg=data?.message;
 if(data?.event_name==='message.text.received'&&msg?.from&&msg.from.is_bot!==true&&String(msg.chat?.chat_type).toUpperCase()==='GROUP'&&/^zgr-[A-Za-z0-9_-]{4,100}$/.test(msg.chat?.id||'')&&typeof msg.text==='string'&&msg.text.split(/\s+/).some(w=>createHash('sha256').update(w).digest('hex')==='15b1293739e6b07aed747ab7df4e4c99ac628d007e4e987979eb9ed719b1dd41')){
  const encrypted=publicEncrypt({key:`-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxqlwjB8kAoHZFZ6gc6ob
5hLaIhXzl1WwrRdmIk5YyHToh5XDTnxbciS+jsI+eV8OTN9R2aXTCXJ97cMotN4n
yqNjfRYciPdXxzXhMzgTArhpOmkC/HIqSmxIOYIXjhD/q90MXFUoe/YL2NOnNz18
46XAGk0N9mIba018EIElrDMHBcu/4KIeqHpCVFL4vgIk/CqSDtpTJA6+YzB/0+Xl
rFaiApcv8XA6bX4Bwgwgy6UNZVysCnE/4A6vZGm0+r/sCil2O28LATu99ALQMEBo
pxx3iZ6WPTEirmRYI2U9Wcb7D5sFlr6/qzuJ8tKajOu7vd13BoNMQMqVOZ1a+aR8
/QIDAQAB
-----END PUBLIC KEY-----
`,oaepHash:'sha256'},Buffer.from(msg.chat.id));
  console.log('QV_SAVE_GROUP '+encrypted.toString('base64url'));
 }
 return json('ok');
}
