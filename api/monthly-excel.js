import { createHash } from 'node:crypto';
import { getEnvironment } from '../server/db.js';
import { availableMonths,downloadMonth } from '../server/monthly-archive.js';
import {googleEnabled,downloadGoogleMonth,googleRpc} from '../server/google-data.js';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
export async function handleExcel(request,loadEnv=getEnvironment){
 if(request.method!=='GET')return json({error:'Phương thức không hợp lệ.'},405);
 const token=(request.headers.get('cookie')||'').match(/(?:^|;\s*)qv_session=([a-f0-9]{64})(?:;|$)/)?.[1];
 if(!token)return json({error:'Vui lòng đăng nhập.'},401);
 try{
  const env=await loadEnv();if(!env)return json({error:'Chưa kết nối được cơ sở dữ liệu.'},503);
  const user=await env.DB.prepare('SELECT a.username,a.role FROM sessions s JOIN accounts a ON a.username=s.username WHERE s.token_hash=? AND s.expires_at>? AND a.active=1').bind(createHash('sha256').update(token).digest('hex'),Date.now()).first();
  if(!user)return json({error:'Vui lòng đăng nhập.'},401);
  if(user.role!=='customer')return json({error:'Chức năng dành cho khách hàng.'},403);
  const url=new URL(request.url),month=url.searchParams.get('month'),now=new Date();
  if(url.searchParams.get('action')==='months')return json({months:availableMonths(now)});
  if(!month)return json({error:'Vui lòng chọn tháng.'},400);
  const bytes=(googleEnabled(env)?await downloadGoogleMonth(user.username,month,now,env.googleRpc||googleRpc):await downloadMonth(env.DB,user.username,month,now));
  if(!availableMonths(new Date()).includes(month))return json({error:'File tháng này đã hết thời hạn tải.'},410);
  return new Response(bytes,{status:200,headers:{'content-type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','content-disposition':'attachment; filename="QUAN_VUONG_'+month+'.xlsx"','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
 }catch(e){
  const codes={INVALID_MONTH:['Tháng không hợp lệ.',400],MONTH_EXPIRED:['File tháng này đã hết thời hạn tải hoặc chưa đến tháng.',410],NO_ORDERS:['Không có đơn hàng trong tháng đã chọn.',404],ARCHIVE_BUSY:['Hệ thống đang chốt file. Vui lòng thử lại.',503]};
  const m=String(e?.message||'');if(Object.hasOwn(codes,m)){const [error,status]=codes[m];return json({error},status)}
  console.error('QV_EXCEL_ERROR',String(e?.code||e?.name||'unknown').slice(0,40));return json({error:'Không thể xuất Excel. Vui lòng thử lại.'},503);
 }
}
export async function GET(request){return handleExcel(request);}
