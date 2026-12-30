import {money} from '../reports/format.js';

export function suffix(f,env){
 if(f.kind!=='bank')return '';
 let value=f.last4;
 if(value==null){
  try{value=JSON.parse(env?.QV_BANK_SUFFIXES||'{}')?.[f.id]}catch{return ''}
 }
 return typeof value==='string'&&/^\d{4}$/.test(value)?value:'';
}
export function fundName(f,env){
 const tail=suffix(f,env);
 return tail?f.name+' • '+tail:f.name;
}
export const fundLine=(f,env)=>fundName(f,env)+' · '+money(f.balance);
const norm=x=>x.normalize().trim().toLowerCase();
export function resolveFund(funds,key,env){
 if(!key)return null;
 const hits=funds.filter(f=>f.id===key||suffix(f,env)===key||norm(f.name)===norm(key)||norm(fundName(f,env))===norm(key));
 return hits.length===1?hits[0].id:null;
}
