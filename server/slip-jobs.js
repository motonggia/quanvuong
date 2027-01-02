import {directory} from './comp-picker.js';
import {manageRows} from './f11/manage20.js';
import {download,optimize} from './vouchers.js';
import {telegramCall} from './telegram.js';
import {groupCopy,attempt,warnOwner} from './slip-delivery.js';
import {managerialSlip,externalSlip} from './slip-summary.js';
import {createHash,randomUUID} from 'node:crypto';
import {describeSlip,renderSlip,slipType} from './slips.js';
import {sendZaloSlip} from './zalo.js';
const hash=s=>createHash('sha256').update(s).digest('hex');
const parse=s=>typeof s==='string'?JSON.parse(s):s;
const prefix={inbound_commit:'NK-',stock_count:'KK_',batch_commit:'SX_'};
export const stockTx=p=>Object.hasOwn(prefix,p.op)?prefix[p.op]+p.id:null;
export async function record(rpc,event){
 for(let i=0;i<4;i++){
  const db=await rpc({op:'f11_read'});
  if(db.journal.some(r=>r.id===event.id))return false;
  try{await rpc({op:'f11_append',event,revision:db.revision});return true}
  catch(err){if(err.message!=='VERSION_CONFLICT')throw err}
 }
 throw Error('VERSION_CONFLICT');
}
export async function enqueueStock(rpc,tx){
 const a=(await rpc({op:'audit_list',offset:0})).find(r=>r.tx===tx&&['inbound','free','count','production'].includes(r.action));
 if(!a)throw Error('MISSING_COMMIT');
 const v=parse(a.after),prior=parse(a.before);
 let branch=v.branch;
 if(!branch){
  const {data}=await rpc({op:'master'});
  branch=data.branch;
  v.itemName=data.items?.find(i=>i.sku===a.id)?.name;
 }
 if(!branch)throw Error('MISSING_BRANCH');
 const id=hash('slip-stock:'+tx).slice(0,32);
 const item={...v,branch,id,at:Date.parse(a.at),type:a.action==='count'?'inventory':a.action,actor:a.actor,sku:['free','count'].includes(a.action)?a.id:v.sku,before:prior?.before,note:a.reason,receipt:a.action==='inbound'?a.id:undefined};
 await record(rpc,{type:'slipSource',slipVersion:1,id,branch,actor:'system',source:'cron',at:item.at,item});
 return id;
}
async function notify(target,png,d,env,request){
 const caption=d.caption||d.title+' · '+d.code;
 if(target==='zalo')return sendZaloSlip(caption,png,{env,request});
 const chat=target==='owner'?env.TELEGRAM_MANAGER_CHAT_ID:env.TELEGRAM_GROUP_CHAT_ID;
 if(!env.TELEGRAM_BOT_TOKEN||!(target==='owner'?/^[1-9]\d*$/:/^-[1-9]\d*$/).test(chat))return 'failed';
 const body=new FormData();
 body.append('chat_id',chat);body.append('caption',caption);
 if(target==='owner'&&d.manageId)body.append('reply_markup',JSON.stringify({inline_keyboard:manageRows(d.manageId,d.hasProof)}));
 body.append('photo',new Blob([png],{type:'image/png'}),d.code+'.png');
 try{
  const res=await request('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/sendPhoto',{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(15000)});
  const j=await res.json();
  if(res.ok&&j.ok&&j.result?.message_id)return 'sent';
  if(res.status===429)return 'retry';
  return res.status>=400&&res.status<500&&res.status!==408&&j?.ok===false?'failed':'unknown';
 }catch{return 'unknown'}
}
export async function processSlips(rpc,env,{only,read=download,render=renderSlip,request=fetch,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 const db=await rpc({op:'f11_read'}),seq=new Map(),pending=[];
 if(!only){
  const closed=new Set(db.journal.filter(r=>['slipResult','slipUncertain'].includes(r.type)).map(r=>r.slip));
  for(const c of db.journal.filter(r=>r.type==='slipClaim'&&r.dispatchVersion===18&&!closed.has(r.slip)&&Date.now()-r.at>300000).slice(0,4)){
   const states=Object.fromEntries(c.targets.map(t=>[t,'unknown']));
   const alarm={id:hash('slip-uncertain:'+c.slip).slice(0,32),branch:c.branch,type:'slipUncertain',actor:'system',source:'cron',slip:c.slip,at:Date.now(),states};
   if(await record(rpc,alarm))await warnOwner(c.code,states,env,request);
  }
 }
 const claims=new Set(db.journal.filter(r=>r.type==='slipClaim').map(r=>r.slip));
 if(!only){
  const outstanding=db.journal.filter(r=>r.share29&&!claims.has(r.id)&&
   (r.type==='wireVoid'||!db.journal.some(x=>
    x.wireId===(r.ref||r.id)&&x.type!=='wireCheck'||x.type==='wirePurpose'&&x.ref===(r.ref||r.id)&&x.at>r.at)));
  for(const r of outstanding.slice(0,4)){
   try{await shareWire(rpc,env,r.id,{render,request,wait})}catch{console.warn('QV_WIRE_SHARE_PENDING')}
  }
 }
 for(const r of db.journal){
  if(r.slipVersion!==1)continue;
  const e=r.type==='slipSource'?r.item:r,kind=slipType(e);
  if(!kind)continue;
  const key=kind+new Date(e.at+25200000).toISOString().slice(0,10);
  const index=(seq.get(key)||0)+1;seq.set(key,index);
  if((!only||only===e.id)&&!claims.has(e.id))pending.push({e,index,kind});
 }
 if(!pending.length)return;
 const docs=await rpc({op:'voucher_list'});
 for(const {e,index,kind} of pending.slice(0,4)){
  try{
   for(const proof of [e.invoice24,e.photo20].filter(Boolean)){
    if(!e.amount)continue;
    const bytes=await read({file_id:proof.fileId},telegramCall,env);
    if(hash(bytes)!==proof.hash)throw Error('IMAGE_CHANGED');
    const img=await optimize(bytes);
    const doc=await rpc({op:'voucher_save',actor:e.actor,kind:e.to?'income':'expense',ref:e.id,label:proof===e.invoice24?'Hóa đơn chi':'Ảnh chuyển khoản',sourceHash:proof.hash,format:img.format,data:img.bytes.toString('base64')});
    if(!doc?.id)throw Error('ARCHIVE_FAILED');
    if(!docs.some(x=>x.id===doc.id))docs.push({id:doc.id,label:proof===e.invoice24?'Hóa đơn chi':'Ảnh chuyển khoản',ref:e.id});
   }
   if(e.compensation&&(env.POSTGRES_URL||env.DB))e.customerName=(await directory(env)).find(c=>c.id===e.customer)?.name;
   const original=describeSlip(db,e,index,docs.filter(v=>v.ref===e.id&&!v.label.startsWith('QV · ')));
   const d=managerialSlip(original,e);
   if(['income','expense','purchase','capital','transfer'].includes(e.type)||e.intake20){d.manageId=e.id;d.hasProof=!!e.photo20}
   const png=await render(d);
   if(png.length>2999999||png.length<100)throw Error('INVALID_SIZE');
   // Drive's legacy collection key is separate from the visible document type.
   const collection=({PT:'income',PC:'expense',NK:'inbound',KK:'inbound',SX:'inbound',XK:'inbound',HH:'inbound',CK:'inbound'})[kind]||'order';
   const saved=await rpc({op:'voucher_save',actor:e.actor,kind:collection,ref:e.receipt||e.id,label:'QV · '+d.title+' · '+d.code,sourceHash:hash('slip-v1:'+e.id),format:'png',data:png.toString('base64')});
   if(!saved?.id)throw Error('ARCHIVE_FAILED');
   const base={branch:e.branch,source:'cron',actor:'system',slip:e.id,fileId:saved.id,caption:d.caption};
   const expanded=e.dispatchVersion===18&&['PT','PC','DK','NB','DCT','DC','HDH','CB'].includes(kind);
   const targets=['owner'];
   if(expanded){
    targets.push('group','zalo');
    Object.assign(base,{code:d.code,dispatchVersion:18});
   }else{
    if(!['NB','DS','DK','QT','CN','DCT'].includes(kind)&&(env.QV_SLIP_GROUP_TYPES||'').split(',').includes(kind))targets.push('group');
    if(!['NB','DS','DK','QT','CN','DCT'].includes(kind)&&(env.QV_SLIP_ZALO_TYPES||'').split(',').includes(kind)&&env.QV_FINANCE11_ZALO==='true')targets.push('zalo');
   }
   const restricted=targets.length>1&&['PT','PC'].includes(kind);
   const ref=e.adjustRef||e.ref;
   const originalCode=ref&&db.journal.find(x=>x.id===ref)?.wireCode;
   const outward=expanded?groupCopy(original,{...e,originalCode}):restricted?externalSlip(original,e):original;
   const publicPng=expanded||restricted?await render(outward):png;
   if(!await record(rpc,{...base,id:hash('slip-claim:'+e.id).slice(0,32),type:'slipClaim',at:Date.now(),targets}))continue;
   const states={},attempts={};
   await Promise.all(targets.map(async target=>{
    const send=()=>notify(target,target==='owner'?png:publicPng,target==='owner'?d:outward,env,request);
    attempts[target]=expanded?await attempt(send,wait):[await send()];
    states[target]=attempts[target].at(-1);
   }));
   const alert=expanded?await warnOwner(d.code,states,env,request):undefined;
   await record(rpc,{...base,id:randomUUID(),type:'slipResult',at:Date.now(),states,attempts,alert});
   console.log('QV_SLIP',kind,Object.values(states).join(','));
  }catch{console.warn('QV_SLIP_PENDING',kind)}
 }
}

// Manual re-delivery is restricted to an archived generated image and the owner.
export async function resendSlip(rpc,id,env,request=fetch){
 const db=await rpc({op:'f11_read'});
 const claim=db.journal.find(r=>r.type==='slipClaim'&&r.fileId===id);
 if(!claim)return 'failed';
 const doc=(await rpc({op:'voucher_list'})).find(r=>r.id===id);
 if(!doc?.label.startsWith('QV · '))return 'failed';
 const {data,format}=await rpc({op:'voucher_get',id});
 if(format!=='png')return 'failed';
 const [,title,code]=doc.label.split(' · ');
 if(!/^[A-Z]+-\d{6}-\d{3,}$/.test(code))return 'failed';
 return notify('owner',Buffer.from(data,'base64'),{title,code,caption:claim.caption},env,request);
}

// Only newly issued events opt in. Reopening a receipt never publishes it.
export async function shareWire(rpc,env,id,{request=fetch,render=renderSlip,wait,now=Date.now()}={}){
 const db=await rpc({op:'f11_read'});
 const event=db.journal.find(x=>x.id===id&&x.share29);
 if(!event||db.journal.some(x=>x.type==='slipClaim'&&x.slip===id))return;
 const p=db.journal.find(x=>x.type==='wireRequest'&&x.id===(event.wireId||event.ref||id));
 if(!p||!['PT','PC'].includes(p.kind)||p.actor!=='tg:'+env.TELEGRAM_MANAGER_CHAT_ID||event.actor!==p.actor)return;
 const cancelled=event.type==='wireVoid',edited=event.type==='wirePurpose';
 if(!cancelled){
  if(db.journal.some(x=>x.wireId===p.id&&x.type!=='wireCheck'))return;
  if((db.journal.findLast(x=>x.type==='wirePurpose'&&x.ref===p.id)||p).id!==id)return;
 }
 const targets=cancelled?['owner','group','zalo']:['group','zalo'];
 const base={branch:p.branch,source:'cron',actor:'system',slip:id,code:p.code,dispatchVersion:18};
 const {wireImage}=await import('./f11/transfer-first.js');
 const proved=db.journal.some(x=>x.type==='wireCheck'&&x.wireId===p.id);
 const plan={...p.plan,note:edited?event.note:p.plan.note};
 const d=cancelled?{title:'Hủy phiếu chờ',code:p.code,at:new Date(event.at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}),entries:[['Cơ sở',p.unit]],status:'Đã hủy · Không chuyển tiền',external:true,total:plan.amount}:
  await wireImage({env,rpc},{...p,plan:{...plan,photo20:plan.photo20||proved}});
 if(proved&&!cancelled)d.status='Chờ đối chiếu · Không chuyển lại';
 d.entries=d.entries.filter(([k])=>!['Chủ tài khoản','Người nhận'].includes(k));
 d.caption=[edited?'Cập nhật phiếu':d.title,p.code,d.status].join(' · ');
 const png=await render(d);
 // Recheck after rendering, before acquiring the single dispatch claim.
 const current=await rpc({op:'f11_read'});
 if(!cancelled&&current.journal.slice(db.journal.length).some(x=>x.wireId===p.id||x.ref===p.id))return;
 const claim={...base,id:hash('slip-claim:'+id).slice(0,32),type:'slipClaim',at:now,targets};
 if(current.journal.some(x=>x.id===claim.id))return;
 try{await rpc({op:'f11_append',event:claim,revision:current.revision})}
 catch(e){if(e.message==='VERSION_CONFLICT')return;throw e}
 const states={},attempts={};
 await Promise.all(targets.map(async t=>{
  const remind=t==='zalo'&&p.kind==='PT'&&!cancelled&&!proved&&!plan.photo20;
  const message=remind?{...d,caption:d.caption+'\nChuyển xong! Gửi lại ảnh thành công!'}:d;
  attempts[t]=await attempt(()=>notify(t,png,message,env,request),wait);
  states[t]=attempts[t].at(-1);
 }));
 const alert=await warnOwner(p.code,states,env,request);
 await record(rpc,{...base,id:randomUUID(),type:'slipResult',at:Date.now(),states,attempts,alert});
 return states;
}
