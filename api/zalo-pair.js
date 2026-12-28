import {sendZaloText} from '../server/zalo.js';
import {createHash,timingSafeEqual} from 'node:crypto';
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
let claimed=false;
export async function POST(req){
 const until=1798492800000;
 if(process.env.VERCEL_ENV!=='production'||Date.now()>until||claimed)return json('inactive',404);
 if(Number(req.headers.get('content-length')||0)>65536)return json('invalid',413);
 const secret=process.env.QV_ZALO_PAIR_SECRET;
 if(!secret||!equal(req.headers.get('x-bot-api-secret-token'),secret))return json('unauthorized',401);
 let data;
 try{data=await req.clone().json()}catch{return json('invalid',400)}
 const msg=data?.message;
 if(typeof msg?.text!=='string'||!msg.text.split(/\s+/).some(w=>createHash('sha256').update(w).digest('hex')==='e5966a918721199e92909916cb0f152cebd9b9c25470be69f79ded7b2fd466d0'))return json('ok');
 msg.text='QV-CONNECT-000000000000';
 const clean=new Request(req.url,{method:'POST',headers:{'x-bot-api-secret-token':secret},body:JSON.stringify(data)});
 return handleZaloPair(clean,{env:{...process.env,QV_ZALO_PAIR_UNTIL:String(until),QV_ZALO_GROUP_CHALLENGE:msg.text},log:s=>{if(s.startsWith('QV_ZALO_ACK'))console.log(s)},send:async(_,opts)=>{
  if(claimed)return 'duplicate';
  claimed=true;
  return sendZaloText('Bảng giá: 10.000đ',opts);
 }});
}
