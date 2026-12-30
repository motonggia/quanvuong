import {SolarDate} from '@nghiavuive/lunar_date_vi';
import {readSheet} from './google-sheets.js';

export const tab='LOI_CHUC';
export const fallback='Chúc bạn ngày mới nhiều niềm vui, mọi việc thuận lợi!';
const pad=n=>String(n).padStart(2,'0');
const key=(d,m)=>pad(d)+'/'+pad(m);
const safeText=(v,size)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,size):'';
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function wishFor(rows,now=Date.now()){
 const local=new Date(+now+7*3600000);
 const day=local.getUTCDate(),month=local.getUTCMonth()+1,year=local.getUTCFullYear();
 const solar=key(day,month);
 const lunar=new SolarDate({day,month,year}).toLunarDate();
 const priorities=[['Ngày cụ thể',solar+'/'+year]];
 if(!lunar.leap_month)priorities.push(['Âm lịch',key(lunar.day,lunar.month)]);
 priorities.push(['Dương lịch',solar],['Ngày thường','']);
 for(const [type,k] of priorities){
  const pool=rows.filter(([kind,date])=>kind===type&&String(date??'').trim()===k).map(r=>safeText(r[2],220)).filter(Boolean);
  if(pool.length)return pool[Math.floor(+local/86400000)%pool.length];
 }
 return fallback;
}
let saved,loading;
export async function readWishes(){
 if(!process.env.GOOGLE_SHEETS_ID)return [];
 if(saved&&saved.until>Date.now())return saved.rows;
 if(!loading)loading=readSheet(tab+'!A2:C').then(({values=[]})=>{
  saved={rows:values,until:Date.now()+300000};
  return values;
 }).finally(()=>{loading=null});
 return loading;
}
export async function greeting(db,user,read=readWishes,now=Date.now()){
 let timer;
 const profile=async()=>{
  try{return (await db.prepare('SELECT display_name FROM accounts WHERE username=?').bind(user.username).first())?.display_name}
  catch{return ''}
 };
 const wishes=async()=>{
  try{return wishFor(await Promise.race([read(),new Promise(resolve=>{timer=setTimeout(()=>resolve([]),1600)})]),now)}
  catch{return fallback}
  finally{clearTimeout(timer)}
 };
 const [name,wish]=await Promise.all([profile(),wishes()]);
 const display=safeText(name,80);
 return '<strong>Xin chào '+escape(display&&display!==user.username?display:'bạn')+'!</strong><span>'+escape(wish)+'</span>';
}
