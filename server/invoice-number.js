// Keep the immutable daily ledger key for lookups. All public surfaces use this label.
export function invoiceNumber(code){
 const match=typeof code==='string' && /^QV20(\d{2})(\d{2})(\d{2})-(\d{3,16})$/.exec(code);
 if(!match)throw Error('INVOICE_CODE_INVALID');
 const [,yy,mm,dd,seq]=match;
 const date='20'+yy+'-'+mm+'-'+dd;
 const time=Date.parse(date+'T00:00:00Z');
 if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==date||
    !Number.isSafeInteger(+seq)||+seq<1||String(+seq).padStart(3,'0')!==seq)throw Error('INVOICE_CODE_INVALID');
 return 'QV '+dd+mm+yy+' '+seq;
}

// Display only. Keep invoiceNumber for bank references and reconciliation.
export function invoiceLabel(code,prefix){
 const label=invoiceNumber(code);
 return typeof prefix==='string'&&/^[A-Z][A-Z0-9]{1,5}$/.test(prefix)?prefix+label.slice(2):label;
}
