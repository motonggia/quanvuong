import {createHmac,timingSafeEqual,randomUUID} from 'node:crypto';
import {invoiceNumber} from './invoice-number.js';
import {money} from './reports/format.js';

const api='https://api.monapay.vn/api/v1/';
const validAmount=n=>Number.isSafeInteger(n)&&n>0&&n<=1e9;
const sbx=v=>typeof v==='string'&&/^SBX[A-Z0-9]{1,47}$/.test(v);
function guard(env){
 if(env.VERCEL_ENV!=='preview'||env.QV_MONA_SANDBOX!=='true')throw Error('SANDBOX_DISABLED');
}
export function expectedMemo(code){
 if(/^PT-\d{6}-8\d{6,}$/.test(code))return 'QV '+code.replaceAll('-','');
 return invoiceNumber(code);
}
export async function sandboxToken(env,request=fetch){
 guard(env);
 const {MONA_CLIENT_ID:client_id,MONA_CLIENT_SECRET:client_secret}=env;
 if(!client_id||!client_secret)throw Error('NO_MONA_KEY');
 const res=await request(api+'oauth/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
 body:new URLSearchParams({grant_type:'client_credentials',client_id,client_secret})});
 const payload=res.ok&&await res.json();
 const token=payload?.data?.access_token??payload?.access_token;
 if(!token||typeof token!=='string')throw Error('MONA_AUTH_FAILED');
 return token;
}
// Never pass an actual account number. Only the dedicated SBX VA is accepted.
export async function simulate(env,{code,amount},request=fetch){
 guard(env);
 const va=env.MONA_SBX_VA;
 if(!sbx(va)||!validAmount(amount))throw Error('INVALID_TEST');
 const body={virtual_account_number:va,description:expectedMemo(code),amount,transaction_code:'SANDBOX-QV-'+randomUUID()};
 const token=await sandboxToken(env,request);
 const res=await request(api+'sandbox/transactions',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
 headers:{Authorization:'Bearer '+token,'X-Client-Secret':env.MONA_CLIENT_SECRET,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=res.ok&&(await res.json()).data;
 if(data?.is_sandbox!==true||data.account_number!==va||data.transaction_code!==body.transaction_code||data.amount!==amount)throw Error('INVALID_SANDBOX_RESULT');
 return data.transaction_code;
}
export function verify(raw,headers,env,now=Date.now()){
 guard(env);
 const ts=headers.get('x-mona-timestamp'),sig=headers.get('x-mona-signature'),secret=env.MONA_SBX_WEBHOOK_SECRET;
 if(!secret||secret.length<32||!/^\d{10}$/.test(ts)||Math.abs(Math.floor(now/1000)-Number(ts))>300||!/^sha256=[0-9a-f]{64}$/.test(sig))throw Error('UNAUTHORIZED');
 const expected=createHmac('sha256',secret).update(ts+'.').update(raw).digest();
 if(!timingSafeEqual(expected,Buffer.from(sig.slice(7),'hex')))throw Error('UNAUTHORIZED');
 const p=JSON.parse(raw.toString('utf8'));
 if(!sbx(env.MONA_SBX_VA)||p.account_number!==env.MONA_SBX_VA||p.type!=='income'||p.is_sandbox===false||
 typeof p.transaction_code!=='string'||!/^SANDBOX-QV-[\w-]{1,80}$/.test(p.transaction_code)||!validAmount(p.amount)||
 typeof p.description!=='string'||!p.description.trim()||p.description.length>255)throw Error('INVALID_TEST');
 return p;
}
export function reconcile(p,docs){
 const normalize=v=>v.toUpperCase().replace(/[ \t]+/g,'').trim();
 const hits=docs.filter(d=>d.pending&&normalize(expectedMemo(d.code))===normalize(p.description));
 if(hits.length!==1)return {status:'unmatched'};
 const {amount,code}=hits[0];
 if(p.amount!==amount)return {status:'mismatch',code};
 return {status:'awaiting_owner',code,text:['■ MONA PAY · THỬ NGHIỆM ■',code,money(amount),'Chờ chủ quán duyệt · Chưa ghi sổ','QUANVUONG.ONLINE'].join('\n')};
}
export async function handleSandbox(req,env,store){
 if(env.VERCEL_ENV!=='preview'||env.QV_MONA_SANDBOX!=='true')return new Response(null,{status:404});
 if(req.method!=='POST'||req.headers.get('content-type')?.split(';')[0]!=='application/json')return new Response(null,{status:400});
 let p;
 try{
  const raw=Buffer.from(await req.arrayBuffer());
  if(raw.length>16384)return new Response(null,{status:413});
  p=verify(raw,req.headers,env);
 }catch(e){return new Response(null,{status:e.message==='UNAUTHORIZED'?401:400})}
 try{
  const result=await store(p,reconcile);
  return Response.json({success:true,status:result});
 }catch{return new Response(null,{status:503})}
}

// Read-only credential check. No sandbox transaction or webhook registration.
export async function verifyPreviewClient(env,request=fetch){
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!=='codex/receipts-v1')return 'SKIP';
 if(!env.MONA_CLIENT_ID&&!env.MONA_CLIENT_SECRET)return 'NO_KEYS';
 const token=await sandboxToken({...env,QV_MONA_SANDBOX:'true'},request);
 const res=await request(api+'client/me',{method:'GET',redirect:'error',signal:AbortSignal.timeout(8000),
  headers:{Authorization:'Bearer '+token}});
 const payload=res.ok&&await res.json();
 if(payload?.success===false||!payload?.data?.id)throw Error('CLIENT_CHECK_FAILED');
 if(request===fetch)console.log('QV_MONA_READ',JSON.stringify(await inspectMona(token,request,env.QV_INCOME_CANDIDATE&&JSON.parse(env.QV_INCOME_CANDIDATE))));
 return 'VERIFIED';
}

// Preview diagnostics expose only aggregate counts, never account identifiers or URLs.
export async function inspectMona(token,request=fetch,candidate){
 async function read(path){
  const res=await request(api+path,{method:'GET',redirect:'error',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+token}});
  if(!res.ok)throw Error('HTTP_'+res.status);
  const body=await res.json();
  if(body.success===false)throw Error('API');
  return body.data;
 }
 async function list(path){
  const d=await read(path);
  const rows=[d,d?.items,d?.data,d?.results,d?.records,d?.bank_accounts,d?.virtual_accounts,d?.accounts,d?.list,d?.rows,d?.content].find(Array.isArray);
  if(!rows)throw Error('FORMAT');
  return rows;
 }
 const result={};
 const fail=e=>/^HTTP_\d{3}$|^FORMAT$|^API$/.test(e.message)?e.message:'UNKNOWN';
 try{
  const accounts=await list('client/bank-accounts?page=1&limit=10');
  result.accounts=accounts.length;
  if(candidate){
   const matched=accounts.filter(a=>String(a.account_number??a.bank_account_number)===candidate.account);
   result.matches=matched.length;
   const holder=matched[0]?.account_name??matched[0]?.account_holder;
   result.holder=holder?String(holder).trim().toUpperCase()===candidate.holder:'unknown';
   const {createInvoicePayment}=await import('./invoice-payment.js');
   await createInvoicePayment('QV20260101-001',1,{QV_PAYMENT_ACCOUNT:candidate.account,QV_PAYMENT_BANK_BIN:candidate.bin,QV_PAYMENT_BANK_NAME:candidate.name,QV_PAYMENT_ACCOUNT_NAME:candidate.holder});
   result.qr=true;
  }
  let count=0,active=0;
  for(const a of accounts){
   const id=a.bank_account_id||a.id;
   if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))throw Error('FORMAT');
   const rows=await list('acb/'+id+'/virtual-account/retrieve?virtual_account_number=&page=1&limit=100');
   const real=rows.filter(v=>typeof v.virtual_account_number==='string'&&v.virtual_account_number&&!v.virtual_account_number.startsWith('SBX')&&v.is_sandbox!==true);
   if(candidate&&String(a.account_number??a.bank_account_number)===candidate.account){
    result.linkedVA=real.length;
    result.notifications=await Promise.all(real.slice(0,6).map(async v=>{
     const id=v.virtual_account_id||v.id;
     if(!/^[a-f0-9-]{36}$/i.test(id))return 'NO_ID';
     try{
      const data=await read('acb/'+id+'/notification/details');
      const n=data?.acb_notification??data?.notification??data;
      const flag=n?.receive_noti_realtime;
      return flag===true?'REALTIME':flag===false?'DAILY':n?'UNKNOWN':'NONE';
     }catch(e){return fail(e)}
    }));
   }
   count+=real.length;
   active+=real.filter(v=>v.is_active===true||v.status==='ACTIVE').length;
  }
  result.acbVA=count;result.activeFlag=active;
 }catch(e){result.acbError=fail(e)}
 try{
  const hooks=await list('client-webhooks');
  result.hooks=hooks.length;
  result.enabled=hooks.filter(h=>h.is_active===true).length;
  result.global=hooks.filter(h=>h.is_active!==false&&!h.virtual_account_id).length;
 }catch(e){result.hookError=fail(e)}
 if(candidate){
  try{
   const configs=await list('telegram-configs');
   result.telegram={total:configs.length,active:configs.filter(c=>c.is_active===true).length,
    scoped:configs.filter(c=>!!c.virtual_account_id).length,
    allActive:configs.filter(c=>!c.virtual_account_id&&c.is_active===true).length};
  }catch(e){result.telegramError=fail(e)}
 }
 return result;
}
