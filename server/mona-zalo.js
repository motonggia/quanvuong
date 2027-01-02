import {createHash} from 'node:crypto';
import {record} from './slip-jobs.js';
import {sendZaloText,zaloEnabled} from './zalo.js';
import {alertZalo,retryZalo} from './zalo-delivery.js';

const hash=value=>createHash('sha256').update(value).digest('hex').slice(0,32);
export function creditText(p){
 const memo=String(p.description??'').replace(/[\r\n\t]+/g,' ').trim();
 return ['Có giao dịch mới!', '- Tiền VÀO: +'+p.amount.toLocaleString('vi-VN')+' đ',
  '- Tài khoản: '+p.account_number+' tại ACB','- Lúc: '+p.transfer_date,
  '- Nội dung CK: '+(memo||'Chưa xác định')].join('\n');
}
export async function notifyCredit(p,bank,{env,rpc,send=sendZaloText,alert=alertZalo,forwarded=false}){
 if(!zaloEnabled(env))return 'disabled';
 const ref=p.transaction_code.toUpperCase();
 const db=await rpc({op:'f11_read'});
 const fund=db.journal.find(f=>f.id===bank.id&&f.type==='fund'&&f.kind==='bank'&&f.last4===bank.account.slice(-4));
 if(!fund)throw Error('MONA_FUND');
 const id=hash('mona-zalo:'+ref);
 const meta={actor:'bank:mona',branch:fund.branch,source:'bank',channel:'zalo'};
 if(!await record(rpc,{...meta,id,at:Date.now(),type:'monaAlertClaim'})){
  return db.journal.find(e=>e.type==='monaAlertResult'&&e.claim===id)?.state||'claimed';
 }
 const state=await retryZalo(()=>send((forwarded?'Chủ quán chuyển tiếp từ MONA · Chưa đối soát\n':'')+creditText(p),{env}));
 await record(rpc,{...meta,id:hash('mona-result:'+ref),claim:id,at:Date.now(),type:'monaAlertResult',state});
 if(state!=='sent')await alert('Báo có ACB',state,{env});
 return state;
}
