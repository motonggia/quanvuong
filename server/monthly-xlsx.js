import { deflateRawSync } from 'node:zlib';
const xmlHead='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkgRel='http://schemas.openxmlformats.org/package/2006/relationships';
function esc(v){return String(v??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;')}
const table=Uint32Array.from({length:256},(_,i)=>{let x=i;for(let j=0;j<8;j++)x=x&1?(0xedb88320^(x>>>1)):(x>>>1);return x>>>0});
function crc32(b){let x=0xffffffff;for(const v of b)x=table[(x^v)&255]^(x>>>8);return (x^0xffffffff)>>>0;}
function zip(files){
 const chunks=[],central=[];let offset=0;
 for(const [path,text] of files){
  const name=Buffer.from(path),raw=Buffer.from(text),compressed=deflateRawSync(raw),crc=crc32(raw);
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt16LE(8,8);local.writeUInt16LE(33,12);local.writeUInt32LE(crc,14);local.writeUInt32LE(compressed.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(name.length,26);
  chunks.push(local,name,compressed);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(8,10);c.writeUInt16LE(33,14);c.writeUInt32LE(crc,16);c.writeUInt32LE(compressed.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(offset,42);central.push(c,name);offset+=local.length+name.length+compressed.length;
 }
 const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...chunks,directory,end]);
}
const str=(r,v,s=0)=>'<c r="'+r+'" s="'+s+'" t="inlineStr"><is><t xml:space="preserve">'+esc(v)+'</t></is></c>';
const num=(r,v,s=0)=>'<c r="'+r+'" s="'+s+'"><v>'+v+'</v></c>';
const formula=(r,f,v,s)=>'<c r="'+r+'" s="'+s+'"><f>'+esc(f)+'</f><v>'+v+'</v></c>';
const row=(n,cells,ht)=>'<row r="'+n+'"'+(ht?' ht="'+ht+'" customHeight="1"':'')+'>'+cells.join('')+'</row>';
const styles=xmlHead+'<styleSheet xmlns="'+ns+'"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0&quot; đ&quot;"/></numFmts><fonts count="3"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="14"/><color rgb="FF111111"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD71920"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF0F0F0"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
function daySheet(day,lines,customer){
 const date=day.split('-').reverse().join('/');
 const rows=[row(1,[str('A1','QUÁN VUÔNG – ĐƠN HÀNG',1)],24),row(2,[str('A2','Ngày '+date+' | Khách hàng: '+customer)],18),row(3,['Mặt hàng','ĐVT','Số lượng','Đơn giá','Thành tiền'].map((h,i)=>str(String.fromCharCode(65+i)+'3',h,2)),24)];
 let total=0;
 for(const [i,l] of lines.entries()){
  const q=Number(l.quantity),p=Number(l.unit_price),amount=Number(l.amount),n=i+4;
  if(!Number.isSafeInteger(q*2)||q<=0||!Number.isSafeInteger(p)||p<=0||!Number.isSafeInteger(amount)||q*p!==amount)throw Error('INVALID_LINE_TOTAL');
  total+=amount; if(!Number.isSafeInteger(total))throw Error('INVALID_TOTAL');
  rows.push(row(n,[str('A'+n,l.name),str('B'+n,l.unit),num('C'+n,q,3),num('D'+n,p,4),formula('E'+n,'C'+n+'*D'+n,amount,4)],16));
 }
 const last=lines.length+3, end=last+1;
 rows.push(row(end,[str('A'+end,'TỔNG TIỀN',5),formula('E'+end,'SUM(E4:E'+last+')',total,5)],20));
 return xmlHead+'<worksheet xmlns="'+ns+'"><dimension ref="A1:E'+end+'"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A4" sqref="A4"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="16"/><cols><col min="1" max="1" width="38" customWidth="1"/><col min="2" max="2" width="12" customWidth="1"/><col min="3" max="3" width="14" customWidth="1"/><col min="4" max="5" width="20" customWidth="1"/></cols><sheetData>'+rows.join('')+'</sheetData><mergeCells count="2"><mergeCell ref="A1:E1"/><mergeCell ref="A2:E2"/></mergeCells><pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/></worksheet>';
}
export function createMonthlyWorkbook(rows,customer){
 const byDay=new Map();for(const l of rows){if(!/^\d{4}-\d{2}-\d{2}$/.test(l.day))throw Error('INVALID_DATE');if(!byDay.has(l.day))byDay.set(l.day,[]);byDay.get(l.day).push(l)}
 const days=[...byDay.keys()].sort();if(!days.length||days.length>31)throw Error('INVALID_DAY_COUNT');
 const files=[['[Content_Types].xml',xmlHead+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+days.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>'],
 ['_rels/.rels',xmlHead+'<Relationships xmlns="'+pkgRel+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
 ['xl/workbook.xml',xmlHead+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><bookViews><workbookView activeTab="0"/></bookViews><sheets>'+days.map((d,i)=>'<sheet name="'+d.split('-').reverse().join('-')+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets><calcPr calcId="191029" calcMode="auto"/></workbook>'],
 ['xl/_rels/workbook.xml.rels',xmlHead+'<Relationships xmlns="'+pkgRel+'">'+days.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(days.length+1)+'" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>'],
 ['xl/styles.xml',styles]];
 for(const [i,d] of days.entries())files.push(['xl/worksheets/sheet'+(i+1)+'.xml',daySheet(d,byDay.get(d),customer)]);
 return zip(files);
}
