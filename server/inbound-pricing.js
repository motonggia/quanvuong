import {createHash} from 'node:crypto';
import {readAmount} from './f11/conversation.js';
import {project} from './f11/ledger.js';
import {role} from './f11/topup-core.js';
import {issueWire,display,publish} from './f11/transfer-first.js';
import {money} from './reports/format.js';

export function parsePricing(text){
 const [party,values,status,...extra]=text.split('|').map(s=>s.trim());
 const mode=status?.toLowerCase()==='không nợ'?'none':'debt';
 const paid=mode==='none'||status?.toLowerCase()==='nợ'?0:readAmount(status||'');
 if(!party||!values||extra.length||!Number.isSafeInteger(paid))throw Error('INVALID_PRICE');
 const total=/^tổng\s+/i.test(values);
 const prices=values.replace(/^tổng\s+/i,'').split(';').map(v=>readAmount(v.trim()));
 if(prices.some(x=>!x)||total&&prices.length!==1)throw Error('INVALID_PRICE');
 return {party,mode,paid,...(total?{total:prices[0]}:{prices})};
}
export function pricingPrompt(id,d,say){
 return say(['GIÁ NHẬP #'+id,...d.lines.map((l,i)=>(i+1)+'. '+l.name+' · '+l.quantity+' '+l.unit),
 'Trả lời theo thứ tự trên','Tên NCC hoặc số thứ tự | đơn giá cách nhau bằng ; | nợ',
 'Thay “nợ” bằng “không nợ” hoặc số tiền trả để lập phiếu chi chờ.',
 ...(d.lines.length===1?['Có thể ghi “tổng” trước số tiền thay đơn giá.']:[]),
 'Nhập tên mới để lưu khi xác nhận. Gõ Hủy để bỏ.',...d.parties.slice(0,25).map((v,i)=>'#'+(i+1)+' '+v)].join('\n'),{force_reply:true,selective:true});
}
export async function pricingReply(id,text,base,rpc,say){
 const req={op:'inbound_quote',id,...base};
 if(/^hủy$/i.test(text)){await rpc({...req,op:'inbound_cancel'});return say('Đã đóng bước nhập giá.')}
 const input=parsePricing(text);
 if(/^#?\d+$/.test(input.party)){
  const d=await rpc(req);
  input.party=d.parties[Number(input.party.replace('#',''))-1];
  if(!input.party)throw Error('INVALID_PRICE');
 }
 const {purchase:q,lines,token}=await rpc({...req,input});
 const due=q.mode==='none'?0:q.amount;
 return say(['NHẬP KHO · '+q.party,...lines.map(l=>l.name+' · '+l.quantity+' '+l.unit+' × '+(Number.isSafeInteger(l.price)?money(l.price):'giá theo tổng')+' = '+money(l.subtotal)),
 'Tổng '+money(q.amount),q.mode==='none'?'Không ghi nợ':'Đã ghi thanh toán 0đ · Chi chờ '+money(q.paid),
 'Nợ đơn '+money(due)+' · Nợ cũ '+money(q.old),'Tổng nợ sau nhập '+money(q.old+due),
 ...(q.paid?['Sau khi chốt chi còn '+money(due-q.paid)+' trên đơn']:[])].join('\n'),
 {inline_keyboard:[[{text:'Xác nhận nhập kho',callback_data:'nk:ok:'+id+':'+token}],[{text:'Sửa giá / NCC',callback_data:'nk:edit:'+id},{text:'Hủy',callback_data:'nk:no:'+id}]]});
}
export async function supplierWire(ctx,db,bill,amount,prepareOnly=false){
 const from=project(db,bill.branch).funds.filter(f=>role(f)==='CHI');
 if(from.length!==1)throw Error('FUND_REQUIRED');
 if(db.journal.some(w=>w.type==='wireRequest'&&w.plan.ref===bill.id&&!db.journal.some(e=>e.wireId===w.id&&['payment','wireVoid'].includes(e.type))))throw Error('WIRE_PENDING');
 const id=createHash('sha256').update('supplier:'+bill.id+':'+db.revision).digest('hex').slice(0,32);
 return issueWire({...ctx,memoOnly:true,prepareOnly},{id,branch:bill.branch,type:'payment',ref:bill.id,expected:bill.due,from:from[0].id,amount,note:bill.note,confirmed:true,revision:db.revision},db);
}
export async function pricedCommit(ctx,req){
 const {rpc,env}=ctx;
 const d=await rpc({...req,op:'inbound_quote'}).catch(e=>{if(['DRAFT_EXPIRED','DRAFT_NOT_FOUND'].includes(e.message))return null;throw e});
 let wire;
 if(d){
  if(d.token!==req.token)throw Error('STOCK_CHANGED');
  const q=d.purchase;
  if(q.paid){
   const db=await rpc({op:'f11_read'});
   if(db.revision!==q.revision)throw Error('STOCK_CHANGED');
   const bill={type:'bill',branch:q.branch,id:q.billId,amount:q.amount,note:'Trả NCC '+q.party};
   db.journal.push(bill);
   wire=await supplierWire(ctx,db,{...bill,due:q.amount},q.paid,true);
  }
 }
 const r=await rpc({...req,wire});
 if(wire&&!r.duplicate){publish(rpc,env,wire.id);await display(ctx,wire)}
 return r;
}
