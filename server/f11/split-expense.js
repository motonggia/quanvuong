import {createHash} from 'node:crypto';
import {readAmount} from './conversation.js';
import {role} from './topup-core.js';
import {project,last,businessDay} from './ledger.js';
import {fundName} from './fund-labels.js';
import {issueWire,wireEnabled,publish} from './transfer-first.js';
import {similar} from './bank-review.js';
import {money} from '../reports/format.js';
import approved from '../../docs/finance-v1.1/approved.json' with {type:'json'};

const digest=s=>createHash('sha256').update(s).digest('hex').slice(0,32);
const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('đ','d');
export function splitIntent(text){
 const raw=text.trim().replace(/^\/ai\s+/i,'').replace(/\s+/g,' ');
 const q=norm(raw);
 if(!/^(?:(?:xuat|tao|lap)(?: cho (?:toi|minh))? )?(?:2|hai) (?:phieu|chu) chi\b/.test(q))return;
 const error={error:'Chưa lập phiếu. Ghi rõ số tiền mỗi phiếu và lý do, ví dụ “Xuất 2 phiếu chi không tài khoản, mỗi phiếu 200k, nội dung thưởng Tết”.'};
 if(/[?<>@]|https?:|\b(?:otp|pin|mat khau|huy|dung lai|vi du)\b/.test(q)||q.length>400)return error;
 const parts=raw.split(/\b(?:nội dung|noi dung|lý do|ly do)\s*[:：]?\s*/iu);
 if(parts.length!==2)return error;
 const note=parts[1].trim().replace(/^(?:là|la)\s+/iu,'').replace(/[.]$/,'');
 const head=norm(parts[0]).replace(/^(?:(?:xuat|tao|lap)(?: cho (?:toi|minh))? )?(?:2|hai) (?:phieu|chu) chi[ ,.]* /,'').trim();
 const m=head.match(/^(?:ko|khong|k)(?: co)? (?:so )?(?:tai khoan|stk)[ ,.]+(.+?)\s*[,.]*$/);
 if(!note||note.length>90||/\d{8}/.test(note))return error;
 const value=m?.[1]??head.replace(/^bo so chi\s+/,'');
 const unit=value.trim().match(/^(?:moi phieu (.+)|(.+?)\s*(?:\/\s*phieu| (?:mot|1|moi) phieu))$/);
 const token=(unit?.[1]||unit?.[2]||value).replace(/[,.]+$/,'').trim();
 if(!unit&&!/^\d+([.,]\d+)*(?:\s*(?:dong|vnd|d|trieu|tr|nghin|ngan|k))?$/.test(token))return error;
 const amount=readAmount(token);
 if(!amount||!Number.isSafeInteger(amount*2))return error;
 return {note,amount,clarify:!unit,propose:!m||/\bchu chi\b/.test(q)};
}

