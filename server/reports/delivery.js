import {randomUUID} from 'node:crypto';
import {zaloStockEnabled,sendZaloText} from '../zalo.js';
import {telegramCall} from '../telegram.js';
import {chunks} from './format.js';
import {validate} from './config.js';
import {metrics} from './metrics.js';
import {render} from './templates.js';
import {advice} from './advice.js';

// One atomic claim for both channels. Never replay an ambiguous delivery.
export async function scheduled(rpc,env,at,now,send=telegramCall,zalo=sendZaloText){
 const db=await rpc({op:'f11_read'});
 const cfg=db.journal.findLast(x=>x.type==='reportConfig');
 if(!cfg)return;
 const rule=validate(cfg.config).reports.BC14;
 const local=new Date(at+25200000),iso=local.toISOString();
 if(!rule?.enabled||!rule.weekdays.includes(local.getUTCDay()||7)||!rule.slots.includes(iso.slice(11,16)))return;
 if(new Date(now+25200000).toISOString().slice(0,10)!==iso.slice(0,10))return;
 const key='BC14/'+iso.slice(0,16);
 if(db.journal.some(x=>x.type==='reportClaim'&&x.key===key))return;
 const m=metrics(db,now),thresholds=cfg.config.thresholds;
 let parts=chunks(render('BC14',m,now,thresholds));
 const append=(type,revision,fields)=>rpc({op:'f11_append',revision,event:{
  id:randomUUID(),actor:'system',source:'cron',branch:cfg.branch,at:now,type,key,configId:cfg.id,...fields
 }});
 const claim=await append('reportClaim',db.revision,{targets:rule.targets});
 if(claim.duplicate)return;
 if(rule.ai){
  const current=await rpc({op:'f11_read'});
  if(current.journal.findLast(x=>x.type==='reportConfig')?.id!==cfg.id)return;
  m.analysis=await advice(rpc,current,{id:claim.id,branch:cfg.branch},env,m,thresholds).catch(()=>undefined);
  parts=chunks(render('BC14',m,now,thresholds));
 }
 const results={};
 for(const target of rule.targets){
  let state='failed';
  try{
   for(const part of parts){
    if(target==='stock-group'){
     if(!zaloStockEnabled(env)||env.QV_FINANCE11_ZALO!=='true')break;
     state=await zalo(part,{env});
    }else{
     if(!/^[1-9]\d{0,18}$/.test(env.TELEGRAM_MANAGER_CHAT_ID)||!env.TELEGRAM_BOT_TOKEN)break;
     const sent=await send('sendMessage',{chat_id:env.TELEGRAM_MANAGER_CHAT_ID,text:part},{token:env.TELEGRAM_BOT_TOKEN});
     state=sent?.message_id?'sent':'unknown';
    }
    if(state!=='sent')break;
   }
  }catch{state='unknown'}
  results[target]=['sent','failed'].includes(state)?state:'unknown';
 }
 const latest=await rpc({op:'f11_read'});
 await append('reportResult',latest.revision,{ref:claim.id,results});
 if(Object.values(results).some(x=>x!=='sent'))throw Error('REPORT_DELIVERY');
}
