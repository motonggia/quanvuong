import {getSpreadsheet,sheetsRequest} from '../server/google-sheets.js';
import {googleRpc} from '../server/google-data.js';

const tabs=['DON_HANG','CHI_TIET_DON_HANG','NHAT_KY_KHO','KHO_THANH_PHAM','KHO_NGUYEN_LIEU'];
const widths=[8,7,8,6,6];
export async function checkSource({metadata=getSpreadsheet,read=sheetsRequest,rpc=googleRpc}={}){
 const book=await metadata();
 if(book.properties?.title!=='QUAN_VUONG_DATABASE')throw Error('WRONG_SPREADSHEET');
 const names=new Set(book.sheets.map(s=>s.properties.title));
 if(![...tabs,'NHAP_KHO','HOA_DON'].every(t=>names.has(t)))throw Error('MISSING_TAB');
 const probe=await rpc({op:'probe'});
 if(!probe.driveReady||JSON.stringify(probe.tabs)!==JSON.stringify(tabs))throw Error('BRIDGE_MISMATCH');
 const query=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
 for(const [i,t] of tabs.entries())query.append('ranges',t+'!A:'+String.fromCharCode(64+widths[i]));
 const [direct,bridge]=await Promise.all([read('/values:batchGet?'+query),rpc({op:'snapshot'})]);
 if(direct.valueRanges?.length!==tabs.length||bridge?.length!==tabs.length)throw Error('INCOMPLETE_SNAPSHOT');
 return tabs.map((t,i)=>{
  const values=direct.valueRanges[i].values,rows=bridge[i],width=widths[i];
  if(!values?.length||values.length!==rows.length||rows.some((row,j)=>
    row.length!==width||row.some((value,k)=>value!==(values[j][k]??''))))throw Error('SNAPSHOT_MISMATCH');
  const n=rows.slice(1).filter(row=>row[0]!=='').length;
  if(n!==probe.counts[i])throw Error('DATA_CHANGED');
  return n;
 });
}
