const transient=new Set(['BRIDGE_HTTP','BRIDGE_RESPONSE','BRIDGE_ERROR','BUSY','TimeoutError','AbortError','fetch failed','ECONNRESET','ETIMEDOUT','EPIPE','Connection terminated unexpectedly','Connection terminated due to connection timeout','timeout exceeded when trying to connect']);
export function reason(error){
 const code=error?.code||error?.cause?.code||error?.message;
 return transient.has(code)?code.replaceAll(' ','_'):/^(?:BRIDGE|POS|STOCK|INVALID|UNAUTHORIZED|DAY|MISSING|ORDER|SWITCH|ERR_MODULE|ENOENT|FUND)[A-Z_0-9]{0,45}$/.test(code)?code:error?.name==='TimeoutError'?'TimeoutError':'UNKNOWN';
}
export async function readPos(stage,read){
 if(!['master','pos_menu','f11_read','session'].includes(stage))throw Error('POS_READ_ONLY');
 const start=Date.now();
 for(let i=0;;i++){
  try{return await read()}
  catch(error){
   const retry=i<2&&Date.now()-start<15000&&[error?.code,error?.cause?.code,error?.message,error?.name].some(v=>transient.has(v));
   console.warn('QV_POS_READ',stage,reason(error),retry?'retry':'stop');
   if(!retry)throw error;
   await new Promise(r=>setTimeout(r,350*(i+1)));
  }
 }
}
