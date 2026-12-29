import {invoiceNumber} from './invoice-number.js';

export function financeSummary({sales,bills,events},period=''){
 const sum=(list,amount)=>list.reduce((n,item)=>n+amount(item),0);
 const orders=sales.filter(o=>o.day.startsWith(period)),entries=events.filter(o=>o.day.startsWith(period));
 const total=kind=>sum(entries.filter(e=>e.type===kind),e=>e.amount);
 const revenue=sum(orders,o=>o.amount),cost=orders.every(o=>Number.isFinite(o.cost))?sum(orders,o=>o.cost):null;
 const due=list=>sum(list,o=>o.amount-o.paid);
 const net=method=>sum(entries.filter(e=>e.method===method),e=>['receipt','income'].includes(e.type)?e.amount:-e.amount);
 return {revenue,cost,profit:cost===null?null:revenue-cost+total('income')-total('expense'),cash:net('cash'),bank:net('bank'),
  receipts:total('receipt'),income:total('income'),expenses:total('expense'),payouts:total('supplier'),due:due(sales),payable:due(bills)};
}
export function orderLabel(sale){return sale.code?invoiceNumber(sale.code):sale.id}
export function financeView(ledger){
 const today=new Date(Date.now()+25200000).toISOString().slice(0,10);
 return {...ledger,sales:ledger.sales.map(o=>({...o,label:orderLabel(o)})),today,
  totals:[today,today.slice(0,7),''].map(period=>financeSummary(ledger,period))};
}

// Both adapters authorize the owner before calling this service.
export async function postEntry(rpc,actor,source,entry){
 if(!actor||!['portal','telegram'].includes(source)||entry?.confirmed!==true||
    !/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(entry.id)||
    (entry.method==='bank'&&!/^[A-Z0-9._/-]{2,80}$/i.test(entry.bankRef||'')))throw Error('INVALID_ENTRY');
 return rpc({op:'finance_add',entry,actor,source});
}
