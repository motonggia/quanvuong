import {randomUUID} from 'node:crypto';
import {deepseekIntent,deepseekChat} from './deepseek.js';

const day=at=>new Date(at+7*3600000).toISOString().slice(0,10);
const vn=n=>n.toLocaleString('vi-VN');
const money=n=>Number.isSafeInteger(n)?vn(n)+'đ':'chưa đủ dữ liệu';
const valid=n=>Number.isSafeInteger(n)&&n>=0;
const cost=(p,q,r)=>Math.ceil((p*r.input+q*r.output)/1e6);
function budget(env){
 const input=Number(env.QV_AI_INPUT_VND_PER_M),output=Number(env.QV_AI_OUTPUT_VND_PER_M);
 const limit=env.QV_AI_MONTHLY_VND==null?null:Number(env.QV_AI_MONTHLY_VND);
 const rates=[input,output].every(n=>valid(n)&&n>0&&n<=1e9);
 if(limit!==null&&(!valid(limit)||!rates))throw Error('AI_CONFIG');
 return {input,output,limit,rates};
}
function stats(rows,period){
 const finished=new Map(rows.filter(e=>e.type==='aiUsage').map(e=>[e.ref,e]));
 let calls=0,tokens=0,amount=0,unknown=0,missing=false;
 for(const r of rows.filter(e=>e.type==='aiReserve'&&day(e.at).startsWith(period))){
  calls++;
  const result=finished.get(r.id);
  if(!result)unknown++;
  tokens+=result?.tokens||0;
  const charge=result?.vnd??r.reserved;
  if(!valid(charge))missing=true;
  else amount+=charge;
 }
 return {calls,tokens,amount:missing?null:amount,unknown};
}
export function usageText(db,env=process.env,at=Date.now()){
 const {limit}=budget(env);
 const today=day(at);
 return ['DeepSeek · toàn hệ thống',...[today,today.slice(0,7)].map(p=>{
  const s=stats(db.journal,p);
  return p+' · '+s.calls+' lượt · '+s.tokens+' token · dự toán '+money(s.amount)+' · chưa rõ '+s.unknown;
 }),'Hạn mức tháng '+(limit===null?'chưa đặt':money(limit))].join('\n');
}
export async function askModel(rpc,db,entry,text,actor,env=process.env,send=fetch,kind='text'){
 const at=Date.now(),r=budget(env);
 const used=stats(db.journal,day(at).slice(0,7)).amount;
 // Conservative reservation for bounded UTF-8 prompt and completion. Keep it on uncertain delivery.
 const reserved=r.rates?cost(6000,512,r):null;
 if(r.limit!==null&&(used===null||used+reserved>r.limit))throw Error('AI_LIMIT');
 const {id,branch}=entry;
 if(db.journal.some(e=>e.type==='aiReserve'&&e.request===id))throw Error('AI_REPLAY');
 const base={actor,branch,source:kind==='report'?'cron':'telegram'};
 const claim={...base,id:randomUUID(),type:'aiReserve',request:id,at,reserved};
 await rpc({op:'f11_append',revision:db.revision,event:claim});
 let usage;
 try{
  if(kind==='chat')return await deepseekChat(text,env,send,u=>{usage=u});
  return await deepseekIntent({kind,text},env,send,u=>{usage=u});
 }finally{
  const p=usage?.prompt_tokens,q=usage?.completion_tokens;
  if(valid(p)&&valid(q)&&valid(p+q)){
   const event={...base,id:randomUUID(),type:'aiUsage',at:Date.now(),ref:claim.id,tokens:p+q,input:p,output:q,vnd:r.rates?cost(p,q,r):null};
   for(let i=0;i<3;i++){
    const current=await rpc({op:'f11_read'});
    try{await rpc({op:'f11_append',revision:current.revision,event});break}
    catch(e){if(e.message!=='VERSION_CONFLICT')throw e}
   }
  }
  entry.revision=(await rpc({op:'f11_read'})).revision;
 }
}
const norm=s=>s.normalize('NFC').trim().toLowerCase().replace(/\s+/g,' ');
export function draftLines(intent,data,branch){
 if(data.branch!==branch||!Array.isArray(intent.lines)||!intent.lines.length||intent.lines.length>12)throw Error('REVIEW');
 const order=intent.type==='order',seen=new Set();
 let total=0;
 const lines=intent.lines.map(({name,quantity:q,unit})=>{
  const matching=data.items.filter(i=>i.active&&[i.sku,i.name].some(n=>norm(n)===norm(name)));
  const i=matching[0];
  if(matching.length!==1||seen.has(i.sku)||!Number.isFinite(q)||q<=0||q>1000000)throw Error('REVIEW');
  seen.add(i.sku);
  const u=data.units.find(u=>u.name===i.unit);
  if(!u||![u.name,...(u.aliases||[])].some(n=>norm(n)===norm(unit))||!Number.isInteger(u.decimals)||Number(q.toFixed(u.decimals))!==q)throw Error('REVIEW');
  if(order){
   if(i.kind!=='product'||q>999||!Number.isSafeInteger(q/(i.step??1))||!valid(i.price)||!i.price||!valid(i.price*q))throw Error('REVIEW');
   total+=i.price*q;
   if(!valid(total))throw Error('REVIEW');
  }
  return i.sku+' · '+i.name+' × '+vn(q)+' '+u.name+(order?' · '+money(q*i.price):'');
 });
 return [branch+' · NHÁP '+({order:'ĐƠN HÀNG',inbound:'NHẬP KHO',outbound:'XUẤT KHO'})[intent.type],...lines,order?'Tổng '+money(total):'Chưa thay đổi tồn kho','Chỉ để kiểm tra · chưa ghi nghiệp vụ'].join('\n');
}
export function analysisText(v){
 const r=v.report;
 if(!r)return 'Cần cấu hình ngày kinh doanh.';
 const diff=r.received-r.revenue;
 const unpaid=v.obligations.filter(o=>o.type==='sale'&&o.day===v.today&&o.due>0);
 const mismatch=v.alerts.filter(a=>a.status==='open'&&a.difference);
 return [v.branch+' · '+v.today,'Doanh thu '+money(r.revenue)+' · Thực nhận '+money(r.received),
  'Thực nhận trừ doanh thu '+money(diff),'Giá vốn '+money(r.costs)+' · Lợi nhuận '+money(r.profit),
  'Đơn trong ngày còn nợ '+unpaid.length+' · '+money(unpaid.reduce((n,o)=>n+o.due,0)),
  ...mismatch.slice(0,8).map(a=>'Đối chiếu '+a.sourceId+' · '+money(a.difference)),
  ...(diff?['Kiểm tra thu nợ kỳ trước và các đơn trả thiếu hoặc thừa. Chênh lệch này chưa chứng minh thất thoát.']:[])].join('\n');
}
