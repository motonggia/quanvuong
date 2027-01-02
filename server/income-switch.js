// Keep the original payment configuration for reprints and pre-switch vouchers.
export function route(env=process.env){
 if(!env.QV_INCOME_SWITCH)return null;
 const c=JSON.parse(env.QV_INCOME_SWITCH),old=JSON.parse(env.QV_INCOME_SETUP);
 if(!old.id||!c.id||c.id===old.id||c.oldTail!==old.tail||!c.account||c.account.slice(-4)===old.tail||c.opening!==0)throw Error('SWITCH_INVALID');
 return {...c,oldId:old.id};
}
export function incomePayment(c){
 return {...(c.virtual?{QV_VERIFIED_VA:c.account}:{}),QV_PAYMENT_BANK_NAME:c.name,QV_PAYMENT_BANK_BIN:c.bin,QV_PAYMENT_ACCOUNT:c.account,QV_PAYMENT_ACCOUNT_NAME:c.holder};
}
