import {deepseekIntent} from '../server/f11/deepseek.js';
import {draftLines} from '../server/f11/assistant.js';
import assert from 'node:assert/strict';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_TARGET_ENV!=='preview')throw Error('Preview only');
const data={branch:'A',items:[{sku:'X1',name:'Gạo',active:true,kind:'product',unit:'kg',step:0.5,price:25000}],units:[{name:'kg',aliases:['ký'],decimals:1}]};
for(const [type,text] of [['order','Tạo đơn hàng 1,5 kg gạo'],['inbound','Nhập kho 1,5 kg gạo'],['outbound','Xuất kho 1,5 kg gạo'],['analysis','Phân tích chênh lệch hôm nay']]){
 let tokens;
 const result=await deepseekIntent({kind:'text',text},process.env,fetch,u=>{tokens=u?.total_tokens});
 assert.equal(result.type,type);
 assert.ok(tokens>0);
 if(type!=='analysis')assert.match(draftLines(result,data,'A'),/1,5 kg/);
 console.log('PASS live',type,tokens,'tokens');
}
