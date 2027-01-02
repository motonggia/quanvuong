import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {invoiceNumber} from './invoice-number.js';
import {invoiceEnv,matchesIncome} from './invoice-routing.js';
import {route} from './income-switch.js';
import {project} from './f11/ledger.js';
import {finance11} from './f11/service.js';
import {googleRpc} from './google-data.js';

function validSignature(raw,headers,key,now){
 const t=headers.get('x-mona-timestamp'),sig=headers.get('x-mona-signature');
 if(!/^\d{10}$/.test(t)||Math.abs(now/1000-Number(t))>300||!/^sha256=[a-f0-9]{64}$/.test(sig))return false;
 return timingSafeEqual(createHmac('sha256',key).update(t+'.').update(raw).digest(),Buffer.from(sig.slice(7),'hex'));
}
function transferTime(value){
 const m=typeof value==='string'&&value.match(/^(\d\d:\d\d:\d\d) (\d\d)\/(\d\d)\/(\d{4})$/);
 if(!m)return NaN;
 const local=m[4]+'-'+m[3]+'-'+m[2]+'T'+m[1],at=Date.parse(local+'+07:00');
 return Number.isFinite(at)&&new Date(at+25200000).toISOString().slice(0,19)===local?at:NaN;
}
export async function settle(p,{env,rpc,now,eligible}){
 const c=route(env);
 if(!c||p?.type!=='income'||p.bank_name!=='ACB'||!matchesIncome(p.account_number,c))return 'ignored';
 const at=transferTime(p.transfer_date);
 if(!Number.isFinite(at)||at>now+60000||now-at>86400000||!Number.isSafeInteger(p.amount)||p.amount<=0||
  p.is_sandbox||p.is_dummy||typeof p.transaction_code!=='string'||!/^[a-z0-9._/-]{2,80}$/i.test(p.transaction_code)||/^(test|dummy|sandbox|sbx)/i.test(p.transaction_code))return 'review';
 const memo=typeof p.description==='string'?p.description.toUpperCase().replace(/[ \t]/g,''):'';
 if(!/^QV\d{9,22}$/.test(memo))return 'review';
 const bankRef=p.transaction_code.toUpperCase(),id=createHash('sha256').update('mona-acb:'+bankRef).digest('hex').slice(0,32);
 const db=await rpc({op:'f11_read'});
 const fund=db.journal.find(f=>f.id===c.id&&f.type==='fund'&&f.kind==='bank'&&f.last4===c.account.slice(-4));
 if(!fund||!(fund.at<=at))return 'review';
 const branch=fund.branch;
 const sales=db.ledger.sales.filter(o=>o.code&&invoiceNumber(o.code).replaceAll(' ','')===memo);
 if(sales.length!==1||!sales[0].branch)return 'review';
 const sale=sales[0];
 if(sale.branch!==branch&&(env.QV_MONA_SHARED_ACB!=='true'||!db.branches.some(b=>b.active&&b.id===sale.branch)))return 'review';
 const prior=db.journal.find(e=>e.id===id);
 if(prior)return prior.ref===sale.id&&prior.amount===p.amount&&prior.bankRef===bankRef?'duplicate':'review';
 if([...db.journal,...db.ledger.events].some(e=>e.bankRef===bankRef))return 'review';
 if(sale.pos?sale.pos.fundId!==c.id:!(eligible?eligible(sale):invoiceEnv(sale.id,env).QV_PAYMENT_ACCOUNT===c.account))return 'review';
 const o=project(db,sale.branch).obligations.find(v=>v.type==='sale'&&v.id===sale.id);
 const day=new Date(at+25200000).toISOString().slice(0,10);
 if(!o||o.due!==p.amount||!sale.day||day<sale.day||db.journal.some(e=>e.type==='close'&&e.day===day&&[branch,sale.branch].includes(e.branch)))return 'review';
 const input={type:'payment',id,branch,...(sale.branch!==branch?{saleBranch:sale.branch}:{}),to:fund.id,ref:o.id,amount:o.due,expected:o.due,bankRef,confirmed:true,revision:db.revision,note:'MONA Pay · '+invoiceNumber(sale.code)};
 const result=await finance11(rpc,{id:'bank:mona',owner:true},'bank',input,true,at);
 return result.duplicate?'duplicate':'posted';
}
export async function incomeHook(req,{env=process.env,rpc=googleRpc,now=Date.now(),eligible}={}){
 const key=env.QV_MONA_INCOME_KEY;
 if(env.VERCEL_ENV!=='production'||env.QV_FINANCE11!=='true'||!key||key.length<32)return new Response(null,{status:404});
 if(req.method!=='POST'||req.headers.get('content-type')?.split(';')[0]!=='application/json')return new Response(null,{status:400});
 const raw=Buffer.from(await req.arrayBuffer());
 if(raw.length>16384)return new Response(null,{status:413});
 if(!validSignature(raw,req.headers,key,now))return new Response(null,{status:401});
 try{
  const status=await settle(JSON.parse(raw.toString()),{env,rpc,now,eligible});
  console.log('QV_MONA_INCOME',status);
  return Response.json({success:true,status});
 }catch{console.warn('QV_MONA_INCOME_RETRY');return new Response(null,{status:503})}
}
