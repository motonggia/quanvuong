import {createHash} from 'node:crypto';
import before from './pre-switch.js';
import {route,incomePayment} from './income-switch.js';
import previous from './previous-orders.js';
const digest=id=>createHash('sha256').update(id).digest('hex');
export function invoiceEnv(id,env,ids=previous,prior=before){
 const c=route(env);
 if(c&&!id)return {...env,...incomePayment(c)};
 if(c&&id&&!ids.includes(digest(id))){
  if(!prior)throw Error('SWITCH_HISTORY_MISSING');
  if(!prior.includes(digest(id)))return {...env,...incomePayment(c)};
 }
 if(!id||!ids.includes(digest(id)))return env;
 if(!env.QV_PREVIOUS_PAYMENT_ACCOUNT)throw Error('PREVIOUS_ACCOUNT_MISSING');
 return {...env,QV_PAYMENT_ACCOUNT:env.QV_PREVIOUS_PAYMENT_ACCOUNT};
}
export function previousOrders(orders,cutoff){
 if(!Number.isSafeInteger(cutoff))throw Error('INVALID_SWITCH_TIME');
 return orders.filter(o=>{
  const at=Date.parse(o.date);
  if(!Number.isFinite(at))throw Error('INVALID_ORDER_TIME');
  return at<cutoff;
 }).map(o=>digest(o.id));
}

import collection from './mona-route.js';
export function collectionBank(id,bank,config=collection){
 if(!config||!id||bank.account!==config.primary||bank.bin!==config.bin||config.previous.includes(digest(id)))return bank;
 return {...bank,account:config.va,virtual:true};
}
export function collectionEnv(id,env){
 const payment=invoiceEnv(id,env);
 const bank=collectionBank(id,{account:payment.QV_PAYMENT_ACCOUNT,bin:payment.QV_PAYMENT_BANK_BIN});
 return bank.virtual?{...payment,QV_PAYMENT_ACCOUNT:bank.account,QV_VERIFIED_VA:bank.account}:payment;
}
export function matchesIncome(account,bank,config=collection){
 return account===bank.account||!!(config&&config.primary===bank.account&&config.bin===bank.bin&&config.va===account);
}
