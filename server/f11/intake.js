// Untrusted extraction stays a proposal. Only the regular approval path may post money.
import {check} from './ledger.js';
import {createHash} from 'node:crypto';
export async function extractDraft({kind,bytes,text},provider){
 check(['text','photo','voice'].includes(kind));
 if(kind==='text')check(typeof text==='string'&&text.trim()&&text.length<=4000);
 else check(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=10000000);
 const digest=createHash('sha256').update(kind==='text'?text.trim():bytes).digest('hex');
 let raw;
 if(provider)raw=await provider({kind,bytes,text});
 else if(kind==='text'){
  const m=text.trim().match(/^(thu|chi)\s+([0-9]+)(k)?\s+(.+)$/iu);
  check(m,'NEEDS_REVIEW');
  raw={type:m[1].toLowerCase()==='chi'?'expense':'income',amount:Number(m[2])*(m[3]?1000:1),note:m[4]};
 }else throw Error('EXTRACTION_UNAVAILABLE');
 const {type,amount,note}=raw;
 check(['income','expense','payment','purchase'].includes(type)&&Number.isSafeInteger(amount)&&amount>0&&typeof note==='string'&&note.length<=256,'NEEDS_REVIEW');
 return {type,amount,note,digest,kind,confirmed:false};
}
