// Explicit invocation only. No ledger, webhook, customer data or real transactions.
import {deepseekIntent} from '../server/f11/deepseek.js';
import {extractDraft} from '../server/f11/intake.js';
import assert from 'node:assert/strict';

if (!process.env.DEEPSEEK_API_KEY?.trim()) {
  console.error('BLOCKED DEEPSEEK_API_KEY missing');
  process.exitCode=2;
} else {
  let status;
  const probe=async input=>{
    status=undefined;
    return deepseekIntent(input,process.env,async (url,options)=>{
      const res=await fetch(url,options);
      status=res.status;
      return res;
    });
  };
  try {
    const draft=await extractDraft({kind:'text',text:'Hôm nay đã chi hai trăm nghìn đồng tiền điện.'},probe);
    assert.equal(draft.type,'expense');
    assert.equal(draft.amount,200000);
    assert.equal(draft.confirmed,false);
    console.log('PASS live expense draft');
    const result=await probe({kind:'text',text:'Doanh thu hôm nay bao nhiêu?'});
    assert.deepEqual(result,{type:'report'});
    console.log('PASS live report routing');
  } catch {
    console.error('FAIL DeepSeek',status??'connection unavailable');
    process.exitCode=1;
  }
}
