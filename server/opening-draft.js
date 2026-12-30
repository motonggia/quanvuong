import {createHash,createHmac} from 'node:crypto';
import {command} from './f11/ledger.js';
import {googleRpc} from './google-data.js';
import {telegramCall} from './telegram.js';

const digest=x=>createHash('sha256').update(x).digest('hex');
const reply=(status,code=200)=>Response.json({status},{status:code,headers:{'cache-control':'no-store'}});
const norm=x=>String(x).normalize('NFC').trim().toLowerCase();

// A short-lived digest pins the exact, nonce-bearing request. No journal write here.
export async function draft(request,{env=process.env,rpc=googleRpc,send=telegramCall}={}){
 const chat=String(env.TELEGRAM_MANAGER_CHAT_ID),actor='tg:'+chat;
 if(env.VERCEL_ENV!=='production'||env.QV_FINANCE11!=='true'||!env.QV_OPENING_DIGEST||
    !/^[1-9]\d{0,18}$/.test(chat)||!env.TELEGRAM_WEBHOOK_SECRET||request.method!=='POST'||
    !(Number(request.headers.get('content-length'))>0&&Number(request.headers.get('content-length'))<=2048))return reply('disabled',403);
 try{
  const raw=await request.text(),id=digest(raw);
  if(id!==env.QV_OPENING_DIGEST)return reply('denied',403);
  const {nonce,expires,branch,name,opening,observedAt}=JSON.parse(raw),now=Date.now();
  if(!/^[a-f0-9]{64}$/.test(nonce)||expires<=now||!Number.isSafeInteger(expires)||expires>now+600000||
     !Number.isSafeInteger(observedAt)||!branch||!name||/[<>\r\n]/.test(name))return reply('invalid',400);
  const db=await rpc({op:'f11_read'});
  const matches=db.branches.filter(b=>b.active&&
   (norm(b.name)===norm(branch)||norm(b.name).split(/[^\p{L}]+/u).includes(norm(branch))||norm(b.id)===norm(branch)));
  if(matches.length!==1)return reply('branch_unresolved',409);
  const b=matches[0];
  if(db.journal.some(f=>f.type==='fund'&&f.kind==='bank'))return reply('bank_requires_reconciliation',409);
  const key=id.slice(0,24),entry={id:id.slice(0,32),confirmed:true,branch:b.id,type:'fund',kind:'bank',opening,name,observedAt};
  command(db,{id:actor,owner:true},entry,'telegram',now);
  const stamp=new Date(observedAt+7*3600000).toISOString().slice(0,16).replace('T',' ');
  const preview=['SỐ DƯ ĐẦU KỲ · '+b.name,'Tạo tài khoản mới: '+name,'Số dư đầu kỳ: '+opening.toLocaleString('vi-VN')+'đ','Mốc ảnh: '+stamp+' (giờ Việt Nam)','Giờ ghi sổ được lưu riêng khi xác nhận.'].join('\n');
  const state={op:'tg_book_state',key,actor};
  if(await rpc({...state,read:true}))return reply('already_requested',409);
  const token=key+':1';
  const rows=[['Xác nhận ghi sổ','save'],['Hủy','cancel']].map(([text,a])=>{
   const sig=createHmac('sha256',env.TELEGRAM_WEBHOOK_SECRET).update(actor+'|'+chat+'|'+token+':'+a).digest('base64url').slice(0,14);
   return [{text,callback_data:'bk:'+token+':'+a+':'+sig}];
  });
  const next={stage:'confirm',step:1,opening:true,privateOpening:true,expires:Date.now()+600000,branchName:b.name,entry,preview};
  if(await rpc({...state,expected:0,next})!==true)return reply('state_failed',503);
  const sent=await send('sendMessage',{chat_id:chat,text:preview+'\nChưa ghi sổ. Hiệu lực 10 phút.',reply_markup:{inline_keyboard:rows}});
  return sent?.message_id&&String(sent.chat?.id)===chat?reply('private_draft_sent'):reply('unverified',502);
 }catch{return reply('failed',503)}
}
