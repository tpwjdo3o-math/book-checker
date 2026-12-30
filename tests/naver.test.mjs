import {test} from 'node:test';import assert from 'node:assert/strict';
import {convertNaverResponse,createNaverSearch,naverSearchUrl,yes24SearchUrl} from '../naver-api.mjs';
import {runSearch,partialTitles} from '../search-engine.mjs';
import {assess,compareAuthors} from '../batch.mjs';
const isbn='9788936434267';
test('공저·역자 목록의 입력 인명, 외·띄어쓰기 차이는 일치',()=>{
 assert.ok(compareAuthors('김혜진 외','김세희 / 김혜진 / 김애란').exact);
 assert.ok(compareAuthors('이토미쿠','고향옥 / 이토 미쿠').exact);
 assert.ok(!compareAuthors('김혜진','고향옥 / 이토 미쿠').exact);
 assert.equal(compareAuthors('손원펑','역자명 / 손원평').author,'손원평');
});
test('묶인 인명에서 오타 없는 이름은 제목만 고칠 때 원래 표기를 유지',()=>{
 const r=assess({title:'아몬트',author:'손원평 외'},[{title:'아몬드',author:'옮긴사람 / 손원평 / 다른사람',isbn}]);
 assert.equal(r.state,'typo');assert.equal(r.candidate.author,'손원평 외');
});
test('제목 끝 어미가 틀려도 앞부분 조회로 추천 (사용자 예시를 이용한 합성 데이터)',async()=>{
 const title='내 장례식에 누가 올까?',wrong='내 장례식에 누가 왔을까?',queries=[];
 const report=await runSearch({entries:[{title:wrong,author:'테스트저자',index:0}],lookup:async q=>{queries.push(q);return {books:q==='내 장례식에'?[{title,author:'테스트저자',isbn,source:'합성 픽스처 · 실제 등록 도서 아님'}]:[]};}});
 assert.equal(partialTitles(wrong)[0],'내 장례식에');assert.equal(report.results.get(0).candidate.title,title);assert.equal(queries.length,2);
});
test('네이버 응답은 제목/저자/ISBN과 안전한 출처 링크만 사용',()=>{
 const [b]=convertNaverResponse({items:[{title:'<b>아몬드</b>',author:'손원평^다른저자',isbn,link:'javascript:alert(1)',description:'저장하지 않는 소개',image:'https://invalid/image'}]});
 assert.equal(b.title,'아몬드');assert.equal(b.author,'손원평 / 다른저자');assert.equal(b.source,'네이버 도서');assert.ok(b.sourceUrl.startsWith('https://search.shopping.naver.com/'));assert.equal(b.description,undefined);assert.equal(b.image,undefined);
 assert.ok(new URL(naverSearchUrl('책 & 제목')).searchParams.get('query')==='책 & 제목');assert.ok(new URL(yes24SearchUrl('책 & 제목')).searchParams.get('query')==='책 & 제목');
});
test('네이버 키는 요청 헤더에만 사용하고 캐시/응답/오류에 노출하지 않음',async()=>{
 let calls=0;const search=createNaverSearch({clientId:'private-id',clientSecret:'private-secret',fetcher:async(url,options)=>{calls++;assert.equal(url.hostname,'openapi.naver.com');assert.equal(options.headers['X-Naver-Client-Secret'],'private-secret');return {ok:true,status:200,text:async()=>JSON.stringify({items:[{title:'아몬드',author:'손원평',isbn}]})};}});
 const results=await Promise.all([search('아몬드'),search('아몬드')]);assert.equal(calls,1);assert.ok(!JSON.stringify(results).includes('private-'));await search('아몬드');assert.equal(calls,1);
 const failed=createNaverSearch({clientId:'private-id',clientSecret:'private-secret',fetcher:async()=>{throw Error('private-secret');}});await assert.rejects(failed('책'),e=>!e.message.includes('private-secret'));
});
test('국립도서관에서 못 찾은 경우에만 네이버로 보완하고 공급처별 캐시 분리',async()=>{
 const queries=[],book={title:'아몬드',author:'손원평',isbn,provider:'naver',source:'네이버 도서'};
 const report=await runSearch({entries:[{title:'아몬트',author:'손원펑',index:0}],lookup:async q=>{queries.push('nl:'+q);return {books:[]};},naverLookup:async q=>{queries.push('naver:'+q);return {books:[book]};}});
 assert.equal(report.results.get(0).state,'typo');assert.equal(report.results.get(0).candidate.source,'네이버 도서');assert.deepEqual(queries,['nl:아몬트','naver:아몬트']);
 let extra=0;await runSearch({entries:[{...book,index:0}],lookup:async()=>({books:[book]}),naverLookup:async()=>{extra++;return {books:[]};}});assert.equal(extra,0);
});
test('국립도서관 한도 오류는 네이버 보완을 막지 않음',async()=>{
 const report=await runSearch({entries:[{title:'아몬드',author:'손원평',index:0}],lookup:async()=>{throw Error('오늘의 공유 검색 한도에 도달했습니다.');},naverLookup:async()=>({books:[{title:'아몬드',author:'손원평',isbn}]})});
 assert.equal(report.results.get(0).state,'ok');assert.equal(report.fatal,'');
});
