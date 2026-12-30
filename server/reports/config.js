import {catalog} from './catalog.js';
export const daily={'06:00':'BC01','14:00':'BC02','22:00':'BC03'};
export const configOf=db=>{
 const saved=db.journal.findLast(x=>x.type==='reportConfig')?.config;
 const reports=Object.fromEntries(Object.entries(daily).map(([slot,code])=>[code,saved?.reports?.[code]??{
  ai:false,enabled:true,slots:[slot],weekdays:[1,2,3,4,5,6,7],targets:['owner','group','stock-group']
 }]));
 return {thresholds:saved?.thresholds||{},reports};
};
const allowed=new Set(Object.values(catalog).flatMap(r=>r.sections.flat()).map(l=>l.match(/^!(\w+)/)?.[1]).filter(Boolean));
export function validate(c){
 const require=v=>{if(!v)throw Error('INVALID_REPORT_CONFIG')};
 const object=(x,keys)=>require(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k)));
 object(c,['reports','thresholds']);
 object(c.thresholds,[...allowed]);
 for(const t of Object.values(c.thresholds)){
  object(t,['warning','critical']);
  require(Number.isSafeInteger(t.warning)&&Number.isSafeInteger(t.critical)&&t.warning>0&&t.critical>=t.warning);
 }
 object(c.reports,Object.keys(catalog));
 for(const [code,r] of Object.entries(c.reports)){
  object(r,['ai','enabled','slots','weekdays','targets']);
  require(!Object.hasOwn(r,'ai')||typeof r.ai==='boolean');
  require(typeof r.enabled==='boolean'&&(!r.enabled||(r.slots?.length===1&&daily[r.slots[0]]===code)));
  for(const [items,test] of [[r.slots,x=>typeof x==='string'&&/^([01]\d|2[0-3]):(00|30)$/.test(x)],
    [r.weekdays,x=>Number.isInteger(x)&&x>=1&&x<=7],[r.targets,x=>['owner','group','stock-group'].includes(x)]]){
   require(Array.isArray(items)&&(!r.enabled||items.length)&&items.every(test)&&new Set(items).size===items.length);
  }
 }
 require(JSON.stringify(c).length<30000);
 return c;
}
