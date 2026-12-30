import {money,stamp} from './reports/format.js';
import {chatCache,readChat} from './assistant-cache.js';

const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d').replace(/[^a-z0-9]+/g,' ').trim();
const number=n=>n.toLocaleString('vi-VN');
const local='QUÁN VUÔNG · ';
export function fixedAnswer(text){
 const q=norm(text);
 if(/^(xin chao|chao|hello|hi|chao ban|ban la ai|gioi thieu (quan|quan vuong))$/.test(q))return 'Mình là trợ lý QUÁN VUÔNG của chủ quán. Bạn có thể hỏi giá món, tồn kho, đơn và doanh thu hôm nay. Gõ /menu để xem các nút.';
 if(/^(huong dan|tro giup|cach dung bot|mo menu|menu quan ly|bot lam duoc gi)$/.test(q))return 'Mở /menu trong chat riêng. Chọn tác vụ, trả lời trực tiếp câu hỏi của bot và kiểm tra phiếu trước khi xác nhận. /help mở hướng dẫn.';
 if(/phan quyen|ai duoc (phep )?(ghi so|dung bot|mo menu)/.test(q))return 'Chỉ chủ quán có menu quản trị 24 nút trong chat riêng. /menu trong nhóm gửi menu về chat riêng. Nhóm nhận báo cáo và thông báo theo phân quyền.';
 if(/lich (gui )?bao cao|bao cao (luc|may gio|gui khi nao)/.test(q))return 'Giờ Việt Nam · BC01 lúc 06h, BC02 lúc 14h, BC03 lúc 22h. Các báo cáo khác xem theo yêu cầu trong /soquy.';
 if(/^(huong dan |cach |lam sao de )?(nhap kho|kiem ke|phan biet nhap kho va kiem ke)( nhu the nao| the nao)?$/.test(q))return '/nhapkho cộng thêm hàng. /kiemke đặt lại số tồn thực tế. Kiểm tra số lượng trước khi xác nhận.';
 if(/^(huong dan |cach )?(lap phieu chi|ghi chi|doi chieu so du|nhap so du dau ky)( the nao)?$/.test(q))return '/dauky tạo số dư đầu kỳ. /phieuchi nhận hóa đơn và ảnh chuyển khoản, báo khi lệch tiền. Chủ quán xác nhận mới ghi sổ. /sodu chỉ đối chiếu.';
}
const has=(q,a)=>a&&(' '+q+' ').includes(' '+a+' ');
export function matches(q,items){
 const words=q.split(' ').filter(w=>w.length>1&&!/^(gia|mon|bao|nhieu|tien|cho|toi|con|co|ban|khong|kg|hien|tai|hom|nay|ton|kho|hang|the|nao|la|mua|may|cua|quy|cach|dat|dang|duoc|mot|bang|tinh|dong|an|gi|het|xin|xem|loai|nhung|cac)$/.test(w)&&!/^\d+$/.test(w));
 const scored=items.map(i=>{
  const names=[i.sku,i.name,i.shortName].filter(Boolean).map(norm);
  const hit=names.find(n=>has(q,n));
  const score=hit?100+hit.length:words.filter(w=>names.some(n=>has(n,w))).length;
  return {i,score};
 });
 const best=Math.max(0,...scored.map(x=>x.score));
 return scored.filter(x=>x.score>0&&(x.score>=100||x.score===best)).map(x=>x.i);
}
export function dataAnswer(text,data){
 const q=norm(text),{products,stock,orders,revenue}=data;
 const when='\nCập nhật '+stamp(data.at);
 if(/hom qua|tuan truoc|thang|ngay mai|\b20\d\d\b/.test(q))return 'Chưa xác định cho kỳ này. Dùng /soquy để xem báo cáo.'+when;
 if(/doanh thu|doanh so|bao nhieu don|may don|don hang|don hom nay/.test(q)){
  const confirmed=orders.filter(o=>o.status==='CONFIRMED');
  const lines=['Hôm nay · '+orders.length+' đơn · '+confirmed.length+' đã xác nhận','Doanh thu đơn đã xác nhận · '+money(revenue)];
  if(!/doanh thu|doanh so/.test(q))lines.push(...orders.slice(-10).reverse().map(o=>o.orderCode+' · '+money(o.amount)+' · '+(o.status==='CONFIRMED'?'Đã xác nhận':o.status)));
  return lines.join('\n')+when;
 }
 const inventory=/ton kho|\bton\b|\bcon\b|het hang|trong kho/.test(q)&&!has(q,'gia')&&!has(q,'ban');
 const items=inventory?stock:products;
 const hits=matches(q,items);
 const list=inventory?/^(xem |cho (toi )?xem )?(ton kho|kho|bao cao ton kho|ton kho hom nay|ton kho hien tai)$/.test(q):/bang gia|thuc don|menu|danh sach mon|mon nao|mon gi|cac mon|^gia ban$/.test(q);
 const selected=hits.length?hits:list?items:[];
 if(!selected.length)return 'Chưa xác định món hoặc mã hàng. Bạn có thể xem /banggia hoặc /tonkho.'+when;
 const lines=selected.map(i=>inventory?
  i.sku+' · '+i.name+' · '+(i.current==null?'Chưa xác định':number(i.current)+' '+i.unit):
  i.sku+' · '+i.name+' · '+money(i.price)+'/'+i.unit+' · Bước '+number(i.step)+' '+i.unit+' · '+(i.active?'Đang bán':'Đã ẩn'));
 const out=[];
 for(const line of lines){
  if(out.join('\n').length+line.length>3600){out.push('Xem thêm trong '+(inventory?'/tonkho':'/banggia'));break}
  out.push(line);
 }
 return out.join('\n')+when;
}
export async function answerLocal(text,rpc,env,cache){
 const fixed=fixedAnswer(text);
 if(fixed)return local+fixed;
 const q=norm(text);
 if(/so du|cong no|thu chi|loi nhuan|gia von|tai khoan|khach hang|chuyen khoan|chung tu|hoa don|so quy/.test(q)&&!/tu van|lam sao|goi y|cach |huong dan/.test(q))return local+'Dữ liệu này không nằm trong phần tra nhanh. Xem /quytien, /congno hoặc /soquy trong chat riêng.';
 const intent=/\b(gia|mon|menu|thuc don|quy cach|ton|kho|doanh thu|doanh so|don hang|don hom nay|may don|bao nhieu don|bao nhieu tien|con bao nhieu|het hang|ban khong|qv\d+|kg)\b/.test(q);
 if(/^(tu van|goi y|soan|viet |lam sao|huong dan|cach |phan tich)/.test(q)&&!/(bang gia|gia ban|ton kho|doanh thu hom nay|don hom nay)/.test(q))return null;
 if(!intent&&((!env.VERCEL&&!cache)||q.split(' ').length>8))return null;
 let storage=cache;
 try{storage??=chatCache(env)}catch{}
 if(!intent&&!storage)return null;
 const {data,last}=await readChat(rpc,storage);
 if(!data)return intent?local+'Chưa xác định. Không xác minh được nguồn dữ liệu.'+(last?'\nCập nhật gần nhất '+stamp(last):''):null;
 if(!intent&&!matches(q,data.products).length)return null;
 return local+dataAnswer(text,data);
}
