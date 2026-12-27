const menus={
 chao:{title:"CHÁO TĂNG LỰC",items:[["Cháo Sườn Sụn","50.000đ"],["Cháo Bào Ngư","100.000đ"],["Cháo Óc Heo (1 óc)","70.000đ"],["Cháo Óc Heo (2 óc)","99.000đ"],["Cháo Kê Gà","120.000đ"],["Cháo Hàu","Đang cập nhật"],["Cháo Tôm Nõn","Đang cập nhật"]]},
 xoi:{title:"XÔI TĂNG LỰC",items:[["Xôi Ruốc","20K"],["Xôi Trứng Ốp","20K"],["Xôi Thịt Kho","20K"],["Xôi Ruốc + Trứng Ốp + Thịt Kho","30K"],["Xôi Sườn Hầm Pate","50K"],["Xôi Chả Mực (2 miếng)","60K"],["Xôi Thịt Má Đào (Kho)","60K"],["Xôi Thịt Đông","60K"]]}
};
const d=document.querySelector("#detail"),c=document.querySelector("#dialog-content");let trigger;
document.querySelectorAll("[data-menu]").forEach(b=>b.addEventListener("click",()=>{trigger=b;const m=menus[b.dataset.menu];c.replaceChildren();const h=document.createElement("h2");h.textContent=m.title;c.append(h);const dl=document.createElement("dl");for(const [name,price] of m.items){const row=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=name;dd.textContent=price;row.append(dt,dd);dl.append(row)}c.append(dl);const p=document.createElement("p");p.textContent="Thực đơn tham khảo, cần xác nhận trước khi công bố.";c.append(p);d.showModal()}));
document.querySelectorAll("[data-policy]").forEach(b=>b.addEventListener("click",()=>{trigger=b;c.replaceChildren();const h=document.createElement("h2"),p=document.createElement("p");h.textContent=b.dataset.policy==="privacy"?"Chính sách":"Điều khoản";p.textContent="Nội dung đang được cập nhật và sẽ công bố sau khi xác nhận.";c.append(h,p);d.showModal()}));d.querySelector(".close").addEventListener("click",()=>d.close());d.addEventListener("click",e=>{if(e.target===d)d.close()});d.addEventListener("close",()=>trigger?.focus());
const links=[...document.querySelectorAll('nav a[href^="#"]')];links.forEach(a=>a.addEventListener("click",()=>{links.forEach(b=>b.classList.remove("active"));a.classList.add("active")}));if("IntersectionObserver" in window){const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){links.forEach(a=>{const active=a.hash==="#"+entry.target.id;a.classList.toggle("active",active);if(active)a.setAttribute("aria-current","location");else a.removeAttribute("aria-current")})}},{rootMargin:"-25% 0px -55% 0px"});links.forEach(a=>observer.observe(document.querySelector(a.hash)))}

// UI01: sticky header is not a reliable anchor target when scrolled.
document.querySelectorAll('[data-home]').forEach(a=>a.addEventListener('click',e=>{
 if(e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
 e.preventDefault();history.replaceState(null,'',location.pathname+location.search);
 window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 links.forEach(b=>{b.classList.remove('active');b.removeAttribute('aria-current')});
}));
links.forEach(a=>a.addEventListener('click',()=>links.forEach(b=>b===a?b.setAttribute('aria-current','location'):b.removeAttribute('aria-current'))));

/* Clearly labeled simulated orders; never creates or reads real orders. */
(()=>{
 const toast=document.createElement('aside');
 toast.className='qv-order-demo';
 toast.setAttribute('aria-label','Thông báo đơn hàng minh họa');
 toast.innerHTML='<div class="qv-order-demo-symbol"><svg class="qv-order-demo-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 7h16l1 14H3L4 7Z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/></svg><span class="qv-order-demo-sample">MẪU</span></div><div class="qv-order-demo-copy"><div class="qv-order-demo-title">ĐƠN HÀNG MỚI</div><div class="qv-order-demo-name"></div><div class="qv-order-demo-phone"></div><div class="qv-order-demo-note"></div></div><button type="button" class="qv-order-demo-close" aria-label="Đóng thông báo">×</button>';
 toast.inert=true;
 document.body.append(toast);
 const names=Object.values(menus).flatMap(menu=>menu.items.map(item=>item[0]));
 const sampleNames=["Nguyễn","Trần","Lê","Phạm","Hoàng","Vũ","Đặng","Bùi","Đỗ","Ngô"].flatMap(f=>["Minh Anh","Thanh Hà","Thu Trang","Quang Huy","Đức Anh","Hoàng Nam","Ngọc Linh","Phương Thảo","Tuấn Anh","Khánh Linh","Bảo Ngọc","Hải Nam","Thùy Dương","Gia Hân","Minh Đức","Hồng Nhung","Anh Tú","Mai Phương","Hữu Thành","Thanh Tâm"].map(g=>f+' '+g));
 let next,hide,last=-1,disabled=false;
 function dismiss(){clearTimeout(hide);toast.classList.remove('is-visible');toast.inert=true;}
 function stop(){clearTimeout(next);dismiss();}
 function schedule(){clearTimeout(next);if(disabled||document.hidden)return;next=setTimeout(show,5000+Math.floor(Math.random()*15001));}
 function show(){if(disabled||document.hidden)return;if(d.open){schedule();return;}let index=Math.floor(Math.random()*names.length);if(index===last)index=(index+1)%names.length;last=index;toast.querySelector('.qv-order-demo-name').textContent=sampleNames[Math.floor(Math.random()*sampleNames.length)];toast.querySelector('.qv-order-demo-phone').textContent='xxx.xxx.'+String(Math.floor(Math.random()*10000)).padStart(4,'0');toast.querySelector('.qv-order-demo-note').textContent=names[index];toast.inert=false;toast.classList.add('is-visible');hide=setTimeout(dismiss,3000);schedule();}
 toast.querySelector('button').addEventListener('click',()=>{disabled=true;stop();});
 function refresh(){stop();schedule();}
 document.addEventListener('visibilitychange',refresh);schedule();
})();
