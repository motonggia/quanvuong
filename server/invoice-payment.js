import {invoiceNumber} from './invoice-number.js';
import { generateQR } from 'vietqr';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';

const fail=()=>{throw Error('INVOICE_PAYMENT_INVALID')};
export function paymentConfig(env=process.env){
 const config={
  name:String(env.QV_PAYMENT_BANK_NAME??'').trim(),
  bin:String(env.QV_PAYMENT_BANK_BIN??'').trim(),
  account:String(env.QV_PAYMENT_ACCOUNT??'').trim(),
  holder:String(env.QV_PAYMENT_ACCOUNT_NAME??'').trim()
 };
 if(!config.name||!config.bin||!config.account||!config.holder)throw Error('INVOICE_PAYMENT_NOT_CONFIGURED');
 if(!/^\d{6}$/.test(config.bin)||(!/^\d{6,19}$/.test(config.account)&&!(config.account===env.QV_VERIFIED_VA&&/^[A-Z0-9]{6,22}$/.test(config.account)))||!/^[A-Z0-9 ]{5,50}$/.test(config.holder)||config.name.length>48)fail();
 return config;
}
export function paymentMemo(code){
 if(!/^QV20\d{6}-\d{3,}$/.test(code)||code.length>26)throw Error('INVOICE_CODE_INVALID');
 return invoiceNumber(code);
}
function tlv(s){
 const map=new Map();
 for(let i=0;i<s.length;){
  const tag=s.slice(i,i+2),len=s.slice(i+2,i+4);
  if(!/^\d{2}$/.test(tag)||!/^\d{2}$/.test(len)||map.has(tag))fail();
  i+=4;const n=Number(len);
  if(!n||i+n>s.length)fail();
  map.set(tag,s.slice(i,i+n));i+=n;
 }
 return map;
}
function crc16(data){
 let crc=0xffff;
 for(const c of Buffer.from(data,'ascii')){
  crc^=c<<8;
  for(let i=0;i<8;i++)crc=(crc&0x8000)?((crc<<1)^0x1021)&0xffff:(crc<<1)&0xffff;
 }
 return crc.toString(16).toUpperCase().padStart(4,'0');
}
export function readPaymentQR(pngBytes){
 let png;
 try{png=PNG.sync.read(Buffer.from(pngBytes));}catch{fail()}
 if(png.width>4000||png.height>4000)fail();
 const result=jsQR(new Uint8ClampedArray(png.data),png.width,png.height);
 if(!result?.data)fail();
 const raw=result.data;
 if(!/^[\x20-\x7e]+$/.test(raw)||!raw.endsWith(crc16(raw.slice(0,-4))))fail();
 const x=tlv(raw),merchant=tlv(x.get('38')??''),account=tlv(merchant.get('01')??''),extra=tlv(x.get('62')??'');
 if(x.get('00')!=='01'||x.get('01')!=='12'||x.get('53')!=='704'||x.get('58')!=='VN'||merchant.get('00')!=='A000000727'||merchant.get('02')!=='QRIBFTTA'||x.get('63')!==raw.slice(-4))fail();
 const bin=account.get('00'),accountNo=account.get('01'),amount=Number(x.get('54')),memo=extra.get('08');
 if(!/^\d{6}$/.test(bin)||!/^[A-Z0-9]{6,22}$/.test(accountNo??'')||!/^\d{1,13}$/.test(x.get('54')??'')||!Number.isSafeInteger(amount)||amount<=0||!memo)fail();
 return {bin,account:accountNo,amount,memo};
}
export async function createInvoicePayment(code,total,env=process.env){
 if(!Number.isSafeInteger(total)||total<=0||total>9999999999999)throw Error('INVOICE_TOTAL_INVALID');
 return createWirePayment(paymentMemo(code),total,env);
}
export async function createWirePayment(memo,total,env){
 if(!Number.isSafeInteger(total)||total<=0||total>9999999999999)fail();
 const c=paymentConfig(env);
 const result=await generateQR({accountNo:c.account,accountName:c.holder,acqId:c.bin,amount:total,addInfo:memo});
 const uri=result?.data?.qrDataURL;
 if(result?.code!=='00'||typeof uri!=='string'||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(uri)||uri.length>250000)fail();
 const decoded=readPaymentQR(Buffer.from(uri.split(',')[1],'base64'));
 if(decoded.bin!==c.bin||decoded.account!==c.account||decoded.amount!==total||decoded.memo!==memo)fail();
 return {...c,...(c.account===env.QV_VERIFIED_VA?{virtual:true}:{}),memo,qrDataUri:uri};
}

export function readRecipientQR(raw){
 if(!/^[\x20-\x7e]+$/.test(raw)||!raw.endsWith(crc16(raw.slice(0,-4))))fail();
 const fields=tlv(raw),merchant=tlv(fields.get('38')||''),acct=tlv(merchant.get('01')||'');
 if(fields.get('00')!=='01'||fields.get('58')!=='VN'||merchant.get('00')!=='A000000727'||merchant.get('02')!=='QRIBFTTA'||fields.get('63')!==raw.slice(-4))fail();
 return {account:acct.get('01'),bin:acct.get('00'),holder:fields.get('59')||''};
}
