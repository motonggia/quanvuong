import {pos} from '../server/pos/live.js';
import {googleRpc} from '../server/google-data.js';
import {getEnvironment} from '../server/db.js';
import {readPos,reason} from '../server/pos/read.js';
export async function checkPos(env){
 let stage='database';
 try{
  const {DB}=await getEnvironment(env);
  const account=await readPos('session',()=>DB.prepare('SELECT username,role FROM accounts WHERE username=? AND active=1').bind(env.QV_FINANCE11_OWNER).first());
  if(account?.role!=='admin')throw Error('POS_OWNER');
  stage='render';
  const r=await pos(new Request('https://quanvuong.online/pos'),account,async p=>{
   if(!['master','f11_read','pos_menu'].includes(p.op))throw Error('POS_READ_ONLY');
   stage=p.op;
   const data=await googleRpc(p);
   stage='render';
   return data;
  },null,env);
  if(r.status!==200||!(await r.text()).includes('TẠO ĐƠN BÁN HÀNG'))throw Error('POS_RENDER_'+r.status);
  console.log('QV_POS_LIVE_READ_OK');
 }catch(e){console.error('QV_POS_CHECK_FAILED',stage,reason(e));process.exit(1)}
}
