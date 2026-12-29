import {test} from 'node:test';import assert from 'node:assert/strict';import {findDuplicates} from '../duplicates.mjs';
const b=(student,grade,subject,title='아몬드',author='손원평')=>({title,author,context:{studentKey:student,grade,subject}});
test('같은 학생·학년의 공통과 교과 중복은 수정 필요',()=>{const d=findDuplicates([b('1','1','공통'),b('1','1','국어')]);assert.equal(d.errorCount,1);assert.equal(d.infoCount,0);});
test('같은 학년 교과끼리 중복도 수정 필요',()=>assert.equal(findDuplicates([b('1','1','국어'),b('1','1','과학')]).errorCount,1));
test('다른 학년 중복은 참고 정보만',()=>{const d=findDuplicates([b('1','1','공통'),b('1','2','국어')]);assert.equal(d.errorCount,0);assert.equal(d.infoCount,1);});
test('다른 학생의 같은 책은 중복으로 처리하지 않음',()=>assert.equal(findDuplicates([b('1','1','공통'),b('2','1','국어')]).groups.length,0));
test('동명 도서의 다른 저자는 확정 오류 대신 확인 안내',()=>{const d=findDuplicates([b('1','1','공통'),b('1','1','국어','아몬드','다른저자')]);assert.equal(d.errorCount,0);assert.equal(d.warningCount,1);});
test('선택한 교정 후보를 반영해 중복을 재계산',()=>{const entries=[b('1','1','공통'),b('1','1','국어','아몬뜨')];assert.equal(findDuplicates(entries).groups.length,0);const d=findDuplicates(entries,new Map([[1,{state:'후보 선택',title:'아몬드',author:'손원평'}]]));assert.equal(d.errorCount,1);});
test('학년·학생·과목 누락은 추정하지 않음',()=>{const d=findDuplicates([{title:'책',author:'저자'},b('1','','공통')]);assert.equal(d.groups.length,0);assert.equal(d.unchecked,2);});
