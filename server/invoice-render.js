import {collectionEnv} from './invoice-routing.js';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import { renderInvoiceV116 } from './invoice-v1_16.js';
import { createInvoicePayment } from './invoice-payment.js';

// No external URLs, script, or live customer data are sent to the browser. All assets are embedded.
export async function buildInvoiceArtifacts(invoice,{env=process.env,formats=['pdf','png'],verifyLayout=true}={}){
 const bank=await createInvoicePayment(invoice.code,invoice.total,collectionEnv(invoice.id,env));
 const html=renderInvoiceV116({...invoice,bank});
 let browser;
 try{
  browser=await puppeteer.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:true,timeout:30000});
  const page=await browser.newPage();
  await page.setViewport({width:560,height:794,deviceScaleFactor:3});
  await page.setRequestInterception(true);
  page.on('request',req=>req.url().startsWith('data:')||req.url()==='about:blank'?req.continue():req.abort());
  await page.setContent(html,{waitUntil:'load',timeout:15000});
  await page.evaluate(()=>document.fonts.ready);
  const layout=await page.evaluate(()=>{
   const sheet=document.querySelector('.sheet'),table=document.querySelector('.items'),total=document.querySelector('.total');
   const overflow=[...sheet.querySelectorAll('td,.customer .value,.pay .details span')].filter(e=>e.scrollWidth>e.clientWidth+2||e.scrollHeight>e.clientHeight+2).length;
   const box=sheet.getBoundingClientRect(),t=table.getBoundingClientRect(),tot=total.getBoundingClientRect(),footer=sheet.querySelector('footer').getBoundingClientRect();
   return {width:box.width,height:box.height,rows:table.tBodies[0].rows.length,overflow,tableFits:t.bottom<=tot.top+1,footerFits:footer.bottom<=box.bottom+1};
  });
  if(verifyLayout&&(layout.rows!==18||layout.overflow||!layout.tableFits||!layout.footerFits))throw Error('INVOICE_LAYOUT_OVERFLOW');
  const result={layout};
  if(formats.includes('pdf'))result.pdf=Buffer.from(await page.pdf({preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false,timeout:15000}));
  if(formats.includes('png'))result.png=Buffer.from(await (await page.$('.sheet')).screenshot({type:'png',timeout:15000}));
  return result;
 }finally{if(browser)await browser.close()}
}
