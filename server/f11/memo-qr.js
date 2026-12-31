import qrcode from 'qrcode-generator';
import {PNG} from 'pngjs';
import jsQR from 'jsqr';

// Plain text only. No bank, account, amount or URL in this QR.
export function memoQR(memo){
 if(!/^QV P[TC]\d{6}8\d{6,}$/.test(memo))throw Error('INVALID_MEMO');
 const qr=qrcode(0,'M');
 qr.addData(memo,'Alphanumeric');
 qr.make();
 const n=qr.getModuleCount(),scale=10,width=(n+8)*scale;
 const image=new PNG({width,height:width});
 image.data.fill(255);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  if(!qr.isDark(y,x))continue;
  for(let row=0;row<scale;row++)for(let col=0;col<scale;col++){
   const i=4*(((y+4)*scale+row)*width+(x+4)*scale+col);
   image.data.fill(0,i,i+3);
  }
 }
 if(jsQR(image.data,width,width)?.data!==memo)throw Error('MEMO_QR_INVALID');
 return 'data:image/png;base64,'+PNG.sync.write(image).toString('base64');
}
