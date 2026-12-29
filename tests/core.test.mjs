import {test} from 'node:test';import assert from 'node:assert/strict';
import {parseEntries,similarity,rankCandidates,demoCatalog,parseCSV,csvCell} from '../core.mjs';
test('여러 권, 전각 괄호, 제목 속 괄호',()=>{const r=parseEntries('별(개정판)(김저자), 숲（이저자）\n내일(박저자)');assert.equal(r.books.length,3);assert.equal(r.books[0].title,'별(개정판)');assert.equal(r.books[1].author,'이저자');assert.equal(r.issues.length,0);});
test('불완전 형식과 누락 구간을 알림',()=>{for(const s of ['책(저자','책','책()','책(저자) 미분리 내용'])assert.equal(parseEntries(s).issues.length,1);});
test('오타 제목과 저자를 조합하고 동명 도서를 구분',()=>{const r=rankCandidates({title:'별을 새는 교실',author:'김탐구'},demoCatalog);assert.equal(r[0].author,'김탐구');assert.equal(r[0].exact,false);assert.ok(r[0].score>r[1].score);assert.equal(rankCandidates({title:'별을 세는 교실',author:'김탐구'},demoCatalog)[0].exact,true);});
test('짧은 제목 오탐과 무관한 책을 억제',()=>{assert.equal(rankCandidates({title:'전혀다른책',author:'모름'},demoCatalog).length,0);assert.equal(similarity('',''),0);assert.equal(similarity(' 숲! ','숲'),1);assert.ok(similarity('새','세')>0);});
test('CSV 인용, 개행, BOM과 수식 방지',()=>{assert.deepEqual(parseCSV('\uFEFFtitle,author\r\n"책, 1","저자"\n"두\n줄",둘'),[['title','author'],['책, 1','저자'],['두\n줄','둘']]);assert.throws(()=>parseCSV('"미완성'));assert.equal(csvCell('=1+1'),'"\'=1+1"');assert.equal(csvCell('  @sum(a)'),'"\'  @sum(a)"');});
