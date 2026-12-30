import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runSearch} from '../search-engine.mjs';
import {assess,hasISBN} from '../batch.mjs';
const book={title:'아몬드',author:'손원평',isbn:'9788936434267'};
test('323권의 반복 제목은 한 번만 검색하고 323개 결과에 적용',async()=>{
 const entries=Array.from({length:323},(_,index)=>({...book,index}));let calls=0;
 const report=await runSearch({entries,lookup:async()=>{calls++;return {books:[book]};}});
 assert.equal(calls,1);assert.equal(report.results.size,323);assert.ok([...report.results.values()].every(r=>r.state==='ok'));
});
test('다른 응답에 이미 있는 오타 후보를 재사용해 부분 제목 호출 생략',async()=>{
 const entries=[{title:'아몬트',author:'손원펑',index:0},{...book,index:1}],calls=[];
 const report=await runSearch({entries,lookup:async title=>{calls.push(title);return {books:title==='아몬드'?[book]:[]};}});
 assert.equal(report.results.get(0).state,'typo');assert.equal(calls.length,2);
});
test('찾은 도서의 공저·역자 정보 문제로는 재검색하지 않음',async()=>{
 let calls=0;const entry={title:'12월 31일의 기억',author:'이토미쿠',index:0};
 const report=await runSearch({entries:[entry],lookup:async()=>{calls++;return {books:[{title:entry.title,author:'고향옥 / 이토 미쿠',isbn:'9788971844199 (세트) / 9791156753339'}]};}});
 assert.equal(calls,1);assert.equal(report.results.get(0).state,'review');assert.equal(report.results.get(0).reason,'coauthors');
 assert.ok(hasISBN('9788971844199 (세트) / 9791156753339'));assert.ok(hasISBN('8970571590 (2)'));
});
test('사용자 예시: 저자·역자와 공저자를 찾지 못한 책으로 분류하지 않음',()=>{
 const examples=[['어느 날, 내 죽음에 네가 들어왔다','세이카 료겐','김윤경 / 세이카 료겐','9791191043723'],['짱뚱이의 우리는 이렇게 놀았어요','오진희','오진희 / 신영식','9788961551038(세트) / 9788961550987'],['땀 흘리는 소설','김혜진 외','김세희 / 김애란 / 김혜진','9791189228361']];
 for(const [title,author,related,isbn] of examples){const result=assess({title,author},[{title,author:related,isbn}]);assert.equal(result.state,'review');assert.equal(result.titleFound,true);}
});
test('연결 실패는 오류로 구분하고 일일 한도에서는 후속 요청 중단',async()=>{
 const entries=Array.from({length:10},(_,index)=>({title:'서로 다른 책 '+index,author:'저자',index}));let calls=0;
 const report=await runSearch({entries,lookup:async()=>{calls++;throw Error('오늘의 공유 검색 한도에 도달했습니다. 내일 다시 시도해 주세요.');}});
 assert.ok(calls<=2);assert.equal(report.results.size,10);assert.ok([...report.results.values()].every(r=>r.state==='error'&&r.reason==='quota'));
});
test('동시 요청은 두 개까지만 실행',async()=>{
 let active=0,peak=0;const entries=Array.from({length:6},(_,index)=>({title:'정확한 책 '+index,author:'단독저자',index}));
 await runSearch({entries,lookup:async title=>{active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,3));active--;return {books:[{title,author:'단독저자',isbn:book.isbn}]};}});assert.equal(peak,2);
});
test('제목이 같고 단독 저자 후보가 하나면 전혀 다른 입력 저자도 수정 의심',()=>{
 assert.equal(assess({title:book.title,author:'전혀다른사람'},[book]).state,'typo');
 const result=assess({title:book.title,author:'전혀다른사람'},[book,{...book,author:'또다른저자'}]);assert.equal(result.state,'review');
});
