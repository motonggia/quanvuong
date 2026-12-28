import {timingSafeEqual} from 'node:crypto';
const json=(status,code=200)=>Response.json({status},{status:code,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
function equal(a,b){if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)}
// Temporary, authenticated pairing receiver. Never store message content or sender info.
export async function handleZaloPair(req,{env=process.env,now=Date.now(),log=console.log}={}){
 if(req.method!=='POST')return json('method_not_allowed',405);
 if(env.QV_ZALO_PAIR_WEBHOOK!=='true'||!Number.isFinite(Number(env.QV_ZALO_PAIR_UNTIL))||now>Number(env.QV_ZALO_PAIR_UNTIL))return json('inactive',404);
 if(!/^[a-f0-9]{64}$/.test(env.QV_ZALO_PAIR_SECRET||'')||!equal(req.headers.get('x-bot-api-secret-token'),env.QV_ZALO_PAIR_SECRET))return json('unauthorized',401);
 if(Number(req.headers.get('content-length')||0)>65536)return json('invalid',413);
 let p;try{const raw=await req.text();if(Buffer.byteLength(raw)>65536)return json('invalid',413);p=JSON.parse(raw)}catch{return json('invalid',400)}
 const m=p?.message,challenge=env.QV_ZALO_GROUP_CHALLENGE;
 if(/^QV-CONNECT-[A-F0-9]{12}$/.test(challenge||'')&&p?.event_name==='message.text.received'&&m?.from?.is_bot===false&&String(m.chat?.chat_type).toUpperCase()==='GROUP'&&/^zgr-[A-Za-z0-9_-]{4,100}$/.test(m.chat?.id||'')&&typeof m.text==='string'&&m.text.split(/\s+/).includes(challenge)){
  log('QV_ZALO_PAIR_GROUP '+m.chat.id);
 }
 return json('ok');
}
export async function POST(req){return handleZaloPair(req)}
