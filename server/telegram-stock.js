import {inventory} from './reports/service.js';
import {render} from './reports/templates.js';
import {googleRpc,getStock} from './google-data.js';

export async function loadCurrentStock(){
  const {rows,items}=await googleRpc({op:'stock'});
  const bySku=new Map(items.map(i=>[i.sku,i]));
  return getStock(rows).filter(s=>bySku.has(s.sku)).map(s=>({...s,...bySku.get(s.sku)}));
}
export function stockReportMarkup(){return {inline_keyboard:[[{text:'📥 NHẬP KHO',callback_data:'nk:menu'}]]};}
export function formatStockReport(stock,now=new Date()){
 if(!Array.isArray(stock))throw Error('STOCK_UNAVAILABLE');
 return render('BC06',inventory(stock),+now);
}
