import {getStock} from './google-data.js';
import {getEnvironment} from './db.js';
import {messageId,foldPayload} from './telegram-finance.js';
import {invoiceNumber} from './invoice-number.js';

export async function directory(env){
 const db=env.DB||(await getEnvironment(env))?.DB;
 if(!db)throw Error('CUSTOMERS');
 const {rows}=await db.prepare('SELECT username,display_name FROM accounts WHERE role=? AND active=1 ORDER BY display_name,username').bind('customer').run();
 return rows.map(r=>({id:String(r.username),name:String(r.display_name||r.username).trim()}));
}
const norm=x=>x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\s.-]/g,'').replaceAll('đ','d');
export async function picker({action,arg,part,callback,m,env,btn,say,ask,hash,chatId,data,sales,key,retry,preview,rpc}){
 const list=await directory(env);
 const home=btn('xuatbu','Chọn lại khách');
 const menu=(page=0,query='')=>{
  const found=list.filter(c=>norm(c.name).includes(norm(query))||c.id.includes(norm(query)));
  const entries=found.slice(page*8,page*8+8).map(c=>[btn('cbuser:'+key(c.id),c.name.slice(0,44)+' • '+c.id.slice(-4))]);
  const nav=[];
  if(page)nav.push(btn('cbpage:'+(page-1),'Trước'));
  if(found.length>page*8+8)nav.push(btn('cbpage:'+(page+1),'Sau'));
  const text=(found.length?'Xuất bù 0đ · Chọn khách hàng':'Không tìm thấy khách')+'\n'+JSON.stringify({query});
  return say(text,[...entries,...(nav.length?[nav]:[]),[btn('cbfind','Tìm tên / số điện thoại'),btn('cbpick:new','Nhập tên khách khác')],[btn('capbu:quick','Cấp bù nhanh')]],foldPayload(text));
 };
 if(action==='xuatbu')return menu();
 if(action==='cbpage')return menu(+arg,JSON.parse(callback.message.text.split('\n').at(-1)).query);
 if(action==='cbfind')return ask('cbsearch','find','Nhập tên hoặc số điện thoại');
 if(action==='cbsearch')return menu(0,m.text.trim().slice(0,70));
 const payload=action==='cbuser'?null:JSON.parse((callback?.message||m.reply_to_message).text.split('\n').at(-1));
 const state=action==='cbuser'?{k:arg,id:messageId(chatId,callback.message).replaceAll('-',''),at:Date.now(),lines:[]}:
 payload.cart||payload;
 const sign=()=>hash(state).slice(0,20);
 if(Date.now()-state.at>600000||action==='cbcart'&&part!==sign()||action==='cbqty'&&arg!==sign())return retry('Lựa chọn đã đổi hoặc hết hạn.');
 const c=list.find(v=>key(v.id)===state.k);
 if(!c)return retry('Khách hàng đã thay đổi.');
 const items=data.items.filter(i=>i.active&&i.kind==='product');
 const orders=sales.filter(o=>o.customer===c.id&&o.code);
 const item=sku=>items.find(i=>i.sku===sku);
 const title=c.name+' • '+c.id.slice(-4);
 const button=(cmd,label)=>btn('cbcart:'+cmd+':'+sign(),label);
 const view=(label,rows)=>{
  const text=title+'\n'+label+'\n'+JSON.stringify(state);
  return say(text,[...rows,[home,btn('cancel','Hủy')]],foldPayload(text));
 };
 const cmd=action==='cbcart'?arg:'';
 const line=()=>state.lines.find(l=>l.sku===state.sku);
 if(cmd.startsWith('i')){
  const i=items.find(i=>key(i.sku)===cmd.slice(1));
  if(!i)return retry('Danh mục đã thay đổi.');
  state.sku=i.sku;
  if(!line()&&state.lines.length===8)return retry('Tối đa 8 món trên một phiếu.');
  if(!line())state.lines.push({sku:i.sku,quantity:1});
 }
 if(cmd==='set')return ask('cbqty',sign(),'Nhập số lượng nguyên từ 1 · '+item(state.sku).name+'\n'+JSON.stringify(state));
 if(action==='cbqty'){
  if(!/^[1-9]\d{0,5}$/.test(m.text.trim()))return ask('cbqty',sign(),'Nhập số nguyên từ 1 đến 999999\n'+JSON.stringify(state));
  line().quantity=Number(m.text);
 }
 if(cmd==='plus')line().quantity=Math.min(999999,line().quantity+1);
 if(cmd==='minus')line().quantity=Math.max(1,line().quantity-1);
 if(cmd==='remove')state.lines=state.lines.filter(l=>l.sku!==state.sku);
 if(cmd.startsWith('o')){
  state.original=orders.find(o=>key(o.id)===cmd.slice(1))?.id;
  if(!state.original)return retry('Đơn gốc đã thay đổi.');
 }
 if(cmd==='skip')delete state.original;
 const cart=state.lines.map(l=>item(l.sku).name+' × '+l.quantity+' '+item(l.sku).unit).join('\n');
 const pages=(a,p,prefix,make)=>{
  const nav=[];
  if(p)nav.push(button(prefix+(p-1),'Trước'));
  if(a.length>(p+1)*8)nav.push(button(prefix+(p+1),'Sau'));
  return [...a.slice(p*8,p*8+8).map(i=>[make(i)]),...(nav.length?[nav]:[])];
 };
 if(cmd.startsWith('d'))return view('Chọn đơn gốc',[[button('skip','Bỏ qua')],...pages(orders,+cmd.slice(1),'d',o=>button('o'+key(o.id),invoiceNumber(o.code)))]);
 const editing=(cmd==='check'&&!!line())||action==='cbqty'||cmd.startsWith('i')||cmd==='plus'||cmd==='minus';
 const choosing=(cmd==='check'&&!line())||action==='cbuser'||/^p[0-9]+$/.test(cmd)||cmd==='remove';
 const productRows=()=>[...pages(items,+cmd.slice(1)||0,'p',i=>button('i'+key(i.sku),i.name+' · '+i.unit)),...(cart?[[button('review','Xem lại')]]:[]),[btn('cbpick:'+key(c.id),'Nhập bằng chữ')]];
 if(choosing&&!cart)return view('Chọn món cấp bù',productRows());
 if(choosing||editing||cmd==='review'||cmd==='skip'||cmd.startsWith('o')){
  const o=orders.find(o=>o.id===state.original);
  if(state.original&&!o)return retry('Đơn gốc đã thay đổi.');
  const input={id:state.id,customer:c.id,lines:state.lines,reason:'Cấp bù hàng lỗi'};
  if(o)Object.assign(input,{original:o.id,code:o.code});
  if(editing||choosing){
   const controls=choosing?productRows():[
    [button('minus','−'),button('set',line().quantity+' '+item(state.sku).unit+' · Nhập số'),button('plus','+')],
    [button('remove','Bỏ món'),button('p0','Thêm món')],
    [button('review','Xem lại'),...(orders.length?[button('d0','Chọn đơn gốc')]:[])]
   ];
   const label=choosing?'Chọn món cấp bù':'Chỉnh số lượng · '+item(state.sku).name;
   try{return await preview(input,title,controls,state,label)}
   catch(e){
    if(e.message!=='COMP_STOCK')throw e;
    console.info('QV_CB_STOCK_BLOCKED');
    const stock=await rpc({op:'snapshot'}).then(getStock).catch(()=>[]);
    const info=state.lines.map(l=>{
     const i=item(l.sku),n=stock.find(r=>r.sku===l.sku)?.current;
     if(!Number.isFinite(n))return i.name+' · Chưa xác định tồn';
     const short=Math.round((l.quantity-n)*1000)/1000;
     return i.name+' · Tồn '+n+' '+i.unit+(short>0?' · Thiếu '+short+' '+i.unit:'');
    });
    return view([cart,label,...info,'🟡 Thiếu tồn hoặc chưa kiểm kê. Chưa trừ kho.'].join('\n'),[[button('check','🔒 Chưa thể xác nhận · Kiểm tra lại kho')],...controls,[home,btn('cancel','Hủy')]]);
   }
  }
  return preview(input,title,[[button('p0','Sửa món'),...(orders.length?[button('d0','Chọn đơn gốc')]:[])]],state);
 }
 return retry('Lựa chọn không còn hợp lệ.');
}
