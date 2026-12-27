import { sheetsRequest } from './google-sheets.js';

export const CUSTOMER_HEADERS = Object.freeze(['Mã khách hàng','Tên khách hàng','Số điện thoại','Địa chỉ','Trạng thái','Cập nhật lúc']);
const TAB='KHACH_HANG';
const baseRange="'"+TAB+"'!A:F";
const readPath='/values/'+encodeURIComponent(baseRange)+'?valueRenderOption=UNFORMATTED_VALUE';
const normalize=r=>Array.from({length:6},(_,i)=>r?.[i]??'');
const equal=(a,b)=>JSON.stringify(normalize(a))===JSON.stringify(normalize(b));
const validPhone=/^0[0-9]{9}$/;
const accountCode=phone=>'KH-'+phone;
const allowedReasons=new Set(['HEADER_CONFLICT','DUPLICATE_CUSTOMER','INVALID_CUSTOMER','ROW_CONFLICT','VERIFY_FAILED','LOCK_UNAVAILABLE']);
function project(row){
 const phone=String(row.username||'');
 const at=new Date(row.updated_at);
 const active=Number(row.active);
 if(!validPhone.test(phone)||!Number.isFinite(+at)||![0,1].includes(active))throw Error('INVALID_CUSTOMER');
 const timestamp=new Date(+at+7*60*60*1000).toISOString().replace('Z','+07:00');
 return [accountCode(phone),String(row.display_name??''),phone,String(row.address??''),active===1?'Hoạt động':'Đã khóa',timestamp];
}
function indexRows(rows){
 const codes=new Map(),phones=new Map();
 for(let i=1;i<rows.length;i++){
  const [code,,phone]=normalize(rows[i]);
  if(code!==''){
   if(codes.has(String(code)))throw Error('DUPLICATE_CUSTOMER');
   codes.set(String(code),i);
  }
  if(phone!==''){
   // A phone accidentally stored as a number may have lost its leading zero.
   let p=String(phone);if(/^\d{9}$/.test(p))p='0'+p;
   if(phones.has(p))throw Error('DUPLICATE_CUSTOMER');
   phones.set(p,i);
  }
 }
 return {codes,phones};
}
async function read(request){
 const data=await request(readPath);
 const rows=data.values||[];
 if(!equal(rows[0],CUSTOMER_HEADERS))throw Error('HEADER_CONFLICT');
 return rows;
}

// Supabase is authoritative; only the six non-secret fields above are mirrored.
// Existing unrelated rows are preserved, and all writes use RAW to prevent formulas.
export async function syncCustomers(DB,{request=sheetsRequest}={}){
 if(typeof DB.withCustomerSyncLock!=='function')throw Error('LOCK_UNAVAILABLE');
 return DB.withCustomerSyncLock(async locked=>{
  const {rows:accounts}=await locked.prepare('SELECT username,display_name,address,active,updated_at FROM accounts WHERE role=? ORDER BY username').bind('customer').run();
  const desired=accounts.map(project);
  const before=await read(request);
  const {codes,phones}=indexRows(before);
  const data=[];
  let next=before.length;
  for(const row of desired){
   const code=row[0],phone=row[2],idRow=codes.get(code),phoneRow=phones.get(phone);
   // Never overwrite an unrelated/manual customer record or duplicate one.
   if((idRow!==undefined&&phoneRow!==undefined&&idRow!==phoneRow)||
      (idRow===undefined&&phoneRow!==undefined)||
      (idRow!==undefined&&String(before[idRow]?.[2]??'')!==phone))throw Error('ROW_CONFLICT');
   const index=idRow??next++;
   if(idRow===undefined||!equal(before[index],row)){
    data.push({range:"'"+TAB+"'!A"+(index+1)+":F"+(index+1),values:[row]});
   }
  }
  if(data.length)await request('/values:batchUpdate',{method:'POST',body:JSON.stringify({valueInputOption:'RAW',data})});
  const after=data.length?await read(request):before;
  const verified=indexRows(after);
  for(const row of desired)if(!equal(after[verified.codes.get(row[0])],row))throw Error('VERIFY_FAILED');
  return {status:'ok',customers:desired.length,changed:data.length,verified:desired.length};
 });
}

export async function syncCustomersSafely(env){
 try{
  const result=await (typeof env.syncCustomers==='function'?env.syncCustomers(env.DB):syncCustomers(env.DB));
  return result;
 }catch(error){
  // No query, rows, phone, address, password, tokens or credential content in logs.
  const m=String(error?.message||'');
  const code=allowedReasons.has(m)?m:/^Google (?:Sheets API|authentication) failed: \d{3}$/.test(m)?m.replace(/\D/g,''):'UNAVAILABLE';
  console.error('QV_CUSTOMER_SYNC_PENDING',code);
  return {status:'pending'};
 }
}
