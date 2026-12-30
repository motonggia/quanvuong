import {createHmac,createHash} from 'node:crypto';
import {googleRpc} from './google-data.js';

const kinds={inbound:'📥 Phiếu nhập kho',income:'💰 Phiếu thu',expense:'💸 Phiếu chi',order:'🧾 Đơn hàng'};
const hash=b=>createHash('sha256').update(b).digest('hex');
const max=12*1024*1024;
export function records(db,kind){
 const all=[...(db.ledger.events||[]),...db.journal];
 const reversed=new Set(all.filter(v=>v.type==='adjust').map(v=>v.ref));
 const rows=kind==='order'?db.ledger.sales:kind==='inbound'?db.inbound:all.filter(v=>{
  if(reversed.has(v.id))return false;
  return kind==='income'?['receipt','income','accept','capital'].includes(v.type)||v.type==='payment'&&v.to:
   ['expense','purchase','supplier','remit'].includes(v.type)||v.type==='payment'&&v.from;
 });
 return rows.slice().reverse().map(v=>({
  id:v.id,label:[v.day,v.code||v.id,v.amount!=null?Number(v.amount).toLocaleString('vi-VN')+'đ':'',v.note].filter(Boolean).join(' · ').slice(0,190),
  key:hash(JSON.stringify([kind,v.id,v.amount,v.day,v.branch])).slice(0,20)
 }));
}

export async function optimize(input){
 if(!input.length||input.length>max)throw Error('SIZE');
 const {default:sharp}=await import('sharp');
 const jsQR=(await import('jsqr')).default;
 const image=sharp(input,{limitInputPixels:24000000,failOn:'error'});
 const meta=await image.metadata();
 if(!['jpeg','png','webp'].includes(meta.format)||meta.pages>1)throw Error('FORMAT');
 const scan=async img=>{
  const {data,info}=await img.rotate().flatten({background:'#fff'}).toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true});
  return jsQR(new Uint8ClampedArray(data.buffer,data.byteOffset,data.length),info.width,info.height)?.data;
 };
 const qr=await scan(image.clone());
 // Keep original resolution. Only accept compression that preserves the decoded QR.
 for(const options of [{quality:85,smartSubsample:true},{lossless:true}]){
  const b=await image.clone().rotate().webp(options).toBuffer();
  if(b.length>=input.length)break;
  if(b.length<=3000000&&(!qr||await scan(sharp(b))===qr))return {bytes:b,format:'webp'};
 }
 if(input.length>3000000)throw Error('SIZE');
 return {bytes:input,format:meta.format};
}
export async function download(file,send,env){
 if(file.file_size>max)throw Error('SIZE');
 const result=await send('getFile',{file_id:file.file_id});
 if(!/^(photos|documents)\/[\w.-]+$/.test(result.file_path)||result.file_size>max)throw Error('BAD_FILE');
 const res=await fetch('https://api.telegram.org/file/bot'+env.TELEGRAM_BOT_TOKEN+'/'+result.file_path,{redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!res.ok||Number(res.headers.get('content-length'))>max)throw Error('DOWNLOAD');
 const chunks=[];let size=0;
 for await(const chunk of res.body){
  size+=chunk.length;if(size>max)throw Error('SIZE');chunks.push(chunk);
 }
 return Buffer.concat(chunks);
}

export async function voucher({m,callback,chatId,env,send,rpc=googleRpc,read=download,intro="",extra=[],compact=false}){
 const original=m||callback?.message?.reply_to_message;
 const file=original?.photo?.at(-1)||original?.document;
 const id=original?.message_id;
 const respond=(text,rows=[])=>send(callback?'editMessageText':'sendMessage',{
  chat_id:chatId,text,reply_markup:{inline_keyboard:rows},
  ...(callback?{message_id:callback.message.message_id}:{reply_parameters:{message_id:id}})
 });
 if(callback)await send('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{});
 if(!file?.file_unique_id||!file.file_id||!id||String(original.from?.id)!==chatId||
  !Number.isInteger(original.date)||Math.abs(Date.now()/1000-original.date)>86400)
  return respond('Không tìm thấy ảnh hoặc yêu cầu đã hết hạn. Vui lòng gửi lại ảnh.');
 if(original.document&&!['image/jpeg','image/png','image/webp'].includes(file.mime_type))return respond('Vui lòng gửi ảnh JPG, PNG hoặc WebP.');
 if(file.file_size>max)return respond('Ảnh vượt 12 MB. Vui lòng gửi ảnh nhỏ hơn.');
 const sign=s=>createHmac('sha256',env.TELEGRAM_WEBHOOK_SECRET).update(JSON.stringify([chatId,id,file.file_unique_id,s])).digest('base64url').slice(0,16);
 const btn=(text,s)=>({text,callback_data:'vc:'+s+':'+sign(s)});
 const cancel=[btn('Hủy','cancel')];
 let cmd='menu';
 if(callback){
  const [,s,sig]=callback.data.split(':');
  if(sig!==sign(s))return respond('Yêu cầu không hợp lệ. Vui lòng gửi lại ảnh.');
  cmd=s;
 }
 if(cmd==='cancel')return respond('Đã hủy. Không lưu chứng từ.');
 if(cmd==='menu'&&compact)return respond(intro,[...extra,[btn('Chỉ lưu chứng từ','menu')]]);
 if(cmd==='menu')return respond(intro+'Đã nhận ảnh. Nếu đây là hóa đơn chi, hãy chọn Trả lời trên ảnh hóa đơn và gửi ảnh chuyển khoản để tự đối chiếu.\n\nNếu chỉ lưu một ảnh, chọn giao dịch bên dưới.',[...extra,...Object.entries(kinds).map(([k,v])=>[btn(v,k+'.0')]),cancel]);
 const [kind,action,key]=cmd.split('.');
 if(!Object.hasOwn(kinds,kind))throw Error('KIND');
 const list=records(await rpc({op:'f11_read'}),kind);
 const back=[btn('Đổi loại','menu'),...cancel];
 if(/^\d+$/.test(action)){
  const i=Number(action),page=list.slice(i,i+6);
  const rows=page.map(r=>[btn(r.label.slice(0,60),kind+'.pick.'+r.key)]);
  const nav=[];
  if(i)nav.push(btn('Trang trước',kind+'.'+(i-6)));
  if(i+6<list.length)nav.push(btn('Trang sau',kind+'.'+(i+6)));
  return respond(kinds[kind]+(page.length?' · Chọn giao dịch':' · Chưa có giao dịch'),[...rows,...(nav.length?[nav]:[]),back]);
 }
 const r=list.find(x=>x.key===key);
 if(!r)return respond('Giao dịch đã thay đổi. Chọn lại.',[back]);
 if(action==='pick')return respond(kinds[kind]+'\n'+r.label+'\nChỉ lưu ảnh, không ghi tiền hay xác nhận thanh toán.',[[btn('Xác nhận lưu',kind+'.save.'+key)],[btn('Chọn lại',kind+'.0'),...cancel]]);
 if(action!=='save')throw Error('ACTION');
 const input=await read(file,send,env);
 const {bytes,format}=await optimize(input);
 const result=await rpc({op:'voucher_save',actor:'tg:'+chatId,kind,ref:r.id,label:r.label,sourceHash:hash(input),format,data:bytes.toString('base64')});
 return respond((result.duplicate?'Đã lưu trước đó':'Đã lưu chứng từ')+' · '+kinds[kind]+'\n'+r.label+'\n'+Math.ceil(input.length/1024)+' KB → '+Math.ceil(bytes.length/1024)+' KB');
}
