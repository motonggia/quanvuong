import {askModel} from '../f11/assistant.js';
import {money} from './format.js';
import {status} from './templates.js';

// Only issue identifiers and severity leave the service. No model text enters reports.
export async function advice(rpc,db,claim,env,m,thresholds,send=fetch){
 const suggestions={
  loss:()=> 'Kiểm tra '+m.lossCount+' điểm thua lỗ.',
  short:()=> 'Đối soát '+money(m.short)+' chưa nhận.',
  pending:()=> 'Kiểm tra các khoản chi chờ xác nhận.',
  cashGap:()=> 'Xác minh chênh lệch tiền mặt.',
  bankGap:()=> 'Xác minh chênh lệch ngân hàng.'
 };
 const evidence=Object.keys(suggestions).filter(k=>Number.isSafeInteger(m[k])&&m[k]>0);
 if(!evidence.length||!env.DEEPSEEK_API_KEY)return;
 const input=Object.fromEntries(evidence.map(k=>[k,status(m[k],thresholds[k])]));
 const result=await askModel(rpc,db,{id:claim.id,branch:claim.branch},JSON.stringify(input),'system',env,send,'report');
 const keys=result?.keys;
 if(!Array.isArray(keys)||!keys.length||keys.length>evidence.length||new Set(keys).size!==keys.length||!keys.every(k=>evidence.includes(k)))return;
 return keys.map(k=>'▪ '+suggestions[k]());
}
