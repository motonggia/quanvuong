import assert from 'node:assert/strict';
export async function configureLots(rpc,config){
 const {version,data}=await rpc({op:'master'});
 assert(data.branches.some(b=>b.active&&b.id===data.branch));
 const before=JSON.stringify(data);
 for(const pair of config.pairs){
  function item(name,kind,extra,create){
   const rows=data.items.filter(i=>i.name.normalize().toLowerCase().startsWith(name.toLowerCase()));
   assert(rows.length<=1);
   if(!rows.length&&create){
    const sku=kind==='product'?'SP':'NL';
    let n=1;
    while(data.items.some(i=>i.sku.toUpperCase()===sku+n))n++;
    const row={sku:sku+n,name,kind,active:true,unit:'kg',...extra};
    data.items.push(row);
    return row;
   }
   const i=rows[0];
   assert(i?.active&&i.kind===kind&&i.unit==='kg');
   if(create)assert(i.name.toLowerCase()===name.toLowerCase()&&(!extra.price||extra.price===i.price));
   return i;
  }
  const m=item(pair.material,'material',{},pair.create);
  const p=item(pair.product,'product',{menu:pair.menu,price:pair.price,step:1},pair.create);
  assert(!p.recipe?.length&&(!p.lotSource||p.lotSource===m.sku));
  p.batchMode=true;
  p.lotSource=m.sku;
 }
 if(before!==JSON.stringify(data)){
  await rpc({op:'save_master',version,data,actor:'Codex 48',reason:'48 – Liên kết gạo theo lô và bổ sung danh mục đã duyệt'});
  const check=await rpc({op:'master'});
  assert.deepEqual(check.data.items,data.items);
 }
 return true;
}
