import { pathToFileURL } from 'node:url';
import { getSpreadsheet, sheetsRequest } from '../server/google-sheets.js';
import { TAB_SCHEMA } from './init-google-sheets.mjs';

export const PRODUCTS = [
 ['QV01','Xôi chín (gạo nếp cái)','kg',26000],
 ['QV02','Thịt kho (miếng 50g chín)','miếng',13000],
 ['QV03','Trứng ốp','quả',4000],
 ['QV04','Trứng kho','quả',4000],
 ['QV05','Nước thịt (túi 1kg)','kg',18000],
 ['QV06','Chả lợn','kg',115000],
 ['QV07','Ruốc','kg',250000],
 ['QV08','Hành phi','kg',135000],
 ['QV09','Xúc xích','kg',94000]
];
const RAW = [['NL01','Trứng sống','quả'],['NL02','Hành khô','kg'],['QV07','Ruốc','kg']];
const RAW_TAB='KHO_NGUYEN_LIEU';
const names=['BANG_GIA','KHO_THANH_PHAM',RAW_TAB];
const rowHeaders={BANG_GIA:TAB_SCHEMA.BANG_GIA,KHO_THANH_PHAM:TAB_SCHEMA.KHO_THANH_PHAM,[RAW_TAB]:['Mã nguyên liệu','Tên nguyên liệu','Đơn vị','Tồn đầu','Tồn hiện tại','Cập nhật lúc']};
const red={red:0.843,green:0.098,blue:0.125};
function validate(snapshot){
 if(!snapshot||typeof snapshot.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.date)||!snapshot.finished||!snapshot.raw)throw Error('INVALID_SNAPSHOT');
 const date=new Date(snapshot.date+'T00:00:00Z');if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==snapshot.date)throw Error('INVALID_SNAPSHOT');
 for(const id of ['QV01','QV02','QV03','QV04','QV05','QV06'])if(!Number.isFinite(snapshot.finished[id])||snapshot.finished[id]<0)throw Error('INVALID_SNAPSHOT');
 for(const id of ['NL01','NL02','QV07'])if(!Number.isFinite(snapshot.raw[id])||snapshot.raw[id]<0)throw Error('INVALID_SNAPSHOT');
 if(Object.keys(snapshot.finished).sort().join(',')!=='QV01,QV02,QV03,QV04,QV05,QV06'||Object.keys(snapshot.raw).sort().join(',')!=='NL01,NL02,QV07')throw Error('INVALID_SNAPSHOT');
 if(!['QV02','QV03','QV04'].every(i=>Number.isInteger(snapshot.finished[i]))||!Number.isInteger(snapshot.raw.NL01))throw Error('INVALID_SNAPSHOT');
}
function buildRows(s){
 validate(s);
 const stockRow=([code,name,unit],qty)=>[code,name,unit,qty??'',qty??'',s.date];
 return {
  BANG_GIA:PRODUCTS.map(p=>[...p,true,s.date]),
  KHO_THANH_PHAM:PRODUCTS.filter(p=>p[0]!=='QV07').map(p=>stockRow(p,s.finished[p[0]])),
  [RAW_TAB]:RAW.map(p=>stockRow(p,s.raw[p[0]]))
 };
}
const query=(n)=>'/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&'+n.map(name=>'ranges='+encodeURIComponent("'"+name+"'!A:F")).join('&');
const normalize=row=>Array.from({length:6},(_,i)=>row?.[i]??'');
function identical(a,b){return JSON.stringify(a.map(normalize))===JSON.stringify(b.map(normalize));}
const headerFormat={backgroundColor:red,textFormat:{fontFamily:'Arial',fontSize:10,bold:true,foregroundColor:{red:1,green:1,blue:1}},verticalAlignment:'MIDDLE',wrapStrategy:'WRAP'};
function cell(v,format){
 const value=v===''?undefined:typeof v==='number'?{numberValue:v}:typeof v==='boolean'?{boolValue:v}:{stringValue:v};
 return {...(value?{userEnteredValue:value}:{}),...(format?{userEnteredFormat:format}:{})};
}
function rowData(name,rows){return rows.map(r=>({values:r.map((v,i)=>cell(v,{textFormat:{fontFamily:'Arial',fontSize:10},...(name==='BANG_GIA'&&i===3?{numberFormat:{type:'NUMBER',pattern:'#,##0'}}:name!=='BANG_GIA'&&(i===3||i===4)?{numberFormat:{type:'NUMBER',pattern:'#,##0.##'}}:{})}))}));}
async function readTables(request,n){
 const r=await request(query(n));
 if(r.valueRanges?.length!==n.length)throw Error('READ_INCOMPLETE');
 return Object.fromEntries(n.map((x,i)=>[x,r.valueRanges[i].values||[]]));
}
export async function seedCatalogAndStock(snapshot,{get=getSpreadsheet,request=sheetsRequest}={}){
 const rows=buildRows(snapshot),before=await get();
 if(before.properties?.title!=='QUAN_VUONG_DATABASE')throw Error('WRONG_SPREADSHEET');
 const props=(before.sheets||[]).map(s=>s.properties),byTitle=new Map(props.map(p=>[p.title,p]));
 if(!byTitle.has('BANG_GIA')||!byTitle.has('KHO_THANH_PHAM'))throw Error('SCHEMA_MISSING');
 const present=names.filter(n=>byTitle.has(n)),data=await readTables(request,present);
 const actions=[];
 for(const n of present){
  if(!identical([data[n][0]||[]],[rowHeaders[n]]))throw Error('HEADER_CONFLICT_'+n);
  if(data[n].length>1&&!identical(data[n].slice(1),rows[n]))throw Error('EXISTING_DATA_CONFLICT_'+n);
 }
 for(const n of names){
  let id=byTitle.get(n)?.sheetId;
  if(id===undefined){
   id=810010;while(props.some(p=>p.sheetId===id))id++;
   actions.push({addSheet:{properties:{sheetId:id,title:n,gridProperties:{rowCount:1000,columnCount:12,frozenRowCount:1},tabColorStyle:{rgbColor:red}}}});
   actions.push({updateCells:{start:{sheetId:id,rowIndex:0,columnIndex:0},rows:[{values:rowHeaders[n].map(x=>cell(x,headerFormat))}],fields:'userEnteredValue,userEnteredFormat'}});
   actions.push({updateDimensionProperties:{range:{sheetId:id,dimension:'ROWS',startIndex:0,endIndex:1},properties:{pixelSize:40},fields:'pixelSize'}});
   for(let i=0;i<6;i++)actions.push({updateDimensionProperties:{range:{sheetId:id,dimension:'COLUMNS',startIndex:i,endIndex:i+1},properties:{pixelSize:i===1?245:145},fields:'pixelSize'}});
  }
  if((data[n]?.length||0)<=1){
   actions.push({updateCells:{start:{sheetId:id,rowIndex:1,columnIndex:0},rows:rowData(n,rows[n]),fields:'userEnteredValue,userEnteredFormat'}});
  }
 }
 if(actions.length)await request(':batchUpdate',{method:'POST',body:JSON.stringify({requests:actions})});
 const after=await get();
 if(before.spreadsheetId!==after.spreadsheetId||props.some(p=>!after.sheets?.some(s=>s.properties.title===p.title)))throw Error('TAB_VERIFY_FAILED');
 const actual=await readTables(request,names);
 for(const n of names)if(!identical(actual[n],[rowHeaders[n],...rows[n]]))throw Error('DATA_VERIFY_FAILED_'+n);
 return {products:rows.BANG_GIA.length,finishedRows:rows.KHO_THANH_PHAM.length,rawRows:rows[RAW_TAB].length,unknownStock:rows.KHO_THANH_PHAM.filter(r=>r[3]==='').map(r=>r[0]),date:snapshot.date,rawTab:RAW_TAB,totalTabs:after.sheets.length,changed:actions.length>0};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.env.VERCEL_ENV!=='production')console.log('QV_STOCK_SEED: SKIPPED_NON_PRODUCTION');
 else try{
  let input;try{input=JSON.parse(process.env.QV_BOOTSTRAP_STOCK||'');}catch{throw Error('INVALID_SNAPSHOT');}
  const verified=await seedCatalogAndStock(input);
  console.log('QV_STOCK_SEED: VERIFIED '+JSON.stringify(verified));
 }catch(error){
  const m=String(error?.message||'');
  console.error('QV_STOCK_SEED: FAILED '+(/^(INVALID_SNAPSHOT|WRONG_SPREADSHEET|SCHEMA_MISSING|READ_INCOMPLETE|TAB_VERIFY_FAILED|(?:HEADER_CONFLICT|EXISTING_DATA_CONFLICT|DATA_VERIFY_FAILED)_[A-Z_]+|Google (?:Sheets API|authentication) failed: \d{3}|Missing Google (?:credentials|Sheets ID))$/.test(m)?m:'UNKNOWN'));
  process.exitCode=1;
 }
}
