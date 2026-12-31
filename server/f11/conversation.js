// Financial data stays local. A message can only open an existing draft workflow.
import {project} from './ledger.js';
import {role,parseTopup} from './topup-core.js';
import {fundName} from './fund-labels.js';
import {money} from '../reports/format.js';
import {inlinePayee,contacts,payeeLabel,directory} from './directory.js';
import {googleRpc} from '../google-data.js';

const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('đ','d').replace(/\s+/g,' ').trim();
const words=s=>' '+norm(s).replace(/[^a-z0-9]+/g,' ').trim()+' ';
const contains=(q,name)=>words(name).trim().length>=2&&words(q).includes(words(name));
const party=x=>x.customer||x.party||x.partyId;
export const namedDebts=(list,q)=>list.filter(x=>[party(x),x.code,x.id].some(n=>contains(q,n)));
export function readAmount(s){
 const raw=norm(s).replace(/\s*(dong|vnd|d)$/,'').replace(/\s*(trieu|tr)$/,'tr').replace(/\s*(nghin|ngan|k)$/,'k');
 const v=raw.replace(/^([0-9]{1,3}(?:,\d{3})+)$/,x=>x.replaceAll(',','')).replace(/^(\d+)\.(\d{1,2})(tr|k)$/,'$1,$2$3');
 return parseTopup(v+' | OK')?.value;
}
function intent(q){
 if(/\bchi (?:sang|qua|ve) (?:quy )?thu\b/.test(q))return {error:'Chỉ hỗ trợ chuyển nội bộ từ THU sang CHI.'};
 if(/chuyen noi bo|\bthu (?:sang|qua) (?:quy |tai khoan )?chi\b/.test(q))return {dir:'out',kind:'transfer'};
 if(/bo sung (?:von|quy)|nap (?:them )?(?:tien |vao )?(?:quy|tai khoan)/.test(q))return {dir:'in',kind:'capital'};
 if(/\b(tra no|tra cong no|thanh toan no|tra nha cung cap|tra ncc|thanh toan cong no)\b/.test(q)&&!/\b(khach|thu)\b/.test(q))return {dir:'out',kind:'bill'};
 if(/\bthu\b/.test(q)&&!/\bchi\b/.test(q)||/\b(?:tra|thanh toan)\b/.test(q)&&!/\b(?:chi|mua|tra cho)\b/.test(q)&&/tien hang|khach|da tra|\d+c tra/.test(q))
  return {dir:'in',kind:/thu khac/.test(q)?'income':/ban hang|thu don/.test(q)?'sale':/cong no|tra|thanh toan|thu no|tien hang/.test(q)?'debt':null};
 if(/\b(chi|tra cho|mua|nhap hang|thanh toan)\b/.test(q))
  return {dir:'out',kind:/\b(mua|nhap)\b/.test(q)?'purchase':/dinh ky|tien thue/.test(q)?'periodic':/\b(dien|nuoc|van hanh|xang|ship|luong)\b/.test(q)?'operation':/chi khac/.test(q)?'other':null};
 return null;
}
// Only generic expense terms may leave the bot. Never send the message or payee.
async function suggestedKind(note,ctx,db){
 const q=norm(note);
 if(!q||/\b(cong no|tra no|tra nha cung cap|chuyen noi bo|hoan tien)\b/.test(q))return;
 if(/\b(thuong|chi khac)\b/.test(q))return 'other';
 const local=intent('chi '+q)?.kind;
 if(['operation','periodic','purchase'].includes(local))return local;
 const terms=q.match(/\b(?:sua chua|bao tri|bao duong|thiet bi|may moc|nguyen lieu|van chuyen|giao hang|dong goi|bao bi|thuc pham|quang cao|ve sinh|hang thang|mat bang|dat coc|phi dich vu|internet|nha bep)\b/g);
 if(!terms||!ctx.env.DEEPSEEK_API_KEY?.trim())return;
 try{
  const {askModel}=await import('./assistant.js');
  const {messageId}=await import('../telegram-finance.js');
  const result=await askModel(ctx.rpc||googleRpc,db,{id:messageId(ctx.chatId,ctx.m),branch:'system'},
   {text:'Phân loại chi từ các từ khóa sau. Chỉ trả một từ purchase (mua hàng), operation (vận hành), periodic (định kỳ), other (khác), unknown (chưa rõ). '+terms.join(', ')},
   'tg:'+ctx.chatId,ctx.env,ctx.modelFetch||fetch,'chat');
  if(['operation','periodic','purchase','other'].includes(result))return result;
 }catch{/* Keep the manual picker available. */}
}
export async function conversation(ctx){
 const {m,chatId,env,send,rpc=googleRpc}=ctx;
 if(!m?.text||m.reply_to_message||m.forward_origin||m.via_bot||m.quote||m.external_reply||m.sender_chat||chatId!==String(env.TELEGRAM_MANAGER_CHAT_ID))return;
 const raw=m.text.trim().replace(/^\/ai(?:@\w+)?\s+/i,'');
 if(raw.length<=600&&/^(tao|lap|xuat) phieu chi .*?(?:so tai khoan|stk)\b/.test(norm(raw))&&/\d{6}/.test(raw)){
  const parts=raw.split(/\s*(?:\n|[;,])\s*(?:nội dung|lý do|noi dung|ly do)\s*[:：]?\s*/iu);
  const memo=parts[1]?.trim();
  const match=parts[0].trim().match(/^(?:tạo|tao|lập|lap|xuất|xuat)\s+phi[eế]u\s+chi\s+(\d[\d.,]*\s*(?:tr|triệu|trieu|k|nghìn|ngàn|vnd|đ)?)\s+(?:(?:với|voi)\s+)?(?:số tài khoản|so tai khoan|stk)\s*:?\s*(\d{6,19})[ \t]+([a-zA-Z0-9 ]+)\s*\r?\n[ \t]*([\p{L} ]+)$/iu);
  try{
   const value=match&&readAmount(match[1]);
   if(parts.length>2||parts.length===2&&(!memo||memo.length>90||/[<>\n\r]|\d{6}/.test(memo))||!value||env.QV_TRANSFER_FIRST==='false')throw Error('INVALID');
   const db=await rpc({op:'f11_read'});
   const partner=inlinePayee(db,env,match[3],match[2],match[4].trim());
   return {value,partner,memo,suggestion:memo?await suggestedKind(memo,ctx,db):undefined,inline:true,dir:'out',natural:true};
  }catch(e){
   await send('sendMessage',{chat_id:chatId,protect_content:true,text:e.message==='CONTACT_CHANGED'?'Tên người nhận khác danh bạ. Chưa lập phiếu.':'Chưa xác minh được thông tin. Nhập số tiền, số tài khoản và ngân hàng, xuống dòng ghi tên chủ tài khoản.'});
   return true;
  }
 }
 if(raw.startsWith('/')||raw.length>600||/[<>\r\n]/.test(raw))return;
 const q=norm(raw.replace(/chị(?=\s)/giu,'nguoi'));
 if(/doanh thu|doanh so|thu chi hom|bao cao|loi nhuan|huong dan|tu van|vi du|gia su|soan tin|gia von/.test(q))return;
 const answer=async text=>{await send('sendMessage',{chat_id:chatId,text,protect_content:true});return true};
 const short=raw.match(/^chi\s+(?:cho\s+)?([\p{L} ]+?)\s+(\d[\d.,]*\s*(?:tr|triệu|k|nghìn|ngàn|vnd|đ))(?:\s+(.+))?$/iu);
 if(short&&env.QV_TRANSFER_FIRST!=='false'&&!/[?@]|\d{6}|\b(?:đừng|hủy|không|hoặc)\s/iu.test(raw)&&!/\d/.test(short[3]||'')&&!/^(?:tien|mua|tra|cho|van hanh|khac|dinh ky)\b/.test(norm(short[1]))){
  const db=await rpc({op:'f11_read'}),value=readAmount(short[2]),name=norm(short[1]);
  const hits=contacts(db,env).filter(p=>[p.name,p.holder].some(x=>norm(x)===name||norm(x).endsWith(' '+name)));
  const memo=short[3]?.trim();
  if(value&&hits.length===1&&(!memo||memo.length<=90)&&!/\b(tra no|cong no|nha cung cap)\b/.test(q)){
   const suggestion=memo?await suggestedKind(memo,ctx,db):undefined;
   if(suggestion||!memo||!/^chi cho /i.test(raw))return {value,partner:hits[0],memo,suggestion,inline:true,dir:'out',natural:true};
  }
 }
 const quick=raw.match(/^(?:(?:tạo|lập|xuất)\s+phiếu\s+)?chi\s+(\d[\d.,]*\s*(?:tr|triệu|k|nghìn|ngàn|vnd|đ)?)\s+cho\s+([\p{L} ]+?)[,; ]+\s*(?:nội dung|lý do)\s*:?\s*(.+)$/iu);
 if(quick&&env.QV_TRANSFER_FIRST!=='false'&&!/[?@]|\d{6}/.test(raw)&&quick[3].length<=90&&!/\b(huy|khong|dung lai|vi du|otp|pin|mat khau)\b/.test(q)){
  const db=await rpc({op:'f11_read'}),value=readAmount(quick[1]);
  const hits=contacts(db,env).filter(p=>[p.name,p.holder].some(x=>norm(x)===norm(quick[2])));
  if(value&&hits.length===1){
   const memo=quick[3].trim();
   return {value,partner:hits[0],memo,suggestion:await suggestedKind(memo,ctx,db),inline:true,dir:'out',natural:true};
  }
 }
 const lines=(title,list)=>answer([title,...list.slice(0,24),list.length>24?'Còn '+(list.length-24)+' mục.':''].filter(Boolean).join('\n').slice(0,3950));
 const lookup=/\b(so du|con bao nhieu|con may|con nhieu|bao nhieu tien|xem quy)\b/.test(q)&&/\b(quy|tai khoan|so du|tien mat)\b/.test(q);
 const debt=/\b(no|phai thu|phai tra)\b/.test(q)&&/\b(ai|bao nhieu|con no|xem|danh sach|nhieu nhat|cong no cua|cho toi biet)\b/.test(q);
 const book=/\b(danh ba|luu tai khoan|them tai khoan|tim tai khoan|so tai khoan|stk|tim nguoi nhan)\b/.test(q);
 if(!lookup&&!debt&&!book&&!/\b(thu|chi|chuyen|nap|bo sung|tra|thanh toan|mua|nhap hang)\b/.test(q))return;
 if(/\b(otp|pin|mat khau|password|token)\b|@|https?:/.test(q))return answer('Hãy bỏ thông tin nhạy cảm trước khi tiếp tục.');
 if(book&&!lookup){
  if(/\b(luu|them)\b/.test(q))return directory({...ctx,m:null,callback:{data:'dir:add:'},send:(method,p)=>method==='answerCallbackQuery'?Promise.resolve():send(method,p)});
  const all=contacts(await rpc({op:'f11_read'}),env);
  const hits=all.filter(p=>contains(raw,p.name)||contains(raw,p.holder)||contains(raw,p.tail));
  if(!hits.length)return directory({...ctx,m:{text:'/danhba'}});
  return lines('■ DANH BẠ ■',hits.map(payeeLabel));
 }
 if(lookup||debt){
  const db=await rpc({op:'f11_read'});
  const groups=db.branches.filter(b=>b.active);
  const selected=groups.filter(b=>contains(q,b.name));
  const views=(selected.length?selected:groups).map(b=>({...project(db,b.id),name:b.name}));
  if(lookup){
   const dir=/\bchi\b/.test(q)?'CHI':/\bthu\b/.test(q)?'THU':null;
   const list=views.flatMap(v=>v.funds.filter(f=>(!dir||role(f)===dir)&&(!q.includes('tien mat')||f.kind==='cash')).map(f=>v.name+' · '+fundName(f,env)+' · '+money(f.balance)));
   return list.length?lines('■ SỐ DƯ TRÊN SỔ ■',list):answer('Chưa xác định quỹ phù hợp.');
  }
  const payable=/toi no|phai tra|nha cung cap|\bncc\b|can tra/.test(q);
  const all=views.flatMap(v=>v.obligations.filter(o=>o.due>0&&['sale','receivable','bill'].includes(o.type)).map(o=>({...o,unit:v.name})));
  const named=namedDebts(all,raw);
  if(!named.length&&(/\b(cong no cua|con no bao nhieu)\b/.test(q))&&!/\b(ai|toi|quan)\b/.test(q))return answer('Chưa xác định đối tác có khoản nợ này. Xem /congno để đối chiếu.');
  const relevant=(named.length?named:all).filter(o=>payable?o.type==='bill':/ai (dang )?no|phai thu|khach/.test(q)?o.type!=='bill':true);
  const sums=new Map();
  for(const o of relevant){
   const key=o.unit+' · '+(o.type==='bill'?'Phải trả':'Phải thu')+' · '+(party(o)||o.code||o.id);
   const sum=(sums.get(key)||0)+o.due;
   if(!Number.isSafeInteger(sum))return answer('Chưa xác định số tiền.');
   sums.set(key,sum);
  }
  return lines(named.length?'■ CÔNG NỢ ■':'■ CÔNG NỢ TRONG SỔ THEO CƠ SỞ ■',sums.size?[...sums].sort((a,b)=>b[1]-a[1]).map(([k,v])=>k+' · '+money(v)):['Chưa tìm thấy khoản còn nợ.']);
 }
 if(/\?|\b(khong|dung|huy|hoan|xoa|sua|neu|gia dinh|bao nhieu|the nao|lam sao)\b/.test(q))return answer('Chưa lập phiếu. Bạn có thể hỏi số dư hoặc nhập yêu cầu lập phiếu cụ thể.');
 const matches=[...q.matchAll(/(?<![\w.,-])\d+(?:[.,]\d+)*\s*(?:trieu|nghin|ngan|tr|k|dong|vnd|d)\b|(?<![\w.,-])(?:\d{1,3}(?:[.,]\d{3})+|\d{4,9})(?!\w|[.,]\d)/g)];
 if(matches.length>1||/\d{10}|[-−]\s*\d|\bca thu va chi\b/.test(q))return answer('Mỗi phiếu chỉ nhập một số tiền. Chưa lập phiếu.');
 const route=intent(q);
 if(!route&&matches.length&&/\b(thu|chi|tra|thanh toan|chuyen)\b/.test(q)){
  const value=readAmount(matches[0][0]);
  if(value)return {value,memo:raw.slice(0,85)};
 }
 if(route?.error)return answer(route.error);
 if(!route)return;
 if(/\b(chi|thu)\b/.test(q)&&/\bva (thu|chi)\b/.test(q))return answer('Hãy tách mỗi khoản thu hoặc chi thành một tin.');
 if(!matches.length&&!/phieu|lap |tien |chi cho|thu no|bo sung quy/.test(q))return;
 const value=matches.length?readAmount(matches[0][0]):undefined;
 if(matches.length&&!value)return answer('Số tiền chưa rõ. Chưa lập phiếu.');
 if(/^(thu|chi|chuyen|nap)\s+[\d.,]+\s*(tr|k|d|vnd)?$/.test(q))return;
 if(route.dir==='in'&&!route.kind&&value){
  const db=await rpc({op:'f11_read'});
  const dues=db.branches.filter(b=>b.active).flatMap(b=>project(db,b.id).obligations).filter(o=>o.due>0&&['sale','receivable'].includes(o.type));
  if(namedDebts(dues,raw).length)route.kind='debt';
 }
 const memo=raw.replace(/\d{6,}/g,'').trim().slice(0,85);
 return {...route,value,memo,natural:true};
}
