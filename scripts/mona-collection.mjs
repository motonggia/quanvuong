import {spawnSync} from 'node:child_process';
import {createHash,createHmac} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {route,incomePayment} from '../server/income-switch.js';
import {createInvoicePayment} from '../server/invoice-payment.js';
import {previousOrders} from '../server/invoice-routing.js';
import {googleRpc,dataView} from '../server/google-data.js';
const endpoint='https://api.monapay.vn/api/v1/';
const url='https://quanvuong.online/api/mona-income';
function check(ok,reason){if(!ok)throw Error('MONA_'+reason)}
export async function discover(bank,api,onCredit){
 const accounts=await api('client/bank-accounts?page=1&limit=10');
 const rows=d=>[d,d?.data,d?.items,d?.bank_accounts,d?.virtual_accounts,d?.results,d?.records,d?.accounts,d?.list,d?.rows,d?.content].find(Array.isArray);
 const a=rows(accounts);
 check(a?.length===1&&String(a[0].account_number??a[0].bank_account_number)===bank.account,'ACCOUNT');
 const id=a[0].bank_account_id||a[0].id;
 check(/^[a-f0-9-]{36}$/i.test(id),'BANK_ID');
 const list=rows(await api('acb/'+id+'/virtual-account/retrieve?virtual_account_number=&page=1&limit=100'));
 check(list?.length>0&&list.length<100,'LIST');
 const candidates=await Promise.all(list.filter(v=>!v.is_sandbox&&!/^SBX/.test(v.virtual_account_number)).map(async v=>{
  const va=v.virtual_account_number,vid=v.virtual_account_id||v.id;
  check(/^[a-f0-9-]{36}$/i.test(vid),'VA_FORMAT');
  let n;
  try{n=await api('acb/'+vid+'/notification/details')}catch(e){if(e.message==='MONA_NOTIFY_400')return;throw e}
  check(n&&n.receive_noti_realtime!==false&&n.acb_notification?.receive_noti_realtime!==false,'NOT_REALTIME');
  check(typeof va==='string'&&/^[A-Z0-9]{6,22}$/.test(va),'VA_NUMBER');
  const data=rows(await api('acb/virtual-account/transactions?virtual_account_number='+va+'&page=1&limit=100'));
  check(data,'TX_FORMAT');
  const norm=x=>String(x??'').trim().toUpperCase();
  const base=t=>String(t.account_number)===bank.account;
  const linked=t=>[t.va_nbr,t.virtual_account_number,t.account_number].some(x=>String(x)===va)||
   (!!t.va_prefix_cd&&!!t.va_nbr&&t.va_prefix_cd+t.va_nbr===va);
  const success=t=>['SUCCESS','SUCCESSFUL','COMPLETED'].includes(norm(t.transaction_status));
  const incoming=t=>['CREDIT','C','CR'].includes(norm(t.debit_or_credit));
  const credits=data.filter(t=>incoming(t)&&success(t)&&Number(t.amount)>0&&!t.is_sandbox&&!t.is_dummy);
  const match=credits.some(t=>linked(t)&&(!t.account_number||base(t)||String(t.account_number)===va));
  if(!match&&data.length){
   const types=k=>[...new Set(data.map(t=>norm(t[k])).map(x=>/^[A-Z_]{1,20}$|^[0-9]{1,3}$/.test(x)?x:'OTHER'))].slice(0,4);
   console.log('QV_VA_SCHEMA',JSON.stringify({status:types('transaction_status'),direction:types('debit_or_credit'),base:data.some(base),linked:data.some(linked),amount:data.some(t=>t.amount>0),fields:Object.keys(data[0]).filter(x=>/^[a-z_]{1,35}$/.test(x)),notification:Object.keys(n).filter(x=>/^[a-z_]{1,35}$/.test(x))}));
  }
  console.log('QV_MONA_CREDIT_CHECK',JSON.stringify({history:data.length>0,credit:!!credits.length,match}));
  if(match){
   for(const t of credits.filter(linked))if(!t.account_number||base(t)||String(t.account_number)===va)onCredit?.(t,va);
   return va;
  }
 }));
 const found=candidates.filter(Boolean);
 check(found.length===1,'UNIQUE_CREDIT_'+found.length);
 return found[0];
}
export async function subscribe(api,key,request=fetch){
 const timestamp=String(Math.floor(Date.now()/1000)),body='{"type":"health"}';
 const sig=createHmac('sha256',key).update(timestamp+'.'+body).digest('hex');
 const r=await request(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),body,headers:{'Content-Type':'application/json','X-Mona-Timestamp':timestamp,'X-Mona-Signature':'sha256='+sig}});
 check(r.ok&&(await r.json()).status==='ignored','HEALTH_'+r.status);
 const read=async()=>{
  const hooks=await api('client-webhooks');
  check(Array.isArray(hooks),'HOOK_LIST');
  return hooks.filter(h=>h.webhook_url===url);
 };
 let hooks=await read();
 if(!hooks.length){
  await api('client-webhooks',{name:'QUAN VUONG ACB income',webhook_url:url,auth_type:'HMAC_SHA256',secret_key:key,payload_format:'application/json'});
  hooks=await read();
 }
 check(hooks.length===1&&hooks[0].auth_type==='HMAC_SHA256'&&hooks[0].is_active===true&&!hooks[0].virtual_account_id,'HOOK_VERIFY');
 console.log('QV_MONA_SIGNED_ENDPOINT_READY');
}
export async function prepare(env){
 if(env.VERCEL_ENV!=='production'||!env.QV_MONA_START)return;
 check((await googleRpc({op:'qr_capability'})).version===1,'KITCHEN_BRIDGE');
 const bank=route(env),key=env.QV_MONA_INCOME_KEY;
 check(bank&&key?.length>=32&&env.MONA_CLIENT_ID&&env.MONA_CLIENT_SECRET,'CONFIG');
 const auth=await fetch(endpoint+'oauth/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),body:new URLSearchParams({grant_type:'client_credentials',client_id:env.MONA_CLIENT_ID,client_secret:env.MONA_CLIENT_SECRET})});
 const j=auth.ok&&await auth.json(),token=j?.data?.access_token??j?.access_token;
 check(token,'AUTH');
 async function api(path,body){
  const op=path.includes('notification/')?'NOTIFY':path.includes('transactions')?'HISTORY':body?'REGISTER':'READ';
  const res=await fetch(endpoint+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+token,...(body?{'X-Client-Secret':env.MONA_CLIENT_SECRET,'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  check(res.ok,op+'_'+res.status);
  const result=await res.json();
  check(result.success!==false,op+'_REJECTED');
  return result.data;
 }
 const notice=env.QV_MONA_NOTICE?.startsWith('{')?JSON.parse(env.QV_MONA_NOTICE):null;
 const target=notice?.commit===env.VERCEL_GIT_COMMIT_SHA?notice?.message:null;
 const credits=[];
 const va=await discover(bank,api,t=>{if(target)credits.push(t)});
 return {bank,key,va,api,target,credits};
}
export function matchNotice(t,p){
 const compact=x=>String(x||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
 const ref=p.description.match(/\bGD\s+([A-Z0-9]{6,40})\b/i)?.[1];
 const memo=compact(t.transaction_content??t.description);
 const [time,date]=p.transfer_date.split(' ');
 const iso=date.split('/').reverse().join('-')+'T'+time;
 const stamp=String(t.transaction_date??t.transfer_date);
 const sameTime=stamp.replace(' ','T').startsWith(iso)||stamp===p.transfer_date||
  Date.parse(stamp)===Date.parse(iso+'+07:00');
 return Number(t.amount)===p.amount&&!!ref&&(memo===compact(p.description)||
  [t.transaction_code,t.attributes?.reference_number].some(x=>compact(x)===compact(ref))||
  memo.includes(compact(ref))||sameTime&&memo.includes(compact(p.description.split(' GD ')[0]).replace(/^QR/,'')));
}
export async function configure(env,prepared){
 if(!prepared)return;
 const {bank,key,va,api}=prepared;
 const previous=previousOrders(dataView(await googleRpc({op:'snapshot'})),Date.parse(env.QV_MONA_START));
 const config={primary:bank.account,bin:bank.bin,va,previous};
 await createInvoicePayment('QV20270101-001',1,incomePayment({...bank,account:va,virtual:true}));
 await writeFile(new URL('../server/mona-route.js',import.meta.url),'export default '+JSON.stringify(config)+';\n');
 const test=spawnSync(process.execPath,['scripts/test-invoice-payment.mjs','--collection'],{env:{...env,QV_EXPECT_VA:va},stdio:'ignore'});
 check(test.status===0,'RENDER');
 console.log('QV_MONA_VA_VERIFIED');
 await subscribe(api,key);
 if(prepared.target?.reconcile===true){
  console.log('QV_RECEIPT_RECOVERY',await recoverReceipt({...prepared.target,va},prepared.credits,bank,env));
 }else if(prepared.target){
  const p=prepared.target;
  const found=prepared.credits.filter(t=>matchNotice(t,p));
  check(found.length<=1,'AMBIGUOUS_NOTICE');
  const {notifyCredit}=await import('../server/mona-zalo.js');
  const ref=found[0]?.transaction_code||'forward-'+createHash('sha256').update(JSON.stringify(p)).digest('hex');
  const state=await notifyCredit({...p,transaction_code:ref},bank,{env,rpc:googleRpc,forwarded:!found.length});
  console.log('QV_MONA_NOTICE',found.length?'matched':'owner-forward',state);
 }
}

// Explicit owner-approved recovery of one legacy receipt. No stock or kitchen dispatch.
export async function recoverReceipt(target,credits,bank,env,rpc=googleRpc){
 const matches=credits.filter(t=>matchNotice(t,target));
 if(matches.length!==1||target.account_number!==target.va)return 'unverified';
 const tx=matches[0],ref=tx.transaction_code;
 if(!ref||!Number.isSafeInteger(target.amount))return 'unverified';
 const {settle,orderMemo}=await import('../server/mona-income.js');
 const {invoiceNumber}=await import('../server/invoice-number.js');
 const {project}=await import('../server/f11/ledger.js');
 const read=async()=>{
  const db=await rpc({op:'f11_read'});
  const sales=db.ledger.sales.filter(o=>o.code&&invoiceNumber(o.code).replaceAll(' ','')===orderMemo(target.description));
  if(sales.length!==1||sales[0].kitchen||sales[0].pos?.fundId!==bank.id||sales[0].amount!==target.amount)return null;
  const sale=sales[0];
  return project(db,sale.branch).obligations.find(o=>o.id===sale.id&&o.type==='sale');
 };
 const sale=await read();
 if(!sale)return 'review';
 if(sale.due===0)return 'already_paid';
 if(sale.due!==target.amount)return 'partial';
 const state=await settle({...target,type:'income',bank_name:'ACB',account_number:bank.account,transaction_code:ref},{env,rpc,now:Date.now()});
 return (await read())?.due===0?'verified_paid':state;
}
