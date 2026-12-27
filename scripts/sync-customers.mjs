import { getEnvironment } from '../server/db.js';
import { syncCustomersSafely } from '../server/customer-sync.js';
if(process.env.VERCEL_ENV!=='production')console.log('QV_CUSTOMER_INIT: SKIPPED_NON_PRODUCTION');
else {
 try {
  const env=await getEnvironment();
  if(!env)throw Error('ENV_UNAVAILABLE');
  const result=await syncCustomersSafely(env);
  if(result.status!=='ok')throw Error('SYNC_PENDING');
  console.log('QV_CUSTOMER_INIT: VERIFIED '+JSON.stringify({customers:result.customers,updated:result.changed,verified:result.verified}));
 }catch{
  console.error('QV_CUSTOMER_INIT: FAILED');
  process.exitCode=1;
 }
}
