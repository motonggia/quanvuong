export const unknown='Chưa xác định';
export const symbols=Object.freeze({section:'■',line:'▪',done:'✓',difference:'×',up:'↑',down:'↓',normal:'🔵',confirmed:'🟢',warning:'🟡',critical:'🔴',unknown:'⚪'});
export function money(n){
 if(n==null)return unknown;
 if(!Number.isSafeInteger(n))throw Error('INVALID_VND');
 const digits=String(Math.abs(n)),k=digits.length>6?6:digits.length>3?3:0;
 const decimals=k?digits.slice(-k).replace(/0+$/,''):'';
 return (n<0?'-':'')+(k?digits.slice(0,-k):digits)+(decimals?','+decimals:'')+(k===6?'tr':k?'k':'đ');
}
export function stamp(at){
 const s=new Date(at+25200000).toISOString();
 return s.slice(0,10).split('-').reverse().join('/')+' | '+s.slice(11,16);
}
export function chunks(text,max=2000){
 const parts=[];
 for(const section of text.split('\n\n')){
  const blocks=section.length>max?section.split('\n'):[section];
  for(const [i,block] of blocks.entries()){
   if(block.length>max)throw Error('LINE_TOO_LONG');
   const joined=parts.at(-1)+(i?'\n':'\n\n')+block;
   if(parts.length&&joined.length<=max)parts[parts.length-1]=joined;
   else parts.push(block);
  }
 }
 return parts;
}
