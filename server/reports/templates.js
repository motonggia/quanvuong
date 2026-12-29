import {catalog} from './catalog.js';
import {money,stamp,unknown} from './format.js';
const missing='⚪ '+unknown;
const clean=s=>String(s).replace(/[\r\n\t]+/g,' ').trim();
export function status(value,threshold){
 if(!Number.isFinite(value))return '⚪';
 if(value===0)return '🔵';
 if(!threshold)return '⚪';
 return value>=threshold.critical?'🔴':value>=threshold.warning?'🟡':'🔵';
}
export function render(code,m,at,thresholds={}){
 const spec=catalog[code];
 if(!spec||spec.code!==code)throw Error('UNKNOWN_REPORT');
 const line=s=>{
  if(s.startsWith('@'))return m[s.slice(1)]?.map(clean).join('\n')||missing;
  const key=s.match(/^!(\w+) /)?.[1];
  let absent=false;
  const body=s.replace(/^!\w+ /,'').replace(/\{(\w+)\}/g,(_,k)=>{
   if(m[k]==null){absent=true;return k==='trend'?'⚪':unknown}
   return typeof m[k]==='number'&&!['notClosed','negative','zero','cancelled','processing','pendingStock'].includes(k)?money(m[k]):clean(m[k]);
  }).replace(/Chưa xác định( điểm| đơn|%|\/đơn|\/điểm)/g,unknown);
  if(key)return (absent?'⚪':status(m[s.match(/\{((?:own|partner)Short)\}/ )?.[1]||key],thresholds[key]))+' '+body;
  return absent?body.replace(/^(?:▪|🟢|🔴|🟡|🔵) /u,'⚪ '):body;
 };
 return ['QUÁN VUÔNG | '+spec.name+'\n'+stamp(at),...spec.sections.map(([title,...lines],i)=>
  ['■ '+String(i+1).padStart(2,'0')+' | '+title+' ■',...lines.map(line)].join('\n')),'QUANVUONG.ONLINE'].join('\n\n');
}
