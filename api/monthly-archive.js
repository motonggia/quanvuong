import {maintenance} from '../server/maintenance.js';
import { timingSafeEqual } from 'node:crypto';
// Sheets backups remain independent of PostgreSQL login availability.
import {runGoogleArchive,googleRpc} from '../server/google-data.js';
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
export function validCronAuth(received,secret){
 if(!secret)return false;const expected=Buffer.from('Bearer '+secret),got=Buffer.from(received||'');return got.length===expected.length&&timingSafeEqual(got,expected);
}
export async function handleArchiveCron(request,loadEnv=()=>({googleRpc}),secret=process.env.CRON_SECRET){
 if(request.method!=='GET')return json({error:'Method not allowed'},405);
 if(!validCronAuth(request.headers.get('authorization'),secret))return json({error:'Unauthorized'},401);
 try{
  const env=await loadEnv();if(!env)throw Error('ENV');
  const rpc=env.googleRpc||googleRpc;
  if(new URL(request.url).searchParams.get('action')==='google-probe')return json(await rpc({op:'probe'}));
  const checked=await maintenance(rpc,env.telegramEnv||process.env,env.send).catch(()=>null);
  if(!checked?.verified)return json({status:'pending'},503);
  const result=await runGoogleArchive(new Date(),rpc);
  if(result.status!=='ok')return json({status:'pending'},503);
  return json(result);
 }catch{console.error('QV_MONTHLY_ARCHIVE_FAILED');return json({status:'failed'},503);}
}
export async function GET(request){return handleArchiveCron(request);}
