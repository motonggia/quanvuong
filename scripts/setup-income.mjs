import {finance11} from '../server/f11/service.js';
import {role} from '../server/f11/topup-core.js';
import {suffix} from '../server/f11/fund-labels.js';
import {project} from '../server/f11/ledger.js';
import {createInvoicePayment,paymentConfig} from '../server/invoice-payment.js';

export async function setupIncome(rpc,env){
 if(env.VERCEL_ENV!=='production'||!env.QV_INCOME_SETUP)return;
 const cfg=JSON.parse(env.QV_INCOME_SETUP);
 if(!cfg.commit||cfg.commit!==env.VERCEL_GIT_COMMIT_SHA)return;
 const bank=paymentConfig(env),dest=JSON.parse(env.QV_RECEIVING_QR);
 const requireMatch=ok=>{if(!ok)throw Error('INCOME_CONFIG_CONFLICT')};
 requireMatch(env.QV_FINANCE11==='true'&&env.QV_FINANCE11_OWNER&&cfg.id&&cfg.opening===0&&
  bank.account.endsWith(cfg.tail)&&bank.bin===cfg.bin&&dest.account!==bank.account);
 await createInvoicePayment('QV20260101-001',1,env);
 const read=()=>rpc({op:'f11_read'});
 const db=await read();
 const target=db.journal.find(f=>f.type==='fund'&&f.id===dest.fund);
 requireMatch(target&&role(target)==='CHI'&&suffix(target,env)===cfg.destination&&
  dest.account.endsWith(cfg.destination)&&db.branches.some(b=>b.active&&b.id===target.branch));
 const branch=target.branch;
 const sources=d=>d.journal.filter(f=>f.type==='fund'&&f.branch===branch&&role(f)==='THU');
 if(!sources(db).length){
  requireMatch(!db.journal.some(f=>f.id===cfg.id||f.type==='fund'&&suffix(f,env)===cfg.tail));
  await finance11(rpc,{id:'web:'+env.QV_FINANCE11_OWNER,owner:true},'portal',{
   type:'fund',id:cfg.id,branch,kind:'bank',name:bank.name+' – Tài khoản thu',
   last4:cfg.tail,opening:cfg.opening,revision:db.revision,confirmed:true
  },true);
 }
 const after=await read(),[f]=sources(after);
 requireMatch(sources(after).length===1&&f.id===cfg.id&&f.opening===0&&suffix(f,env)===cfg.tail);
 return ('QV_INCOME_VERIFIED paired=true qr=true opening=0 zeroBalance='+ (project(after,branch).funds.find(x=>x.id===f.id).balance===0));
}

import {route,incomePayment} from '../server/income-switch.js';
import {receivingConfig} from '../server/f11/transfer-first.js';
export async function switchIncome(rpc,env){
 const c=route(env);
 if(!c||env.VERCEL_ENV!=='production')return;
 const old=paymentConfig(env),dest=JSON.parse(env.QV_RECEIVING_QR);
 const check=v=>{if(!v)throw Error('SWITCH_CONFLICT')};
 check(env.QV_FINANCE11==='true'&&env.QV_FINANCE11_OWNER&&old.account.endsWith(c.oldTail)&&dest.account!==c.account&&c.commit);
 const tail=c.account.slice(-4);
 const qr=await createInvoicePayment('QV20260101-001',1,incomePayment(c));
 check(qr.account===c.account&&qr.bin===c.bin&&receivingConfig(env,c.id,tail)?.QV_PAYMENT_ACCOUNT===c.account);
 const read=()=>rpc({op:'f11_read'});
 let db=await read();
 const f=id=>db.journal.find(x=>x.id===id&&x.type==='fund');
 const source=f(c.oldId),to=f(dest.fund);
 check(source&&to&&source.branch===to.branch&&suffix(source,env)===c.oldTail&&role(source)==='THU'&&role(to)==='CHI'&&dest.account.endsWith(suffix(to,env))&&db.branches.some(b=>b.active&&b.id===source.branch));
 const branch=source.branch;
 check(!db.journal.some(x=>x.type==='fund'&&x.id!==c.id&&x.branch===branch&&(suffix(x,env)===tail||x.id!==source.id&&role(x)==='THU')));
 const name=c.name+' – Tài khoản thu';
 if(!f(c.id)){
  check(c.commit===env.VERCEL_GIT_COMMIT_SHA);
  await finance11(rpc,{id:'web:'+env.QV_FINANCE11_OWNER,owner:true},'portal',{
   type:'fund',id:c.id,branch,kind:'bank',name,last4:tail,opening:c.opening,revision:db.revision,confirmed:true
  },true);
  db=await read();
 }
 const created=f(c.id);
 check(created&&created.branch===branch&&created.name===name&&created.opening===0&&created.last4===tail&&Number.isSafeInteger(created.at));
 console.log('QV_SWITCH verified opening=0 qr=true');
 return created.at;
}
