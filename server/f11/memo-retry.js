import {recognize} from '../expense-album.js';

// Read each line independently. Substitutions are limited to non-digits in digit positions.
export function memoCodes(text){
 const codes=new Set();
 for(const line of text.toUpperCase().split(/\r?\n/)){
  for(const m of line.matchAll(/\bQ[ V-]*V[ -]*(PC|PT|NB)[ -]*((?:[0-9OIL|][ -]*){13,})/g)){
   const digits=m[2].replace(/[ -]/g,'').replaceAll('O','0').replace(/[IL|]/g,'1');
   if(digits[6]==='8')codes.add('QV'+m[1]+digits);
  }
 }
 return [...codes];
}
export async function rereadMemo(input){
 const {default:sharp}=await import('sharp');
 const {data,info:{width,height}}=await sharp(input,{limitInputPixels:24000000}).rotate().resize({width:1000,height:1600,fit:'inside',withoutEnlargement:true}).flatten({background:'white'}).greyscale().raw().toBuffer({resolveWithObject:true});
 const rows=[];
 let start=-1;
 // Locate text on the right half of the receipt, excluding the app header.
 for(let y=Math.floor(height*.32);y<=height;y++){
  let ink=0;
  for(let x=Math.floor(width*.42);x<width*.96;x++)if(data[y*width+x]<150)ink++;
  if(ink>=3){if(start<0)start=y;continue}
  if(start<0)continue;
  const h=y-start;
  if(h>=7&&h<=width*.085)rows.push({start,h});
  start=-1;
 }
 const crops=[];
 for(const {start,h} of rows.slice(-16)){
  const top=Math.max(0,start-3),left=Math.floor(width*.41);
  const strip=await sharp(data,{raw:{width,height,channels:1}}).extract({left,top,width:width-left,height:Math.min(height-top,h+6)}).resize(1000,84,{fit:'contain',background:'white'}).normalize().png().toBuffer();
  crops.push({input:strip,left:0,top:crops.length*106+10});
 }
 if(!crops.length)return [];
 const sheet=await sharp({create:{width:1000,height:crops.length*106,channels:3,background:'white'}}).composite(crops).png().toBuffer();
 const [codes]=await recognize([sheet],memoCodes);
 return codes;
}
