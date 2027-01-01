import {createHmac,createCipheriv,createDecipheriv,hkdfSync,randomBytes,randomUUID} from 'node:crypto';
import {BANKS,findBank} from 'vietqr';
import {googleRpc} from '../google-data.js';
import {download} from '../vouchers.js';
import {recognize} from '../expense-album.js';
import {readRecipientQR} from '../invoice-payment.js';

const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replaceAll('Đ','D').trim();
const key=env=>{
 const secret=env.QV_DIRECTORY_KEY||env.QV_BRIDGE_SECRET;
 if(!secret||secret.length<24)throw Error('NO_KEY');
 return hkdfSync('sha256',secret,String(env.TELEGRAM_MANAGER_CHAT_ID),'quanvuong/directory/v1',32);
};
function seal(data,id,env){
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key(env),iv);
 c.setAAD(Buffer.from(id));
 return Buffer.concat([iv,c.update(JSON.stringify(data)),c.final(),c.getAuthTag()]).toString('base64');
}
function unseal(blob,id,env){
 const b=Buffer.from(blob,'base64'),c=createDecipheriv('aes-256-gcm',key(env),b.subarray(0,12));
 c.setAAD(Buffer.from(id));c.setAuthTag(b.subarray(-16));
 return JSON.parse(Buffer.concat([c.update(b.subarray(12,-16)),c.final()]).toString());
}
const owner=env=>'tg:'+env.TELEGRAM_MANAGER_CHAT_ID;
const events=(db,env)=>db.journal.filter(r=>r.type==='payee24'&&r.actor===owner(env));
export function contacts(db,env){
 const current=new Map();
 for(const r of events(db,env))current.set(r.contact,r);
 return [...current.values()].map(r=>{
  const {name,bank,holder,account}=unseal(r.blob,r.id,env);
  const uses=db.journal.filter(e=>e.from&&e.partner20?.contact===r.contact);
  return {name,bank,holder,tail:account.slice(-4),contact:r.contact,version:r.id,uses:uses.length,last:uses.at(-1)?.at||0};
 }).sort((a,b)=>b.uses-a.uses||b.last-a.last);
}
export function recipient(db,p,env){
 const r=events(db,env).findLast(x=>x.contact===p.contact);
 if(!r||r.id!==p.version)throw Error('CONTACT_CHANGED');
 const v=unseal(r.blob,r.id,env);
 if(p.tail!==v.account.slice(-4)||p.bank!==v.bank||p.name!==v.name)throw Error('CONTACT_CHANGED');
 return v;
}
export const payeeLabel=p=>p.name+' · '+p.bank+' • '+p.tail;
function parse(v){
 const bank=findBank(v.bank);
 if(!bank||!/^\d{6,19}$/.test(v.account)||!/^\d{6}$/.test(bank.bin))throw Error('INVALID');
 const holder=norm(v.holder||'').replace(/\s+/g,' ');
 if(holder&&!/^[A-Z ]{5,50}$/.test(holder))throw Error('INVALID');
 const name=v.name||holder;
 if(name&&(!/^[^<>|\r\n]{1,60}$/.test(name)||/\d{5}/.test(name)))throw Error('INVALID');
 return {name,holder,bank:bank.shortName,bin:bank.bin,account:v.account};
}
function extract(text){
 const lines=norm(text).split('\n').map(s=>s.trim());
 const banks=BANKS.filter(b=>lines.some(l=>l.split(/[^A-Z0-9]+/).includes(norm(b.shortName))));
 const nums=[...new Set(lines.flatMap(l=>l.match(/\b\d{6,19}\b/g)||[]))];
 if(nums.length!==1||banks.length!==1)throw Error('INVALID');
 const index=lines.indexOf(nums[0]);
 const above=lines[index-1]||'';
 const plain=index>0&&/^[A-Z]{2,}( [A-Z]{2,}){1,5}$/.test(above)&&
  !/NGAN HANG|TAI KHOAN|VIET QR|VIETQR|CHUYEN TIEN/.test(above)&&
  lines[index+1]?.startsWith(norm(banks[0].shortName)+' ')?above:'';
 const holder=lines.find(l=>/^(CHU TAI KHOAN|TEN TAI KHOAN)\s*[:]/.test(l))?.split(':')[1]||plain;
 return parse({account:nums[0],bank:banks[0].bin,holder});
}
export async function picture(bytes,ocr){
 const sharp=(await import('sharp')).default;
 const scan=(await import('jsqr')).default;
 const image=sharp(bytes,{limitInputPixels:24000000}).rotate().flatten({background:'white'}).resize({width:1800,height:1800,fit:'inside',withoutEnlargement:true});
 const {data,info}=await image.toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const {width,height}=info;
 let qr=scan(new Uint8ClampedArray(data),width,height);
 // Portrait bank cards often contain a small code surrounded by logos and text.
 if(!qr&&height>width){
  const side=Math.min(width,height);
  for(const top of new Set([Math.floor((height-side)*0.25),Math.floor((height-side)/2)])){
   const crop=await sharp(data,{raw:{width,height,channels:4}}).extract({left:0,top,width:side,height:side})
    .resize(840,840).threshold(148,{greyscale:false}).toColourspace('srgb').ensureAlpha().raw().toBuffer();
   qr=scan(new Uint8ClampedArray(crop),840,840);
   if(qr)break;
  }
 }
 if(!qr){
  const [v]=await ocr([bytes],extract);
  if(!v?.account)throw Error('INVALID');
  return {...v,ocrOnly:true};
 }
 const result=readRecipientQR(qr.data);
 return parse({...result,bank:result.bin});
}
const btn=(text,op,id='')=>({text,callback_data:'dir:'+op+':'+id});
export async function directory({m,callback,chatId,env,send,rpc=googleRpc,read=download,ocr=recognize}){
 const cb=callback?.data?.match(/^dir:(\w+):([\w-]*)$/);
 const parent=m?.reply_to_message;
 const reply=parent?.from?.is_bot&&String(parent.from.id)===env.TELEGRAM_BOT_TOKEN.split(':')[0]&&parent.text?.match(/#DB ([\w-]{14})$/);
 if(chatId!==String(env.TELEGRAM_MANAGER_CHAT_ID)||!cb&&!reply&&m?.text!=='/danhba')return false;
 const actor=owner(env),op=cb?.[1],id=cb?.[2],k=reply?.[1]||id;
 const say=async(text,rows=[],force=false)=>{
  await send('sendMessage',{chat_id:chatId,text,protect_content:true,reply_markup:force?{force_reply:true}:{inline_keyboard:rows}});
  return true;
 };
 const cache=(key,s)=>rpc({op:'tg_book_state',key,actor,...s});
 const begin=async(stage,text,more={})=>{
  const code=randomBytes(11).toString('base64url').slice(0,14);
  await cache(code,{expected:0,next:{stage,step:1,...more}});
  return say(text+'\n#DB '+code,[],true);
 };
 try{
  if(cb)await send('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{});
  const db=await rpc({op:'f11_read'}),all=contacts(db,env);
  const list=(title,arr,page=0)=>{
   const rows=arr.slice(page*20,page*20+20).map(p=>[btn(payeeLabel(p),'view',p.version)]);
   if(page)rows.push([btn('Trang trước','page',String(page-1))]);
   if(arr.length>(page+1)*20)rows.push([btn('Trang sau','page',String(page+1))]);
   return say(title,[[btn('➕ Thêm tài khoản','add'),btn('Tìm kiếm','search')],[btn('Thường dùng','frequent'),btn('Lịch sử','history')],...rows]);
  };
  if(!op&&!reply||op==='page')return list('Danh bạ tài khoản · '+all.length,all,Number(id||0));
  if(op==='frequent')return list('Thường dùng',all.filter(p=>p.uses).slice(0,20));
  if(op==='history')return say(['Lịch sử thay đổi',...events(db,env).slice(-15).reverse().map(r=>{
   const v=unseal(r.blob,r.id,env);
   return new Date(r.at).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+' · '+(r.previous?'Sửa':'Thêm')+' · '+v.name+' • '+v.account.slice(-4);
  })].join('\n'),[[btn('Danh bạ','page')]]);
  if(op==='search')return begin('search','Trả lời bằng tên, ngân hàng hoặc 4 số cuối.');
  const item=all.find(x=>x.version===id);
  if(op==='view'&&item)return say(payeeLabel(item)+'\n'+item.holder+' · '+item.uses+' lần chi',[[btn('Sửa tài khoản','edit',id),btn('Danh bạ','page')]]);
  if(op==='add'||op==='edit'&&item)return begin('add','Trả lời bằng ảnh VietQR, ảnh thông tin tài khoản hoặc nhập một lần\nTên gợi nhớ | Ngân hàng | Số tài khoản | Tên chủ tài khoản',{previous:item?.version||'',resume:op==='add'&&id?.match(/^[\w-]{14}_\d+$/)?id:''});
  const s=await cache(k,{read:true});
  if(s?.step!==1)return say('Yêu cầu đã xử lý hoặc hết hạn. Mở /danhba.');
  const consume=()=>cache(k,{expected:1,next:{step:2}});
  if(op==='cancel'){await consume();return say('Đã bỏ bản nháp.')}
  const old=all.find(p=>p.version===s.previous);
  if(s.previous&&!old)return say('Thông tin đã thay đổi. Mở /danhba.');
  if(op==='save'&&s.stage==='verify'){
   const v=unseal(s.blob,k,env);
   if(all.some(p=>p!==old&&p.bank===v.bank&&recipient(db,p,env).account===v.account))return say('Tài khoản đã có trong danh bạ.');
   const uid=randomUUID();
   await consume();
   await rpc({op:'f11_append',revision:db.revision,event:{id:uid,type:'payee24',source:'telegram',branch:'directory',actor,at:Date.now(),contact:old?.contact||uid,previous:s.previous,blob:seal(v,uid,env)}});
   return say('Đã lưu '+v.name+' • '+v.account.slice(-4),s.resume?[[{text:'Chọn người nhận',callback_data:'tc:'+s.resume.slice(0,14)+':'+s.resume.slice(15)+':more0'}]]:[[btn('Danh bạ','page')]]);
  }
  if(!reply)return say('Mở /danhba để chọn lại.');
  const text=m.text?.trim()||'';
  if(s.stage==='search')return list('Kết quả tìm kiếm',all.filter(p=>norm(payeeLabel(p)+' '+p.holder).includes(norm(text))).slice(0,20));
  let v;
  if(s.stage==='add'){
   const file=m.photo?.at(-1)||m.document;
   if(file){
    try{v=await picture(await read(file,send,env),ocr)}
    catch{return say('Chưa xác minh được QR. Trả lời bằng ảnh rõ hơn hoặc nhập một dòng\nTên gợi nhớ | Ngân hàng | Số tài khoản | Tên chủ tài khoản\n#DB '+k,[],true)}
   }
   else{
    const [name,bank,account,holder,...rest]=text.split('|').map(x=>x.trim());
    if(rest.length)throw Error('INVALID');
    v=parse({name,bank,account,holder});
   }
  }else if(s.stage==='holder'){
   const [name,holder]=text.split('|').map(x=>x.trim());
   const original=unseal(s.blob,k,env);v={...parse({...original,name,holder:holder||name}),ocrOnly:original.ocrOnly};
  }else return say('Mở /danhba để thêm lại.');
  if(!v.holder){
   await consume();
   const code=randomBytes(11).toString('base64url').slice(0,14);
   await cache(code,{expected:0,next:{step:1,stage:'holder',previous:s.previous,resume:s.resume,blob:seal(v,code,env)}});
   return say((v.ocrOnly?'🟡 Chỉ đọc được chữ trên ảnh. Kiểm tra số tài khoản.\n':'')+v.bank+' • '+v.account.slice(-4)+'\nTrả lời tên chủ tài khoản hoặc Tên gợi nhớ | Tên chủ tài khoản\n#DB '+code,[],true);
  }
  await consume();
  const code=randomBytes(11).toString('base64url').slice(0,14);
  await cache(code,{expected:0,next:{step:1,stage:'verify',previous:s.previous,resume:s.resume,blob:seal(v,code,env)}});
  return say([v.ocrOnly?'🟡 Chỉ đọc được chữ trên ảnh. Kiểm tra trước khi lưu':'Kiểm tra trước khi lưu',v.name,v.bank,v.account,v.holder,'Đối chiếu tên trong ứng dụng ngân hàng.'].join('\n'),[[btn('Lưu tài khoản','save',code),btn('Hủy','cancel',code)]]);
 }catch{return say('Chưa xác minh được dữ liệu. Kiểm tra /danhba trước khi lưu lại.')}
}

export function verifyDirectory(db,env){
 const id=randomUUID();
 if(unseal(seal({ok:true},id,env),id,env).ok!==true)throw Error('DIRECTORY_KEY');
 contacts(db,env);
}
export function accountTag(number,env){
 return createHmac('sha256',key(env)).update('account:'+number).digest('hex');
}

// A one-off payee stays encrypted with the voucher and never becomes a directory suggestion.
export function inlinePayee(db,env,bank,account,name){
 const v=parse({bank:bank.replace(/\s/g,''),account,name,holder:name});
 const old=contacts(db,env).find(p=>p.bank===v.bank&&recipient(db,p,env).account===account);
 if(old&&old.holder!==v.holder)throw Error('CONTACT_CHANGED');
 if(old)return old;
 const version=randomUUID();
 return {name:v.name,holder:v.holder,bank:v.bank,tail:account.slice(-4),version,once:seal(v,version,env)};
}
export function oneOff(p,env){
 const v=unseal(p.once,p.version,env);
 if(v.account.slice(-4)!==p.tail||v.bank!==p.bank||v.name!==p.name)throw Error('CONTACT_CHANGED');
 return v;
}
export async function savePayee(p,env,rpc){
 const db=await rpc({op:'f11_read'}),v=oneOff(p,env);
 const old=inlinePayee(db,env,v.bank,v.account,v.name);
 if(old.contact)return old;
 const id=p.version;
 await rpc({op:'f11_append',revision:db.revision,event:{id,type:'payee24',source:'telegram',branch:'directory',actor:owner(env),at:Date.now(),contact:id,blob:p.once}});
 const {once,...rest}=p;
 return {...rest,contact:id};
}
