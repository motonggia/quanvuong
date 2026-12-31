import {createHash} from 'node:crypto';
import previous from './previous-orders.js';
const digest=id=>createHash('sha256').update(id).digest('hex');
export function invoiceEnv(id,env,ids=previous){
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
