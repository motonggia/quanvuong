import {splitExpense} from './split-expense.js';
import {conversation,readAmount,namedDebts} from './conversation.js';
import {contacts,savePayee} from './directory.js';
import {issueWire,bankEntry,wireEnabled} from './transfer-first.js';
import {similar,warning} from './bank-review.js';
import {createHash} from 'node:crypto';
import {token20} from './photo20.js';
import {googleRpc} from '../google-data.js';
import {money} from '../reports/format.js';
import {command,project,last} from './ledger.js';
import {finance11} from './service.js';
import {fundName,suffix} from './fund-labels.js';
import {parseTopup,role} from './topup-core.js';
import {voucher} from '../vouchers.js';
import {manageRows} from './manage20.js';
import approved from '../../docs/finance-v1.1/approved.json' with {type:'json'};

const menus={
 in:{sale:'Thu bán hàng',debt:'Thu công nợ',capital:'Chủ quán bổ sung quỹ',transfer:'Nhận chuyển nội bộ',income:'Thu khác'},
 out:{purchase:'Mua hàng trả ngay',bill:'Trả công nợ nhà cung cấp',operation:'Chi vận hành',periodic:'Chi định kỳ',transfer:'Chuyển nội bộ',other:'Chi khác'}
};
const idFor=s=>createHash('sha256').update(s).digest('hex').slice(0,32);
const amount=s=>parseTopup(s.replace(/(?:đ|vnd)$/i,'').trim().replace(/^(\d{1,3}(?:,\d{3})+)$/,v=>v.replaceAll(',',''))+' | OK')?.value;
const valid=s=>s&&s.length<=90&&!/[<>\r\n]/.test(s);
export async function intake({m,callback,chatId,send,env,rpc=googleRpc,image,modelFetch}){
 if(chatId!==String(env.TELEGRAM_MANAGER_CHAT_ID))return false;
 if(!image&&await splitExpense({m,callback,chatId,send,env,rpc}))return true;
 let text=m?.text?.trim()||'',parent=m?.reply_to_message;
 let reply=parent?.from?.is_bot&&String(parent.from.id)===env.TELEGRAM_BOT_TOKEN.split(':')[0]&&parent.text?.match(/#QVT ([\w-]{14}):(\d+)/);
 const edit=text.match(/^sửa (?:thành|số tiền thành)\s+(\d[\d.,]*\s*(?:tr|triệu|k|nghìn|ngàn|đ|vnd)?)$/iu);
 if(edit&&parent?.from?.is_bot&&String(parent.from.id)===env.TELEGRAM_BOT_TOKEN.split(':')[0]&&String(parent.chat?.id)===chatId){
  reply=parent.reply_markup?.inline_keyboard?.flat().map(b=>b.callback_data?.match(/^tc:([\w-]{14}):(\d+):fix$/)).find(Boolean);
  if(reply)text=edit[1];
 }
 const cb=callback?.data?.match(/^tc:([\w-]{14}):(\d+):(\w+)$/);
 const line=!parent&&text.match(/^(?:(?:thu|chi|nạp|chuyển)\s+)?(\d[\d.,]*\s*(?:tr|k|đ|vnd)?)(?:\s+(.+))?$/i);
 let natural;
 if(!image&&!reply&&!cb&&!parent){
  try{natural=await conversation({m,chatId,env,send,rpc,modelFetch})}
  catch{await send('sendMessage',{chat_id:chatId,text:'Chưa xác minh được sổ. Chưa lập phiếu.'});return true}
  if(natural===true)return true;
 }
 if(!natural&&!image&&!reply&&!cb&&(!line||!amount(line[1])))return false;
 const actor='tg:'+chatId,user={id:actor,owner:true},key=(cb||reply)?.[1]||token20(env,'tc:'+m.message_id);
 const step=Number((cb||reply)?.[2]||0);
 const state=data=>rpc({op:'tg_book_state',actor,key,...data});
 const say=async(text,rows=[],force=false)=>{
  await send('sendMessage',{chat_id:chatId,text,reply_markup:force?{force_reply:true}:{inline_keyboard:rows}});
  return true;
 };
 const stale=()=>say('Phiếu đã đổi hoặc hết hạn. Kiểm tra sổ trước khi nhập lại.');
 try{
  if(cb)await send('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{});
  const s=step?await state({read:true}):natural||image||{value:amount(line[1]),memo:valid(line[2])?line[2]:''};
  if(!s||step&&(s.step!==step||s.done))return stale();
  if(edit&&reply&&s.entry){delete s.entry;s.field="value";s.natural=true;delete s.warned}
  const save=()=>state({expected:step,next:{...s,step:step+1}});
  const show=async(title,rows=[],field='')=>{
   s.field=field;
   await save();
   const buttons=rows.map(row=>row.map(([text,op])=>({text,callback_data:op==='add24'?'dir:add:'+key+'_'+(step+1):'tc:'+key+':'+(step+1)+':'+op})));
   if(image&&!field)return voucher({m,env,send,chatId,rpc,intro:title,extra:buttons,compact:true});
   return say(title+(field?'\n#QVT '+key+':'+(step+1):''),buttons,!!field);
  };
  const back=[['Quay lại','back'],['Hủy','stop']];
  let action=cb?.[3]||'';
  if(action==='stop'||reply&&/^hủy$/i.test(text)){s.done=true;await save();return say('Đã hủy nháp. Chưa ghi sổ.')}
  const inlineKinds=['purchase','operation','periodic','other'];
  if(s.inline&&action==='back'){delete s.kind;delete s.entry;delete s.suggestion}
  if(s.inline&&!s.kind&&!reply&&!inlineKinds.includes(action)){
   if(s.partner?.once&&!s.choice){
    if(!['store','once'].includes(action))return show([money(s.value),s.partner.name,s.partner.bank+' • '+s.partner.tail,'Lưu tài khoản này vào danh bạ?'].join('\\n'),[[['Lưu vào danh bạ','store'],['Chỉ dùng lần này','once']],[['Hủy','stop']]]);
    if(action==='store')s.partner=await savePayee(s.partner,env,rpc);
    s.choice=action;
   }
   if(inlineKinds.includes(s.suggestion))s.kind=s.suggestion;
   else return show([s.partner?.name||'Phiếu chi',s.partner?s.partner.bank+' • '+s.partner.tail:'',money(s.value)+' · Chọn loại chi'].join('\\n'),[...Object.entries(menus.out).filter(([k])=>inlineKinds.includes(k)).map(([k,v])=>[[v,k]]),[['Hủy','stop']]]);
  }
  if(s.inline&&Object.hasOwn(menus.out,action)){
   if(['transfer','bill'].includes(action)||s.partner?.once&&!s.choice)return stale();
   s.kind=action;
   if(!s.memo)return show('Nhập lý do chi hoặc gõ Hủy.',[],'purpose');
  }
  if(action==='fix'||!s.value&&!reply)return show('Nhập số tiền hoặc gõ Hủy.',[],'value');
  if(reply){
   if(s.field==='value'){
    if(!readAmount(text))return say('Số tiền không hợp lệ. Trả lời lại tin vừa rồi.');
    s.value=readAmount(text);
   }else if(s.field==='purpose'){
    if(!valid(text)||/\d{8}/.test(text))return show('Nhập lý do ngắn, tối đa 90 ký tự, không chứa số tài khoản.',[],'purpose');
    s.memo=text;s.purpose=true;
   }else if(s.field==='details'){
    const [ref,note,...extra]=text.split('|').map(x=>x.trim());
    if(ref&&!/^[\w./-]{2,80}$/.test(ref)||extra.length||note&&!valid(note))return say('Kiểm tra mã và nội dung rồi trả lời lại.');
    s.reference=ref.toUpperCase();s.memo=note||'';
   }else if(s.field==='partner'){
    const [name,bank,tail,...extra]=text.split('|').map(x=>x.trim());
    if(!valid(name)||!valid(bank)||/\d{5}/.test(name+bank)||!/^\d{4}$/.test(tail)||extra.length)return say('Trả lời lại bằng Tên | Ngân hàng | 4 số cuối.');
    s.partner={name,bank,tail};s.remember=true;
   }else return stale();
  }
  const quick=s.natural&&(!step||s.field==='value')&&action!=='back';
  if(quick&&!s.kind)action=s.dir;
  if(action==='back')delete s.natural;
  if(!quick&&(!step||action==='back'||s.field==='value')){
   for(const k of ['dir','kind','fund','source','debt','partner','remember','entry','skip','matched','options','partners','warned','purpose','memoOnly'])delete s[k];
   const title=['■ GIAO DỊCH MỚI ■','▪ Số tiền · '+money(s.value),s.stamp,s.reference,s.recipient,s.bank,s.tail&&'▪ Đuôi tài khoản đọc từ ảnh · '+s.tail,s.memo,s.warning,'🟡 Thu hay Chi? Chưa ghi sổ.'].filter(Boolean).join('\n');
   return show(title,[[['🟢 THU','in'],['🔴 CHI','out']],[['Sửa số tiền','fix'],['Hủy','stop']]]);
  }
  if(['in','out'].includes(action)){
   s.dir=action;
   return show(money(s.value)+' · Chọn loại '+(action==='in'?'thu':'chi'),[...Object.entries(menus[action]).map(([k,v])=>[[v,k]]),back]);
  }
  const db=await rpc({op:'f11_read'});
  if(action==='yes'||action==='again'){
   if(!s.entry||s.entry.revision!==db.revision||s.entry.type==='topupDraft')return stale();
   if(s.negative&&action==='yes'){s.warned=true;return show('🔴 Số dư sẽ âm. Xác nhận lần hai?',[[['Xác nhận lần hai','again']],back])}
   if(s.negative&&!s.warned)return stale();
   s.done=true;await save();
   if(wireEnabled(env)&&bankEntry(db,s.entry))return await issueWire({rpc,env,chatId,send,memoOnly:s.memoOnly,once:s.partner?.once?s.partner:undefined},s.entry);
   await finance11(rpc,user,'telegram',s.entry,true);
   return say('Đã ghi sổ · '+money(s.value)+'\n/quytien',manageRows(s.entry.id,s.photo20));
  }
  if(Object.hasOwn(menus[s.dir]||{},action))s.kind=action;
  const kind=s.kind,label=menus[s.dir]?.[kind],incoming=s.dir==='in';
  if(!label)return stale();
  const top=['capital','transfer'].includes(kind);
  const accounts=db.branches.filter(b=>b.active).flatMap(b=>project(db,b.id).funds.filter(f=>!f.archived).map(f=>({...f,branchName:b.name})));
  const options=accounts.filter(f=>s.inline?f.kind==='bank'&&role(f)==='CHI':!top||role(f)==='CHI');
  if(s.natural&&!s.fund){
   const cash=/tiền mặt|tien mat/i.test(s.memo);
   const candidates=options.filter(f=>cash?f.kind==='cash':role(f)===(incoming&&!top?'THU':'CHI'));
   if(candidates.length===1)s.fund=candidates[0].id;
   if(cash&&!candidates.length)return show('Chưa có quỹ tiền mặt.',[back]);
  }
  const pick=(list,title,field)=>{
   if(!list.length)return show('Chưa có '+title+'. Chưa ghi sổ.',[back]);
   s.options=list.map(x=>x.id);s.select=field;
   return show('Chọn '+title,[...list.map((x,i)=>[[x.title||x.branchName+' · '+fundName(x,env),'pick'+i]]),back]);
  };
  if(/^pick\d+$/.test(action)&&s.options){s[s.select]=s.options[Number(action.slice(4))];delete s.options}
  if(!s.fund&&options.length===1&&(!s.tail||!incoming||suffix(options[0],env)===s.tail))s.fund=options[0].id;
  const f=options.find(x=>x.id===s.fund);
  if(!f)return pick(options,(s.tail&&incoming?'quỹ nhận, kiểm tra lại đuôi '+s.tail:'quỹ giao dịch'),'fund');
  const branch=f.branch,{rows,obligations}=project(db,branch);
  if(kind==='capital'&&wireEnabled(env)&&!s.purpose)return show('Bổ sung quỹ · '+money(s.value)+' · '+fundName(f,env)+'\nNhập lý do nạp quỹ hoặc gõ Hủy. Nội dung chuyển khoản do bot tạo.',[],'purpose');
  const sources=accounts.filter(x=>x.branch===branch&&role(x)==='THU');
  if(kind==='transfer'&&sources.length===1)s.source=sources[0].id;
  const source=sources.find(x=>x.id===s.source);
  if(kind==='transfer'&&!source)return pick(sources,'quỹ THU cùng cơ sở','source');
  const due=obligations.filter(x=>x.due>0&&({sale:['sale'],debt:['sale','receivable'],bill:['bill']}[kind]||[]).includes(x.type));
  if(s.natural&&!s.debt){
   const named=namedDebts(due,s.memo);
   if(named.length===1)s.debt=named[0].id;
  }
  const debt=due.find(x=>x.id===s.debt);
  if(['sale','debt','bill'].includes(kind)&&!debt)return pick(due.map(x=>({...x,title:(x.code||x.note||x.id)+' · '+money(x.due)})),'khoản còn nợ','debt');
  if(debt&&s.value>debt.due)return show('🔴 Vượt số còn nợ '+money(debt.due),[[['Sửa số tiền','fix']],back]);
  if(action==='details'||f.kind!=='bank'&&!s.reference)return show((f.kind==='bank'?'Mã chuyển khoản (có thể để trống)':'Mã chứng từ')+' | Nội dung (tùy chọn)\nHoặc gõ Hủy.',[],'details');
  if(!top&&f.kind==='bank'){
   if(action==='plain'&&wireEnabled(env)&&!s.photo20){
    s.skip=true;s.memoOnly=true;delete s.partner;delete s.matched;
   }
   if(action==='partner'||action==='skip'||action.startsWith('use'))delete s.memoOnly;
   if(action==='partner'){delete s.partner;delete s.matched;delete s.skip;return show('Tên đối tác | Ngân hàng | 4 số cuối\nChỉ lưu khi xác nhận ghi sổ. Hoặc gõ Hủy.',[],'partner')}
   if(action==='skip'){s.skip=true;delete s.partner;delete s.matched}
   const saved=new Map();
   for(const r of rows)if(r.partner20&&!r.partner20.contact&&r.partner20.dir===s.dir&&!rows.some(x=>x.ref===r.id&&x.type==='adjust'&&!x.newAmount)){
    const p=r.partner20;saved.set(JSON.stringify([p.name,p.bank,p.tail]),p);
   }
   const directory=incoming?[]:contacts(db,env);
   const partners=[...saved.values()].filter(p=>!directory.some(x=>x.tail===p.tail&&x.bank===p.bank)).concat(directory);
   const norm=x=>x?.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('đ','d').replace(/[^a-z0-9]+/g,' ').trim();
   if(s.natural&&!s.partner&&!s.skip&&!action.startsWith('use')&&!incoming){
    const phrase=' '+norm(s.memo)+' ';
    const hits=directory.filter(p=>[p.name,p.holder].some(n=>norm(n).length>=2&&phrase.includes(' '+norm(n)+' ')));
    if(hits.length===1)s.partner=hits[0];
   }
   if(s.natural&&incoming&&debt&&!s.partner)s.skip=true;
   const matches=partners.filter(p=>!incoming&&s.tail===p.tail&&(!s.bank||norm(s.bank)===norm(p.bank))&&(!s.recipient||norm(s.recipient)===norm(p.name)));
   if(!directory.length&&partners.filter(p=>p.tail===s.tail).length===1&&matches.length===1&&!s.partner&&!s.skip&&!action.startsWith('use')){
    s.partner=matches[0];
    s.matched=true;
   }
   if(action.startsWith('use')&&s.partners)s.partner=s.partners[Number(action.slice(3))];
   if(!s.partner&&!s.skip){
    const page=action.startsWith('more')?Number(action.slice(4)):0;
    const sorted=[...directory,...partners.filter(p=>!p.contact)];
    s.partners=sorted.slice(20*page,20*page+20);
    return show('Đối tác · '+label+(s.tail?'\nẢnh có đuôi '+s.tail+'. Kiểm tra đúng bên gửi hoặc nhận.':''),[...s.partners.map((p,i)=>[[p.name+' · '+p.bank+' • '+p.tail,'use'+i]]),...(page?[[['Trang trước','more'+(page-1)]]]:[]),...(sorted.length>20*page+20?[[['Trang sau','more'+(page+1)]]]:[]),...(!incoming?[[['➕ Thêm tài khoản để tạo QR','add24']]]:[]),...(wireEnabled(env)&&!s.photo20?[[['Không có số tài khoản','plain']]]:[]),[[incoming?'Lưu tài khoản mới':'Lưu tài khoản mới · chỉ 4 số cuối','partner'],['Bỏ qua','skip']],back]);
   }
  }
  const near=similar(db,{branch,amount:s.value,reference:s.reference,from:top?source?.id:incoming?null:f.id,to:top||incoming?f.id:null});
  if(near&&(action!=='different'||s.review!==near.id)){
   s.review=near.id;
   return show(warning(near,s.value),[[['Đã ghi rồi','stop'],['Giao dịch khác','different']],back]);
  }
  const id=idFor(key+':'+step),base={...(s.invoice24&&!incoming&&!top?{invoice24:s.invoice24}:{}),branch,id,revision:db.revision,confirmed:true,...(s.photo20?{photo20:s.photo20}:{})};
  const v=s.value;
  if(top){
   const input={...base,type:'topupDraft',origin:source?.id||null,destination:f.id,value:v,reference:s.reference||'',memo:s.memo||''};
   const event=command(db,user,input,'telegram',Date.now(),approved);
   s.done=true;await save();
   await finance11(rpc,user,'telegram',input,true);
   const button=(text,op)=>({text,callback_data:'nq:'+op+':'+id});
   return say([label+' · '+money(v),s.reference,s.stamp,s.memo,'Ngày ghi sổ · '+event.day,source&&fundName(source,env)+' · '+money(source.balance)+' → '+money(source.balance-v),f.branchName+' · '+fundName(f,env)+' · '+money(f.balance)+' → '+money(f.balance+v),event.shortfall&&'🔴 Thiếu '+money(event.shortfall),'Chưa ghi sổ. Kiểm tra ngày và tiền đã nhận.'].filter(Boolean).join('\n'),[[button(wireEnabled(env)?'Đúng · Duyệt phiếu':'Đúng · Xác nhận ghi sổ','confirm'),button('Sai · Sửa','edit')],...(wireEnabled(env)&&!source&&!s.photo20?[[button('Không có số tài khoản','plain')]]:[]),[button('Chọn lại nguồn','redo'),button('Hủy','cancel')]]);
  }
  const category=(last(rows,'categories')?.categories||db.categories||approved.categories).find(c=>c.id===kind&&c.active!==false);
  const entry={...base,...(near?{review:near.id}:{}),type:debt?'payment':incoming?'income':'expense',amount:v,note:[label,s.memo].filter(Boolean).join(' · '),[incoming?'to':'from']:f.id,...(f.kind==='bank'?{bankRef:s.reference}:{}),...(debt?{ref:debt.id,expected:debt.due}:{document:s.reference||'QV-'+id,category:category?.id}),...(s.partner?.once?{party:s.partner.name}:s.partner?{partner20:{...s.partner,dir:s.dir,kind},party:s.partner.name}:{})};
  const event=command(db,user,entry,'telegram',Date.now(),approved);
  const after=f.balance+(incoming?v:-v);
  entry.intake20=event.day;s.entry=entry;s.warned=false;s.negative=after<0&&!incoming;
  return show([s.natural?(incoming?'🟢 THU':'🔴 CHI'):'',s.suggestion&&'Loại chi đề xuất · Dùng Quay lại để đổi','■ '+label.toUpperCase()+' ■',money(v)+' · '+event.day,s.stamp,s.reference,s.memo,s.memoOnly&&'Không có số tài khoản · QR chỉ chứa nội dung CK',s.partner?.holder,s.matched&&'🟡 Đối tác gợi ý theo đuôi, kiểm tra trước khi ghi',s.partner&&s.partner.name+' · '+s.partner.bank+' • '+s.partner.tail,debt&&(debt.code||debt.note||debt.id)+' · Còn nợ '+money(debt.due-v),f.branchName+' · '+fundName(f,env),money(f.balance)+' → '+money(after),'🟡 Chưa ghi sổ. Kiểm tra ngày và thông tin.'].filter(Boolean).join('\n'),[[[wireEnabled(env)&&f.kind==='bank'?'Đúng · Duyệt phiếu':'Đúng · Ghi sổ','yes'],['Sai · Sửa','details']],...(wireEnabled(env)&&f.kind==='bank'&&!s.photo20&&!s.memoOnly?[[['Không có số tài khoản','plain']]]:[]),[['Sửa số tiền','fix'],...(f.kind==='bank'?[['Sửa đối tác','partner'],['Bỏ đối tác','skip']]:[])],back]);
 }catch(e){
  return say(({BANK_CONFLICT:'🔴 Trùng giao dịch. Không ghi thêm.',DUPLICATE_DOCUMENT:'Trùng chứng từ.',DAY_CLOSED:'Ngày đã chốt.',CATEGORY_REQUIRED:'Kiểm tra danh mục tại cơ sở.'})[e.message]||'Chưa xác minh kết quả. Kiểm tra /quytien trước khi nhập lại.');
 }
}
