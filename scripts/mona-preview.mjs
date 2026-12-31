// Manual use only. Never trigger a simulation during deployment.
import {sandboxToken,simulate} from '../server/mona-sandbox.js';
import {Client} from 'pg';
const env=process.env;
try{
 if(process.argv.length===2){
  await sandboxToken(env);
  console.log('PASS MONA OAuth');
 }else{
  if(env.VERCEL_ENV!=='preview'||env.QV_MONA_SANDBOX!=='true'||!env.MONA_SBX_DATABASE_URL||
    env.MONA_SBX_WEBHOOK_SECRET?.length<32||!env.MONA_SBX_WEBHOOK_SECRET||process.argv[2]!=='--simulate'||!process.argv[3])throw Error();
  const client=new Client({connectionString:env.MONA_SBX_DATABASE_URL,connectionTimeoutMillis:3000});
  try{
   await client.connect();
   const {rows}=await client.query('SELECT code,amount FROM qv_mona_sbx.documents WHERE pending AND code=$1',[process.argv[3]]);
   if(rows.length!==1)throw Error();
   console.log('MONA sandbox',await simulate(env,rows[0]));
  }finally{await client.end()}
 }
}catch{console.error('MONA preview unavailable. Check configuration and sandbox document.');process.exitCode=1}
