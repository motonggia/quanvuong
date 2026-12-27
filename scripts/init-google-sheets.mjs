import { pathToFileURL } from 'node:url';
import { getSpreadsheet, sheetsRequest } from '../server/google-sheets.js';

// Schema v1: row 1 is a stable machine-readable Vietnamese header.
// This initializer only creates missing tabs. No existing cell is overwritten.
export const TAB_SCHEMA = Object.freeze({
  BANG_GIA: ['Mã sản phẩm','Tên sản phẩm','Đơn vị','Đơn giá (VND)','Mở bán','Cập nhật lúc'],
  KHO_THANH_PHAM: ['Mã sản phẩm','Tên sản phẩm','Đơn vị','Tồn đầu','Tồn hiện tại','Cập nhật lúc'],
  NHAP_KHO: ['Mã phiếu nhập','Thời gian','Mã sản phẩm','Số lượng','Đơn vị','Người nhập','Ghi chú'],
  NHAT_KY_KHO: ['Mã giao dịch','Thời gian','Mã chứng từ','Mã sản phẩm','Loại giao dịch','Số lượng thay đổi','Tồn sau giao dịch','Ghi chú'],
  KHACH_HANG: ['Mã khách hàng','Tên khách hàng','Số điện thoại','Địa chỉ','Trạng thái','Cập nhật lúc'],
  DON_HANG: ['Mã đơn hàng','Thời gian đặt','Ngày đặt','Mã khách hàng','Tổng tiền (VND)','Trạng thái','Ghi chú','Mã yêu cầu chống trùng'],
  CHI_TIET_DON_HANG: ['Mã đơn hàng','Mã sản phẩm','Tên sản phẩm','Đơn vị','Số lượng','Đơn giá (VND)','Thành tiền (VND)'],
  HOA_DON_NGAY: ['Mã phiếu','Ngày','Mã khách hàng','Số đơn','Tổng tiền (VND)','Trạng thái PDF','Trạng thái Excel','Cập nhật lúc'],
  TELEGRAM: ['Mã thông báo','Mã đơn hàng','Loại thông báo','Trạng thái','Số lần thử','Tạo lúc','Gửi lúc','Lỗi gần nhất'],
  CAU_HINH: ['Khóa cấu hình','Giá trị','Mô tả','Cập nhật lúc']
});
const rangeFor = (name, len) => "'" + name + "'!A1:" + String.fromCharCode(64+len) + "1";
const headersPath = (names) => '/values:batchGet?' + names.map(name=>'ranges='+encodeURIComponent(rangeFor(name,TAB_SCHEMA[name].length))).join('&');
function assertHeaders(names, response) {
  if ((response.valueRanges || []).length !== names.length) throw new Error('HEADER_READ_INCOMPLETE');
  names.forEach((name,i)=>{
    const actual = response.valueRanges[i].values?.[0] || [];
    if (JSON.stringify(actual)!==JSON.stringify(TAB_SCHEMA[name])) throw new Error('HEADER_CONFLICT_'+name);
  });
}
export async function initializeSheets({get=getSpreadsheet,request=sheetsRequest}={}) {
  const before=await get();
  if (before.properties?.title!=='QUAN_VUONG_DATABASE') throw new Error('WRONG_SPREADSHEET');
  const properties=(before.sheets||[]).map(s=>s.properties);
  const existing=new Set(properties.map(p=>p.title));
  const usedIds=new Set(properties.map(p=>p.sheetId));
  const all=Object.keys(TAB_SCHEMA);
  const present=all.filter(n=>existing.has(n));
  const missing=all.filter(n=>!existing.has(n));
  if(present.length) assertHeaders(present,await request(headersPath(present)));
  const ops=[];
  let nextId=810000;
  for (const name of missing) {
    while(usedIds.has(nextId)) nextId++;
    const sheetId=nextId++;
    usedIds.add(sheetId);
    const headers=TAB_SCHEMA[name];
    const red={red:0.843,green:0.098,blue:0.125};
    ops.push({addSheet:{properties:{sheetId,title:name,gridProperties:{rowCount:1000,columnCount:Math.max(12,headers.length),frozenRowCount:1},tabColorStyle:{rgbColor:red}}}});
    ops.push({updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},rows:[{values:headers.map(label=>({userEnteredValue:{stringValue:label},userEnteredFormat:{backgroundColor:red,textFormat:{fontFamily:'Arial',fontSize:10,bold:true,foregroundColor:{red:1,green:1,blue:1}},verticalAlignment:'MIDDLE',wrapStrategy:'WRAP'}}))}],fields:'userEnteredValue,userEnteredFormat'}});
    ops.push({updateDimensionProperties:{range:{sheetId,dimension:'ROWS',startIndex:0,endIndex:1},properties:{pixelSize:40},fields:'pixelSize'}});
    for(let i=0;i<headers.length;i++) ops.push({updateDimensionProperties:{range:{sheetId,dimension:'COLUMNS',startIndex:i,endIndex:i+1},properties:{pixelSize:Math.min(240,Math.max(115,headers[i].length*8+25))},fields:'pixelSize'}});
  }
  if(ops.length) await request(':batchUpdate',{method:'POST',body:JSON.stringify({requests:ops})});
  const after=await get();
  if(after.spreadsheetId!==before.spreadsheetId) throw new Error('SPREADSHEET_CHANGED');
  const names=(after.sheets||[]).map(s=>s.properties.title);
  if([...existing,...all].some(n=>!names.includes(n))) throw new Error('TAB_VERIFY_FAILED');
  assertHeaders(all,await request(headersPath(all)));
  return {created:missing,verified:all,preserved:properties.map(p=>p.title),total:names.length};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  // Never use production credentials in preview builds.
  if(process.env.VERCEL_ENV!=='production') console.log('QV_SHEETS_INIT: SKIPPED_NON_PRODUCTION');
  else try {
    const result=await initializeSheets();
    console.log('QV_SHEETS_INIT: VERIFIED '+JSON.stringify(result));
  }catch(error){
    const message=String(error?.message||'');
    const safe=/^(WRONG_SPREADSHEET|SPREADSHEET_CHANGED|TAB_VERIFY_FAILED|HEADER_READ_INCOMPLETE|HEADER_CONFLICT_[A-Z_]+|Missing Google credentials|Missing Google Sheets ID|Google authentication failed: \d{3}|Google Sheets API failed: \d{3})$/.test(message);
    console.error('QV_SHEETS_INIT: FAILED '+(safe?message:'UNKNOWN'));
    process.exitCode=1;
  }
}
