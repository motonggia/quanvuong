import assert from 'node:assert/strict';
import {checkSource} from './check-business-source.mjs';
const tabs=['DON_HANG','CHI_TIET_DON_HANG','NHAT_KY_KHO','KHO_THANH_PHAM','KHO_NGUYEN_LIEU'];
const names=[...tabs,'NHAP_KHO','HOA_DON'];
const rows=[8,7,8,6,6].map(n=>[Array(n).fill('header'),['x',0,...Array(n-2).fill('')]]);
const book={properties:{title:'QUAN_VUONG_DATABASE'},sheets:names.map(title=>({properties:{title}}))};
const probe={tabs,driveReady:true,counts:tabs.map(()=>1)};
const direct=rows.map(([h])=>({values:[h,['x',0]]}));
const source={metadata:async()=>book,read:async path=>{
 assert(path.startsWith('/values:batchGet?'));return {valueRanges:direct};
},rpc:async({op})=>{
 assert(['probe','snapshot'].includes(op));return op==='probe'?probe:rows;
}};
assert.deepEqual(await checkSource(source),probe.counts);
direct[1].values[1][1]=1;
await assert.rejects(checkSource(source),/SNAPSHOT_MISMATCH/);
direct[1].values[1][1]=0;
probe.counts[0]=2;
await assert.rejects(checkSource(source),/DATA_CHANGED/);
book.sheets.pop();
await assert.rejects(checkSource(source),/MISSING_TAB/);
book.properties.title='other';
await assert.rejects(checkSource(source),/WRONG_SPREADSHEET/);
console.log('PASS read-only Google source comparison and mismatch guards');
