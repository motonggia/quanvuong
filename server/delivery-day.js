// UUIDv8 layout for checkout: YYYYMMDD + 90 random bits. The bridge commits
// the request key atomically with the order. Older UUIDv4 orders have no date.
export function deliveryDay(key){
 const m=/^(20\d{2})(\d{2})(\d{2})-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.exec(key);
 if(!m)return null;
 const day=m.slice(1).join('-'),ms=Date.parse(day+'T00:00:00Z');
 if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==day)throw Error('INVALID_DATE');
 return day;
}
export function vietnamDay(now=new Date()){
 return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(now);
}
