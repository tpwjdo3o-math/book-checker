import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assess,hasISBN,prepareSheet,recordText,studentGroups} from '../batch.mjs';
const isbn='9788936434267';
test('ISBN 검증과 제목·저자 동시 오타 추천, 미제공은 확인 못함',()=>{
 assert.ok(hasISBN(isbn));assert.ok(!hasISBN('9788936434260'));assert.ok(!hasISBN(''));
 const original={title:'아몬트',author:'손원펑'},book={title:'아몬드',author:'손원평',isbn};
 assert.equal(assess(original,[book]).state,'typo');assert.equal(assess(book,[book]).state,'ok');assert.equal(assess(book,[{...book,isbn:''}]).state,'unknown');
 assert.equal(assess(original,[{...book,author:'Hesse / 손원평'}]).state,'unknown');
});
test('학생별 자동 연결, 괄호 오류 보존, 한 셀 중 해당 책만 수정',()=>{
 const rows=[['번호','과목 또는 영역','학년','독서활동 상황'],['1','국어','1','다른책(저자), 아몬트(손원펑), 미완성(저자'],['1','공통','2','다른책(저자)'],['2','국어','1','다른책(저자)']];
 const sheet={sheet:'학급',merges:[],cells:rows.flatMap((row,r)=>row.map((value,c)=>({row:r+1,col:c,address:String.fromCharCode(65+c)+(r+1),value})))},data=prepareSheet(sheet);
 assert.equal(data.records.length,3);assert.equal(studentGroups(data.records).length,2);const record=data.records[0];assert.equal(record.issues.length,1);record.entries.forEach((e,i)=>e.index=i);
 assert.equal(recordText(record,new Map([[1,{title:'아몬드',author:'손원평'}]])),'다른책(저자), 아몬드(손원평), 미완성(저자');
});
test('번호 없는 기록과 다른 시트의 같은 번호를 임의로 합치지 않음',()=>{
 const r=(id,sheet,number)=>({id,sheet:{sheet},context:{studentKey:number}});
 assert.equal(studentGroups([r('1','A',''),r('2','A',''),r('3','A','1'),r('4','B','1')]).length,4);
});
