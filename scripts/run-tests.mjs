import {spawnSync} from 'node:child_process';
const env={...process.env};delete env.QV_DATA_BACKEND;delete env.QV_ORDERS_ENABLED;
for(const name of ['test-portal','test-customer-sync','test-orders','test-monthly-excel','test-google-data','test-google-bridge']){
 const r=spawnSync(process.execPath,['scripts/'+name+'.mjs'],{stdio:'inherit',env});
 if(r.error||r.status!==0)process.exit(r.status||1);
}
const live=spawnSync(process.execPath,['scripts/verify-google-live.mjs'],{stdio:'inherit',env:process.env});process.exit(live.status??1);