// Only a private owner message can create a draft. The callback carries no amounts.
export async function splitExpense(ctx){
 const {env,send,chatId,rpc,m,callback}=ctx;
 if(!wireEnabled(env)||String(env.TELEGRAM_MANAGER_CHAT_ID)!==chatId)return false;
 const cb=callback?.data?.match(/^sp:([a-f0-9]{32}):(\d+):(\w+)$/);
 const intent=!cb&&m?.text&&!m.reply_to_message&&!m.forward_origin&&!m.via_bot&&!m.quote&&!m.external_reply&&!m.sender_chat&&splitIntent(m.text);
 if(!cb&&!intent)return false;
 const actor='tg:'+chatId,key=cb?.[1]||digest('split:'+actor+':'+m.message_id);
 const step=Number(cb?.[2]||0),op=cb?.[3]||'start';
 const cache=x=>rpc({op:'tg_book_state',actor,key,...x});
 const say=async(text,rows=[])=>{
  await send('sendMessage',{chat_id:chatId,text,protect_content:true,reply_markup:{inline_keyboard:rows}});
  return true;
 };
 if(intent?.error)return say(intent.error);
 const stale=()=>say('Lựa chọn đã hết hạn hoặc đã xử lý. Kiểm tra /phieucho trước khi lập lại.');
 if(cb)await send('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{});
 const batch=[];
 let issuing=false;
 try{
  const s=cb?await cache({read:true}):{...intent,category:'other',at:Date.now()};
  if(!s||s.done||step!==(s.step||0)||Date.now()-s.at>600000)return stale();
  const save=stage=>cache({expected:step,next:{...s,step:step+1,stage}});
  const button=(text,cmd)=>({text,callback_data:'sp:'+key+':'+(step+1)+':'+cmd});
  const stop=[button('Hủy nháp','stop')];
  let total=s.amount*2;
  if(op==='stop'||op==='rewrite'){
   s.done=true;await save('done');
   return say(op==='stop'?'Đã hủy nháp. Chưa ghi sổ.':'Đã bỏ nháp. Gửi lại câu đã sửa số tiền hoặc nội dung.');
  }
  if(s.clarify){
   if(op==='start'){
    await save('amount');
    const v=money(s.amount);
    return say(['Bạn muốn lập 2 phiếu chi không có số tài khoản?',s.note,v+' là số tiền mỗi phiếu hay tổng cả hai?','Chưa lập phiếu.'].join('\\n'),
     [[button(v+'/phiếu · Tổng '+money(total),'each')],...(s.amount%2===0?[[button('Tổng '+v+' · '+money(s.amount/2)+'/phiếu','sum')]]:[]),[button('Sửa câu lệnh','rewrite'),...stop]]);
   }
   if(s.stage!=='amount'||!['each','sum'].includes(op)||op==='sum'&&s.amount%2)return stale();
   if(op==='sum')s.amount/=2;
   total=s.amount*2;s.clarify=false;s.count=2;
  }
  if(op==='start'||op==='back'){
   await save('choose');
   return say(['■ PHIẾU CHI ■',s.note,'Tổng '+money(total)+' · Không có số tài khoản',s.propose?'Bạn muốn lập phiếu chi không có số tài khoản theo cách nào?':'Bạn muốn gộp hay tách phiếu?'].join('\n'),
    [[button('1 phiếu · '+money(total),'one')],[button('2 phiếu · '+money(s.amount)+'/phiếu','two')],[button('Sửa câu lệnh','rewrite'),...stop]]);
  }
  if(s.stage==='choose'&&['one','two'].includes(op))s.count=op==='one'?1:2;
  if(![1,2].includes(s.count))return stale();
  const db=await rpc({op:'f11_read'});
  const funds=db.branches.filter(b=>b.active).flatMap(b=>project(db,b.id).funds.filter(f=>role(f)==='CHI').map(f=>({...f,label:b.name+' · '+fundName(f,env)})));
  if(!funds.length)return say('Chưa có quỹ CHI. Chưa lập phiếu.');
  if(!s.fund)s.fund=JSON.parse(env.QV_RECEIVING_QR||'{}').fund||(funds.length===1?funds[0].id:null);
  if(s.stage==='fund'&&/^f\d+$/.test(op))s.fund=s.options[Number(op.slice(1))];
  const fund=funds.find(f=>f.id===s.fund);
  if(!fund||op==='fund'){
   s.options=funds.map(f=>f.id);await save('fund');
   return say('Chọn quỹ CHI',[...funds.map((f,i)=>[button(f.label,'f'+i)]),stop]);
  }
  const rows=db.journal.filter(x=>x.branch===fund.branch);
  const cats=(last(rows,'categories')?.categories||db.categories||approved.categories).filter(x=>['other','operation','periodic'].includes(x.id)&&x.active!==false);
  if(s.stage==='cat'&&/^c\d+$/.test(op))s.category=s.options[Number(op.slice(1))];
  const category=cats.find(c=>c.id===s.category);
  if(!category||op==='cat'){
   if(!cats.length)return say('Chưa có loại chi phù hợp. Chưa lập phiếu.');
   s.options=cats.map(c=>c.id);await save('cat');
   return say('Chọn loại chi',[...cats.map((c,i)=>[button(c.name,'c'+i)]),stop]);
  }
  const amount=total/s.count,after=fund.balance-total;
  const near=similar(db,{branch:fund.branch,from:fund.id,amount});
  const ids=Array.from({length:s.count},(_,i)=>digest(key+':'+i));
  const existing=d=>d.journal.filter(e=>e.type==='wireRequest'&&ids.includes(e.input?.id));
  const same=rows.some(r=>r.type==='wireRequest'&&r.plan.from===fund.id&&r.plan.amount===amount&&r.plan.note===s.note&&!ids.includes(r.input?.id)&&!rows.some(e=>e.wireId===r.id&&e.type!=='wireCheck'));
  const signature=digest(JSON.stringify([fund.id,fund.label,fund.balance,category,near?.id,same,s.count,businessDay(Date.now(),approved)]));
  const preview=[s.count+' phiếu chi × '+money(amount)+' · Tổng '+money(total),s.note,category.name,fund.label,'Dự kiến '+money(fund.balance)+' → '+money(after),'QR chỉ chứa nội dung CK · Chưa ghi sổ',...(near||same?['🟡 Có khoản tương tự. Kiểm tra trước khi duyệt.']:[]),...(after<0?['🔴 Dự kiến âm quỹ']:[])].join('\n');
  if(op!=='approve'&&op!=='again'||s.stage!=='review'&&s.stage!=='warn'||signature!==s.signature){
   s.signature=signature;await save('review');
   return say(preview,[[button('Duyệt '+s.count+' phiếu','approve')],[button('Đổi quỹ','fund'),button('Đổi loại chi','cat')],[button('Gộp / tách','back'),button('Sửa câu lệnh','rewrite')],stop]);
  }
  if(after<0||near||same){
   if(s.stage==='review'&&op==='approve'){await save('warn');return say(preview,[[button('Xác nhận lần hai','again')],stop])}
   if(op!=='again'||s.stage!=='warn')return stale();
  }else if(op!=='approve'||s.stage!=='review')return stale();
  if(existing(db).length)return stale();
  s.done=true;await save('done');issuing=true;
  let current=db;
  for(const id of ids){
   if(current!==db&&project(current,fund.branch).funds.find(f=>f.id===fund.id)?.balance!==fund.balance)throw Error('BALANCE_CHANGED');
   const input={id,revision:current.revision,branch:fund.branch,from:fund.id,type:'expense',amount,category:category.id,note:s.note,confirmed:true,document:'QV-'+id,intake20:businessDay(Date.now(),approved),review:near?.id};
   await issueWire({...ctx,memoOnly:true,batch},input,current);
   current=await rpc({op:'f11_read'});
   if(!existing(current).some(p=>p.input.id===id))throw Error('NOT_VERIFIED');
  }
  return true;
 }catch(e){
  if(e.message==='STALE_PROMPT')return stale();
  if(issuing){
   const db=await rpc({op:'f11_read'}).catch(()=>null);
   const codes=db?.journal.filter(e=>e.type==='wireRequest'&&[digest(key+':0'),digest(key+':1')].includes(e.input?.id)).map(e=>e.code);
   return say('Chưa xác nhận đủ phiếu. '+(codes?.length?'Đã lập '+codes.join(', ')+'. ':'')+'Kiểm tra /phieucho trước khi lập thêm. Chưa ghi sổ.');
  }
  return say('Chưa xác minh được thông tin phiếu. Chưa ghi sổ.');
 }finally{publish(rpc,env,...batch)}
}
