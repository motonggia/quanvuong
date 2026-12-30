import {createHmac,randomUUID,createHash} from 'node:crypto';
import {financeView,postEntry} from './finance.js';
export function messageId(chatId,m){
 if(!m?.message_id)return randomUUID();
 const h=createHash('sha256').update('QV-FORM-'+chatId+'-'+m.message_id).digest('hex');
 return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20,32)].join('-');
}
export function foldPayload(text){
 const offset=text.lastIndexOf('\n')+1;
 return {entities:[{type:'spoiler',offset,length:text.length-offset}]};
}
const names={receipt:'Thu đơn',supplier:'Trả nhà cung cấp',income:'Thu khác',expense:'Chi phí',bill:'Ghi nợ nhà cung cấp'};
const money=n=>n.toLocaleString('vi-VN')+'đ';
export const financeKeys=btn=>[[btn('book:receipt','Thu đơn'),btn('book:supplier','Trả NCC')],[btn('book:income','Thu khác'),btn('book:expense','Chi phí')],[btn('book:bill','Ghi nợ NCC')]];
export async function financeCommand({action,arg,part,chatId,env,callback,m,prompt,btn,say,ask,clear,rpc}){
 const sign=(stamp,text)=>createHmac('sha256',env.TELEGRAM_WEBHOOK_SECRET).update(JSON.stringify([chatId,stamp,text])).digest('base64url').slice(0,24);
 if(action==='record'){
  const text=callback?.message?.text;
  if(!text||!/^\d{13}$/.test(arg)||Math.abs(Date.now()-Number(arg))>600000||part!==sign(arg,text))return say('Phiếu hết hạn hoặc đã thay đổi.');
  const [type,id,ref,expected,amount,method,bankRef,note]=JSON.parse(text.split('\n').at(-1));
  if(method==='bank'&&env.QV_FINANCE11==='true'&&env.QV_TRANSFER_FIRST!=='false'){
   const {intake}=await import('./f11/cash-intake.js');
   return intake({chatId,env,rpc,m:{message_id:id,text:String(amount)},send:async(_,p)=>say(p.text,p.reply_markup.inline_keyboard)});
  }
  await clear();
  try{
   const result=await postEntry(rpc,chatId,'telegram',{type,id,ref,expected,amount,method,bankRef,note,confirmed:true});
   return say((result.duplicate?'Đã ghi trước đó':'✅ Đã ghi')+' · '+names[type]+' '+money(amount)+(result.remaining!=null?' · Còn '+money(result.remaining):''));
  }catch(e){
   return say(({BANK_CONFLICT:'Mã giao dịch đã dùng hoặc không hợp lệ.',BALANCE_CHANGED:'Số dư đã đổi. Mở lại công nợ.',INVALID_ENTRY:'Phiếu không hợp lệ.'})[e.message]||'Chưa rõ kết quả. Kiểm tra nhật ký trước khi ghi lại.');
  }
 }
 const type=action==='book'?arg:action;
 if(!Object.hasOwn(names,type))return say('Vui lòng mở lại Thu chi.');
 const choices=[];
 if(type==='bill'){
  for(const v of (await rpc({op:'master'})).data.suppliers.filter(v=>v.active))choices.push({id:v.id,label:v.name});
 }else if(['receipt','supplier'].includes(type)){
  const {sales,bills}=financeView(await rpc({op:'finance'}));
  for(const o of type==='receipt'?sales:bills){
   if(o.amount>o.paid)choices.push({id:o.id,label:o.label?o.label+' '+o.customer:o.vendor+' '+o.day+' '+o.id.slice(-5),expected:o.amount-o.paid});
  }
 }else choices.push({id:'NEW',label:names[type]});
 const label=o=>o.label+(o.expected?' · Còn '+money(o.expected):'');
 if(action==='book'&&(!part||part.startsWith('@'))&&choices[0]?.id!=='NEW'){
  const page=Number(part?.slice(1)||0),start=page*8;
  const rows=choices.slice(start,start+8).map(o=>[btn('book:'+type+':'+o.id,label(o).slice(0,60))]);
  if(start)rows.push([btn('book:'+type+':@'+(page-1),'Trước')]);
  if(start+8<choices.length)rows.push([btn('book:'+type+':@'+(page+1),'Tiếp')]);
  return say(choices.length?names[type]:'Không có khoản hoặc nhà cung cấp phù hợp.',rows);
 }
 const o=choices.find(v=>v.id===(action==='book'?part||'NEW':prompt?.[2]));
 if(!o)return say('Dữ liệu đã thay đổi. Mở lại Thu chi.');
 if(action==='book')return ask(type,o.id,label(o)+'\nNhập số đồng | Nội dung'+(type==='bill'?'':' | Mã ngân hàng (bỏ trống nếu tiền mặt)'));
 const fields=String(m?.text||'').split('|').map(s=>s.trim()),[raw,note,bankRef='']=fields,amount=Number(raw);
 if(fields.length>3||!/^\d+$/.test(raw)||amount<1||amount>Math.min(1e12,o.expected??1e12)||!note||note.length>160||/[<>\r\n]/.test(note)||bankRef&&(type==='bill'||!/^[A-Z0-9._/-]{2,80}$/i.test(bankRef)))return say('Kiểm tra số đồng, nội dung và mã ngân hàng.');
 const method=type==='bill'?'credit':bankRef?'bank':'cash',stamp=String(Date.now());
 const entry=[type,messageId(chatId,m),o.id==='NEW'?'':o.id,o.expected??null,amount,method,bankRef,note];
 const text=[names[type],label(o),money(amount)+' · '+({cash:'Tiền mặt',credit:'Ghi nợ',bank:'Chuyển khoản '+bankRef})[method],note,'Xác nhận trong 10 phút. Dữ liệu phiếu',JSON.stringify(entry)].join('\n');
 return say(text,[[btn('record:'+stamp+':'+sign(stamp,text),'✅ Ghi sổ'),btn('cancel','Hủy')]],foldPayload(text));
}
