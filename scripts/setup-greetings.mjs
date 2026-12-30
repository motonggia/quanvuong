import {randomInt} from 'node:crypto';
import {getSpreadsheet,sheetsRequest,readSheet} from '../server/google-sheets.js';
import {tab,fallback} from '../server/greeting.js';

export const seed=[
 ['Loại ngày','Ngày (DD/MM hoặc DD/MM/YYYY)','Câu chúc'],
 ...[fallback,'Chúc bạn một ngày nhẹ nhàng và đầy ắp tiếng cười!','Chúc bạn khởi đầu ngày mới thật vui và tràn đầy năng lượng!','Chúc bạn hôm nay gặp nhiều điều dễ thương!','Chúc bạn một ngày làm việc suôn sẻ và nhiều niềm vui!','Chúc bạn ngày mới bình an, đón nhiều tin vui!','Chúc bạn luôn giữ được nụ cười trong ngày hôm nay!','Chúc bạn có một ngày thật vui bên những người thân yêu!','Chúc bạn một ngày nhiều cảm hứng, làm gì cũng thuận lợi!','Chúc bạn ngày mới khỏe khoắn và gặp nhiều may mắn!','Chúc bạn hôm nay có thêm một điều đáng nhớ!'].map(s=>['Ngày thường','',s]),
 ...[
 ['01/01','Chúc bạn năm mới bình an, sức khỏe và nhiều niềm vui!'],
 ['14/02','Chúc bạn một ngày Valentine thật ấm áp bên người thương!'],
 ['08/03','Mừng ngày Quốc tế Phụ nữ 8/3, chúc bạn luôn được yêu thương!'],
 ['30/04','Chúc bạn và gia đình nghỉ lễ 30/4 thật vui và bình an!'],
 ['01/05','Chúc bạn ngày Quốc tế Lao động thư thái, nhiều niềm vui!'],
 ['01/06','Mừng Quốc tế Thiếu nhi, chúc cả nhà một ngày rộn rã tiếng cười!'],
 ['28/06','Chúc bạn một ngày Gia đình Việt Nam tràn đầy yêu thương!'],
 ['02/09','Mừng Quốc khánh 2/9, chúc bạn và gia đình một ngày thật vui!'],
 ['20/10','Mừng ngày Phụ nữ Việt Nam 20/10, chúc bạn một ngày ngập tràn niềm vui!'],
 ['20/11','Mừng ngày Nhà giáo Việt Nam, kính chúc thầy cô luôn mạnh khỏe và hạnh phúc!'],
 ['24/12','Chúc bạn một đêm Giáng sinh an lành và ấm áp!'],
 ['25/12','Chúc bạn Giáng sinh vui vẻ bên những người thân yêu!']
 ].map(r=>['Dương lịch',...r]),
 ...[
 ['01/01','Chúc mừng năm mới, chúc bạn và gia đình an khang, vạn sự như ý!'],
 ['02/01','Mùng hai Tết, chúc bạn một năm nhiều may mắn, cả nhà vui khỏe!'],
 ['03/01','Mùng ba Tết, chúc bạn năm mới thuận buồm xuôi gió!'],
 ['15/01','Chúc bạn Tết Nguyên Tiêu bình an, nhiều điều như ý!'],
 ['10/03','Nhân ngày Giỗ Tổ Hùng Vương, chúc bạn và gia đình bình an, mạnh khỏe!'],
 ['05/05','Chúc bạn một ngày Tết Đoan Ngọ vui khỏe bên gia đình!'],
 ['15/07','Chúc bạn và gia đình một mùa Vu Lan ấm áp, bình an!'],
 ['15/08','Chúc bạn một mùa Trung thu trọn vẹn niềm vui đoàn viên!'],
 ['23/12','Ngày ông Công ông Táo, chúc gia đình bạn luôn ấm áp, sum vầy!']
 ].map(r=>['Âm lịch',...r])
];
export async function setupGreetings(metadata=getSpreadsheet,write=sheetsRequest,read=readSheet){
 const book=await metadata();
 if(book.properties.title!=='QUAN_VUONG_DATABASE')throw Error('WRONG_SPREADSHEET');
 if(!book.sheets.some(s=>s.properties.title===tab)){
  const sheetId=randomInt(1,2**30);
  const requests=[
   {addSheet:{properties:{sheetId,title:tab,gridProperties:{frozenRowCount:1,columnCount:3,rowCount:500}}}},
   {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},rows:seed.map(row=>({values:row.map(stringValue=>({userEnteredValue:{stringValue}}))})),fields:'userEnteredValue'}},
   {repeatCell:{range:{sheetId,startColumnIndex:1,endColumnIndex:2},cell:{userEnteredFormat:{numberFormat:{type:'TEXT'}}},fields:'userEnteredFormat.numberFormat'}},
   ...[150,238,650].map((pixelSize,i)=>({updateDimensionProperties:{range:{sheetId,dimension:'COLUMNS',startIndex:i,endIndex:i+1},properties:{pixelSize},fields:'pixelSize'}}))
  ];
  await write(':batchUpdate',{method:'POST',body:JSON.stringify({requests})});
 }
 const {values=[]}=await read(tab+'!A2:C');
 return values;
}
