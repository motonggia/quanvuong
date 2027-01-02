import {record} from './slip-jobs.js';
import {createHash} from 'node:crypto';
import {invoiceLabel} from './invoice-number.js';
const names=['Chờ bếp nhận đơn','Bếp đã nhận','Đang làm','Hoàn thành'];
const actions=['✅ NHẬN ĐƠN','🍳 ĐANG LÀM','✅ HOÀN THÀNH'];
export function keyboard(id,step=0){
 return {inline_keyboard:step<3?[[{text:actions[step],callback_data:'bep:'+id+':'+(step+1)}]]:[]};
}
export function kitchenStatus(journal,id){
 return names[journal.filter(e=>e.type==='kitchenStep'&&e.order===id).at(-1)?.step||0];
}
export async function kitchenClick(q,env,rpc,send){
 const chat=env.TELEGRAM_KITCHEN_CHAT_ID,m=q?.message;
 const match=/^bep:([a-f0-9]{32}):([123])$/.exec(q?.data||'');
 if(!match||!chat||String(m?.chat?.id)!==chat||!['group','supergroup'].includes(m.chat.type)||q.from?.is_bot!==false||!Number.isSafeInteger(q.from.id)||q.from.id<=0||String(m.from?.id)!==env.TELEGRAM_BOT_TOKEN?.split(':')[0])return 'ignored';
 const [,ticket,n]=match,step=Number(n);
 const db=await rpc({op:'f11_read'});
 const delivered=db.journal.find(e=>e.type==='kitchenResult'&&e.channel==='telegram'&&e.ticket===ticket&&e.chat===chat&&e.messageId===m.message_id&&e.state==='sent');
 const sale=delivered&&db.ledger.sales.find(o=>o.id===delivered.order&&o.kitchen==='released'&&o.branch===delivered.branch);
 const answer=text=>send('answerCallbackQuery',{callback_query_id:q.id,text}).catch(()=>{});
 if(!sale){await answer('Chưa xác minh được đơn. Thử lại sau.');return 'ignored'}
 const prior=db.journal.filter(e=>e.type==='kitchenStep'&&e.order===sale.id).at(-1);
 if(step!==(prior?.step||0)+1){await answer('Trạng thái đã thay đổi');return 'ignored'}
 const name=[q.from.first_name,q.from.last_name].filter(Boolean).join(' ').replace(/[\r\n]/g,' ').slice(0,80)||'Nhân viên';
 const at=Date.now(),id=createHash('sha256').update(ticket+':'+step).digest('hex').slice(0,32);
 const saved=await record(rpc,{id,type:'kitchenStep',step,branch:sale.branch,order:sale.id,source:'telegram',actor:String(q.from.id),name,at});
 if(!saved){await answer('Đã cập nhật');return 'ignored'}
 const status=names[step]+' · '+name+' · '+new Date(at).toLocaleTimeString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
 await answer(names[step]);
 const markup=keyboard(ticket,step);
 if(step<3)markup.inline_keyboard.unshift([{text:status.slice(0,60),callback_data:q.data}]);
 await send('editMessageReplyMarkup',{chat_id:chat,message_id:m.message_id,reply_markup:markup}).catch(()=>console.warn('QV_KITCHEN_EDIT_FAILED'));
 const text=invoiceLabel(sale.code,sale.pos?.display?.invoicePrefix)+' · '+status;
 for(const target of [env.TELEGRAM_MANAGER_CHAT_ID,chat])await send('sendMessage',{chat_id:target,text}).catch(()=>console.warn('QV_KITCHEN_STATUS_UNCONFIRMED'));
 return 'ok';
}
