const menus={
 chao:{title:"CHÁO TĂNG LỰC",items:[]},
 xoi:{title:"XÔI TĂNG LỰC",items:[]}
};
const d=document.querySelector("#detail"),c=document.querySelector("#dialog-content");let trigger;
document.querySelectorAll("[data-menu]").forEach(b=>b.addEventListener("click",async()=>{trigger=b;const m=menus[b.dataset.menu];
 let failed=false;
 try{
  const r=await fetch('/api/orders?action=menu',{cache:'no-store'});
  if(!r.ok)throw Error();
  m.items=(await r.json()).items.filter(i=>i.menu===b.dataset.menu).map(i=>[i.name,i.price.toLocaleString('vi-VN')+'đ']);
 }catch{failed=true;m.items=[]}
 if(trigger!==b||d.open)return;
 c.replaceChildren();const h=document.createElement("h2");h.textContent=m.title;c.append(h);const dl=document.createElement("dl");for(const [name,price] of m.items){const row=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=name;dd.textContent=price;row.append(dt,dd);dl.append(row)}c.append(dl);const p=document.createElement("p");if(!m.items.length){p.textContent=failed?'Không tải được thực đơn.':'Chưa có món.';c.append(p)}d.showModal()}));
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
