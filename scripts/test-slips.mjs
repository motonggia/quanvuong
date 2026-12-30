import assert from 'node:assert/strict';
import {describeSlip,renderSlip,slipHTML,words,titles} from '../server/slips.js';
import {writeFileSync} from 'node:fs';
import sharp from 'sharp';
assert.equal(words(375500),'Ba trăm bảy mươi lăm nghìn năm trăm đồng.');
assert.equal(words(1000001),'Một triệu không trăm lẻ một đồng.');
assert.equal(Object.keys(titles).length,18);
const db={journal:[{type:'fund',branch:'a',id:'cash',kind:'bank',name:'Tài khoản CHI • 0002',opening:500000}],branches:[{id:'a',name:'Bếp minh họa'}],ledger:{sales:[]}};
const base={at:Date.parse('2026-06-15T09:30:00+07:00'),branch:'a',actor:'Quản trị viên mẫu',id:'sample'};
const cases=[
 ['CB',{type:'free',sku:'SP-01',before:8,after:7,note:'Cấp bù 1 kg, 0đ'}],
 ['PC',{type:'expense',party:'Nhà cung cấp mẫu',note:'Mua nguyên liệu',amount:375500,from:'cash',document:'MH-002'}],
 ['NK',{type:'inbound',lines:[{name:'Trứng sống',quantity:120,unit:'quả'},{name:'Hành khô',quantity:5,unit:'kg'}]}],
 ['PT',{type:'income',party:'Khách hàng mẫu',amount:1250000,note:'Thu khác',to:'cash'}],
 ['DC',{type:'orderEdit'}],['HDH',{type:'orderCancel'}],['NB',{type:'transfer',amount:100}],['DK',{type:'fund',opening:0}],['DS',{type:'count'}],['CN',{type:'bill'}],['QT',{type:'close',bps:5500}],['DCT',{type:'adjust'}],['XK',{type:'outbound'}],['KK',{type:'inventory'}],['SX',{type:'production'}],['HH',{type:'loss'}],['CK',{type:'move'}]
];
for(const [kind,data] of cases){
 const d=describeSlip(db,{...base,...data},1,kind==='PC'?[{},{}]:[]);
 assert.equal(d.kind,kind);
 const html=slipHTML(d,true);
 assert.ok(!/NaN|undefined/.test(html));
 assert.ok(html.includes('QUANVUONG.ONLINE'));
 if(!['CB','PC','NK','PT'].includes(kind))continue;
 const png=await renderSlip(d,true),m=await sharp(png).metadata();
 assert.equal(m.width,1120);assert.ok(m.height>=1588&&png.length<2900000);
 if(process.argv.includes('--save'))writeFileSync('/workspace/shared/downloads/'+kind+'.png',png);
 console.log('PASS PNG',kind,m.width,m.height);
}
