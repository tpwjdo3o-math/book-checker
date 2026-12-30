import {test} from 'node:test';import assert from 'node:assert/strict';
import {prepareSheet} from '../batch.mjs';import {findDuplicates} from '../duplicates.mjs';
const cell=(address,value)=>({address,value,row:Number(address.match(/\d+/)[0]),col:address.charCodeAt(0)-65});
test('서식이 있는 빈 셀보다 병합 앵커를 우선: 번호·과목·학년을 연결',()=>{
 const sheet={sheet:'학급',merges:['B14:B18','C14:C18','F15:F16'],cells:[cell('B8','번호'),cell('C8','과목 또는 영역'),cell('F8','학년'),cell('H8','독서활동 상황'),cell('B14','2'),cell('B16',''),cell('C14','국어'),cell('C16',''),cell('F14','1'),cell('F15','2'),cell('F16',''),cell('H14','긴긴밤(루리)'),cell('H16','긴긴밤(루리)')]};
 const data=prepareSheet(sheet),entries=data.records.flatMap(r=>r.entries);assert.equal(entries.length,2);assert.equal(entries[1].context.studentKey,'2');assert.equal(entries[1].context.subject,'국어');assert.equal(entries[1].context.grade,'2');
 const result=findDuplicates(entries);assert.equal(result.unchecked,0);assert.equal(result.infoCount,1);assert.equal(result.errorCount,0);assert.deepEqual(result.groups[0].occurrences.map(e=>e.context.address),['H14','H16']);
});
test('병합되지 않은 빈 번호는 이전 학생으로 추정하지 않음',()=>{
 const sheet={sheet:'학급',merges:[],cells:[cell('B1','번호'),cell('C1','과목'),cell('F1','학년'),cell('H1','독서목록'),cell('B2','2'),cell('C2','국어'),cell('F2','1'),cell('H2','긴긴밤(루리)'),cell('B3',''),cell('C3','국어'),cell('F3','2'),cell('H3','긴긴밤(루리)')]};const data=prepareSheet(sheet);assert.equal(data.records[1].context.studentKey,'');assert.equal(findDuplicates(data.records.flatMap(r=>r.entries)).infoCount,0);
});
