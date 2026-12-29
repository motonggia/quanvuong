import {invoiceNumber} from '../server/invoice-number.js';
import { getEnvironment } from '../server/db.js';
import { googleRpc } from '../server/google-data.js';
import { authenticatedUser,invoiceEnabled,viewInvoice,resendInvoice,notifyInvoiceSafely } from '../server/invoice-service.js';
import { buildInvoiceArtifacts } from '../server/invoice-render.js';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
export async function handleInvoice(request,{loadEnv=getEnvironment,render=buildInvoiceArtifacts,enabled=invoiceEnabled,resend=resendInvoice}={}){
 const url=new URL(request.url),id=url.searchParams.get('id'),format=url.searchParams.get('format')||'pdf';
 if(!['GET','POST'].includes(request.method))return json({error:'Phương thức không hợp lệ.'},405);
 if(!id||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return json({error:'Không tìm thấy hóa đơn.'},404);
 if(request.method==='POST'&&request.headers.get('origin')!==url.origin)return json({error:'Yêu cầu không hợp lệ.'},403);
 try{
  const env=await loadEnv();if(!env||!enabled())return json({error:'Hóa đơn chưa được kích hoạt.'},503);
  const user=await authenticatedUser(request,env.DB);if(!user)return json({error:'Vui lòng đăng nhập.'},401);
  const rpc=env.googleRpc||googleRpc;
  if(request.method==='POST'){
   if(user.role!=='admin')return json({error:'Không có quyền truy cập.'},403);
   if(url.searchParams.get('action')==='resend'){
    if(request.headers.get('x-qv-resend')!=='1')return json({error:'Thiếu xác nhận gửi lại.'},400);
    const invoice=await viewInvoice(rpc,id,user);
    if(!invoice)return json({error:'Không tìm thấy hóa đơn.'},404);
    const only=url.searchParams.get('target');
    if(only!==null&&only!=='zalo')return json({error:'Kênh không hợp lệ.'},400);
    return json(await resend(invoice,{render,only}));
   }
   return json(await notifyInvoiceSafely(id,{rpc}));
  }
  if(!['pdf','png'].includes(format))return json({error:'Định dạng không hợp lệ.'},400);
  const invoice=await viewInvoice(rpc,id,user);if(!invoice)return json({error:'Không tìm thấy hóa đơn.'},404);
  const files=await render(invoice,{formats:[format]});
  const headers={'content-type':format==='pdf'?'application/pdf':'image/png','cache-control':'private, no-store','x-content-type-options':'nosniff','content-disposition':(url.searchParams.get('download')==='1'?'attachment':'inline')+'; filename="'+invoiceNumber(invoice.code)+'.'+format+'"','referrer-policy':'no-referrer'};
  return new Response(files[format],{headers});
 }catch{console.warn('QV_INVOICE_REQUEST_FAILED');return json({error:'Chưa tạo được hóa đơn. Vui lòng thử lại.'},503)}
}
export async function GET(request){return handleInvoice(request)}
export async function POST(request){return handleInvoice(request)}
