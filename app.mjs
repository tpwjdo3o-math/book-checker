import {parseCSV,parseEntries,normalize} from './core.mjs';
import {readWorkbook,planChanges,correctedWorkbook,columnName} from './workbook.mjs';
import {getBackendStatus,searchLibrary} from './backend.mjs';
import {findDuplicates} from './duplicates.mjs';
import {prepareSheet,hasISBN,recordText,studentGroups,reasonText} from './batch.mjs';
import {runSearch} from './search-engine.mjs';
import {naverSearchUrl,yes24SearchUrl} from './naver-api.mjs';
const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
let records=[],entries=[],decisions=new Map(),checks=new Map(),workbook=null,run=0,busy=false,tab='errors';
const catalogCache=new Map();
let fallbackProvider='';
const ready=getBackendStatus().then(s=>{if(!s?.configured)throw Error('검색 서버의 인증키 설정을 확인해 주세요.');fallbackProvider=s.providers?.yes24?'yes24':s.providers?.naver?'naver':'';$('connection').textContent=fallbackProvider?'국립중앙도서관 → '+(fallbackProvider==='yes24'?'예스24':'네이버 도서')+' 보완 검색 연결됨':'국립중앙도서관 연결됨 · 외부 서점 자동 검색은 관리자 설정 전입니다. 못 찾은 책은 직접 검색 버튼을 이용할 수 있습니다.';return true;}).catch(e=>{$('connection').textContent=e.message;return false;});
function message(text){$('file-status').textContent=text;}
function issue(text){$('import-issues').append(el('p',text,'issue'));}
function markBusy(value){busy=value;$('stop').hidden=!value;$('retry').hidden=value||!entries.length;$('file').disabled=value;document.querySelector('.upload').setAttribute('aria-disabled',String(value));$('export-xlsx').disabled=value||!workbook||!decisions.size;}
function contextLabel(record){const c=record.context||{};return [c.grade?c.grade+'학년':'학년 미확인',c.subject||'과목 미확인'].join(' · ');}
function recommendation(entry){return checks.get(entry.index)||{state:'pending',candidates:[]};}
function changed(entry){const d=decisions.get(entry.index);return !!d&&(d.title!==entry.title||d.author!==entry.author);}
function duplicates(){
 // A number can repeat on another sheet (another class). Keep those students separate.
 return findDuplicates(entries.map(e=>({...e,context:{...e.context,studentKey:e.context?.studentKey?e.context.sheet+' / '+e.context.studentKey:''}})),decisions);
}
async function copy(text,button){
 const box=button.parentElement;let note=box.querySelector('.copy-status');if(!note){note=el('span','','copy-status');note.setAttribute('role','status');box.append(note);}
 try{await navigator.clipboard.writeText(text);note.textContent='복사했어요';}catch{const area=el('textarea');area.value=text;area.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px';document.body.append(area);area.select();const ok=document.execCommand('copy');area.remove();note.textContent=ok?'복사했어요':'복사 권한을 허용하거나 아래 문장을 드래그해 복사해 주세요.';}
}
function copyBox(text,label){const box=el('div',undefined,'copy-box');box.append(el('div',label,'copy-label'),el('p',text));const button=el('button','복사','primary');button.disabled=busy;button.onclick=()=>copy(text,button);box.append(button);return box;}
function markedOriginal(record,problemIndices){
 const p=el('p',undefined,'book-list');let cursor=0;
 for(const entry of [...record.entries].sort((a,b)=>a.origin.start-b.origin.start)){
  const o=entry.origin;p.append(document.createTextNode(record.original.slice(cursor,o.start)));
  const c=recommendation(entry),span=el('span',record.original.slice(o.start,o.end),'book '+(c.state==='ok'?'ok':c.state==='typo'?'typo':'unknown')+(problemIndices.has(entry.index)?' problem':''));
  span.title=c.state==='ok'?'ISBN이 있는 서지정보와 제목·저자 일치':c.state==='typo'?'오타 의심 · 아래 추천 수정안 확인':c.state==='pending'?'검색 대기 중':'일치 여부 확인 못함';p.append(span);cursor=o.end;
 }p.append(document.createTextNode(record.original.slice(cursor)));return p;
}
function render(){
 const root=$('student-results');root.replaceChildren();$('workspace').hidden=!records.length;if(!records.length)return;
 const dup=duplicates(),problemIndices=new Set(dup.groups.filter(g=>g.level==='error').flatMap(g=>g.occurrences.map(e=>e.index)));
 const groups=studentGroups(records),counts={ok:0,typo:0,review:0,unknown:0,error:0,pending:0};for(const e of entries)counts[recommendation(e).state]++;
 const unidentified=groups.filter(g=>!g.number).length;
 $('summary').className='summary';$('summary').textContent=`학생 ${groups.length-unidentified}명${unidentified?' · 번호 미확인 '+unidentified+'개 기록':''} · ${entries.length}권 | 일치 ${counts.ok} · 오타 의심 ${counts.typo} · 책 찾음/추가 확인 ${counts.review} · 후보 없음 ${counts.unknown} · 검색 실패 ${counts.error} · 대기 ${counts.pending} | 같은 학년 중복 ${dup.errorCount} · 다른 학년 참고 ${dup.infoCount}`;
 let shown=0;
 for(const group of groups){
  const indices=new Set(group.records.flatMap(r=>r.entries.map(e=>e.index))),groupDup=dup.groups.filter(g=>g.occurrences.some(e=>indices.has(e.index)));
  const needs=group.records.some(r=>r.issues.length||!r.context.studentKey||!r.context.grade||!r.context.subject||r.entries.some(e=>recommendation(e).state!=='ok'))||groupDup.length;
  const actionable=group.records.some(r=>r.entries.some(e=>recommendation(e).state==='typo'))||groupDup.length>0;
  if(tab==='review'?!needs||actionable:!actionable)continue;shown++;
  const card=el('article',undefined,'student');card.dataset.student=group.number;
  const head=el('div',undefined,'student-head'),title=el('div');title.append(el('h3',group.number?`${group.number}번`:'번호를 확인하지 못한 기록'),el('p',`${group.sheet} · ${group.records.length}개 독서기록`));head.append(title);card.append(head);
  if(!group.number)card.append(el('p','학생 번호를 읽지 못해 다른 기록과 합치지 않았습니다. 원본 위치로 확인해 주세요.','issue'));
  for(const record of group.records){
   const row=el('section',undefined,'record');row.dataset.address=record.origin.address;
   row.append(el('h4',contextLabel(record)),el('div',`${record.origin.address} · ${record.entries.length}권`,'record-meta'));
   if(tab!=='copy'){
    row.append(el('div','입력된 독서기록','record-meta'),markedOriginal(record,problemIndices));
    for(const entry of record.entries){
     const check=recommendation(entry);if(check.state==='ok'||check.state==='pending')continue;
     const note=el('div',undefined,'recommendation');note.append(el('p',entry.original,'before'));
     if(check.candidate){
      const b=check.candidate,d=decisions.get(entry.index);note.append(el('p',`→ 아마 ${b.title}(${b.author}) 아닐까요?`,'after'),el('small',`ISBN ${b.isbn} · ${b.publisher||'출판사 미제공'} · ${b.source||'도서정보'}`));
      if(b.sourceUrl?.startsWith('https://')){const source=el('a',b.provider==='yes24'?'예스24 도서 정보 ↗':'제공처 정보 ↗');source.href=b.sourceUrl;source.target='_blank';source.rel='noopener noreferrer';note.append(el('p'),source);}
      const toggle=el('button',d?'추천 대신 원문 유지':'추천 수정안 되살리기','quiet');toggle.disabled=busy;toggle.onclick=()=>{if(decisions.has(entry.index))decisions.delete(entry.index);else decisions.set(entry.index,{...b,state:'후보 선택'});render();};note.append(el('p',d?'아래 복사할 목록에 이 추천을 반영했어요.':'원문을 유지하고 있어요.','hint'),toggle);
     }else{
      note.append(el('p',check.state==='review'?'책 제목은 찾았어요 · 추가 확인':check.error?'검색하지 못했어요 · 원문 유지':'비슷한 제목을 찾지 못했어요 · 원문 유지','after'));
      note.append(el('p',check.error||reasonText[check.reason]||'입력 오류로 확정하지 않습니다.','hint'));
      if(check.candidates?.length){const detail=el('details'),summary=el('summary','비슷한 검색 결과 참고');detail.append(summary);for(const b of check.candidates)detail.append(el('p',`${b.title}(${b.author||'저자 미제공'}) · ISBN ${b.isbn||'미제공'}${hasISBN(b.isbn)?'':' · ISBN 확인 안 됨'}`));note.append(detail);}
     }
     if(check.secondaryError)note.append(el('p',(check.secondaryError.provider==='yes24'?'예스24':'네이버')+' 보완 검색 실패: '+check.secondaryError.message,'hint'));
     if(!check.candidate){const links=el('div',undefined,'external-search');for(const [label,url] of [['네이버 도서에서 검색 ↗',naverSearchUrl(entry.title)],['예스24에서 검색 ↗',yes24SearchUrl(entry.title)]]){const link=el('a',label);link.href=url;link.target='_blank';link.rel='noopener noreferrer';links.append(link);}note.append(links);}
     row.append(note);
    }
   }
   for(const reason of new Set(record.issues))row.append(el('p',`일부 항목을 읽지 못했어요: ${reason} 해당 부분은 원문 그대로 남겼습니다.`,'issue'));
   if(!record.context.grade||!record.context.subject)row.append(el('p','학년·과목 정보가 부족해 이 기록의 중복 검사는 일부 수행하지 못했습니다.','hint'));
   row.append(copyBox(recordText(record,decisions),record.entries.some(changed)?'추천을 반영한 목록 · 확인 후 복사':'복사할 독서목록 · 원문 유지'));card.append(row);
  }
  for(const d of groupDup){const note=el('div',undefined,'duplicate-note '+d.level);note.append(el('strong',d.level==='error'?'수정 필요 · 같은 학년의 도서 중복':d.level==='info'?'참고 확인 · 다른 학년의 도서 중복 (금지 아님)':'중복 의심 · 제목은 같고 저자 확인 필요'),el('p',`${d.title}(${d.author})`),el('p',d.occurrences.map(e=>`${e.context.grade}학년 ${e.context.subject} (${e.context.address})`).join(' ↔ ')));card.append(note);}
  if(tab==='copy'&&group.records.length>1){const combined=group.records.map(r=>`${contextLabel(r)}\n${recordText(r,decisions)}`).join('\n\n');card.append(copyBox(combined,'이 학생의 모든 기록 · 학년/과목 표시 포함'));}
  root.append(card);
 }
 if(!shown)root.append(el('p',busy?'검색 중입니다. 오타 의심이나 중복이 발견된 학생부터 표시합니다.':tab==='review'?'추가 확인할 기록이 없습니다.':'발견된 오타 의심·중복 학생이 없습니다. 검색 실패와 저자 정보 부족은 ‘검색·저자 확인’ 탭에서 따로 볼 수 있습니다.','empty'));
 $('export-xlsx').disabled=busy||!workbook||!decisions.size;
}
for(const button of document.querySelectorAll('[data-tab]'))button.onclick=()=>{tab=button.dataset.tab;for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-selected',String(b===button));$('student-results').setAttribute('aria-labelledby',button.id);render();};
const tabs=[...document.querySelectorAll('[role=tab]')];tabs.forEach((b,i)=>b.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[next].focus();tabs[next].click();});
function activate(data){
 records=data;entries=[];checks.clear();decisions.clear();
 for(const record of records)for(const entry of record.entries){entry.index=entries.length;entries.push(entry);}
 if(entries.length>500)throw Error('한 번에 최대 500권까지 처리합니다. 파일을 나누어 올려 주세요.');
 if(!records.length)throw Error('독서목록을 찾지 못했습니다. 번호·학년·과목·독서활동 상황이 있는 엑셀 양식을 사용해 주세요.');
 render();
}
async function lookup(title,token,provider='nl'){
 for(let attempt=0;attempt<3;attempt++)try{return await searchLibrary(title,provider);}catch(e){if(token!==run)throw Error('중단');if(attempt===2||!/1분 후|검색 요청이 많/.test(e.message))throw e;for(let n=65;n>0;n--){if(token!==run)throw Error('중단');message(`공유 검색이 많아 ${n}초 후 자동으로 이어갑니다.`);await new Promise(r=>setTimeout(r,1000));}}
}
async function search(token){
 markBusy(true);render();if(!await ready){if(token===run){markBusy(false);message('검색 서버에 연결하지 못했습니다. 새로고침 후 다시 시도해 주세요.');render();}return;}
 let lastRender=0;
 try{
  const report=await runSearch({entries,cache:catalogCache,isCurrent:()=>token===run,lookup:title=>lookup(title,token),fallbackLookup:fallbackProvider?title=>lookup(title,token,fallbackProvider):null,fallbackProvider,
   onResult:(entry,result)=>{checks.set(entry.index,result);if(result.state==='typo')decisions.set(entry.index,{...result.candidate,state:'후보 선택'});},
   onProgress:progress=>{if(token!==run)return;message(`${progress.completed}/${progress.total}권 1차 대조 · 실제 요청 ${progress.requests}회${['naver','yes24'].includes(progress.phase)?' · '+(progress.phase==='yes24'?'예스24':'네이버 도서')+' 보완 검색':progress.phase==='fallback'?' · 제목을 못 찾은 책만 부분 제목으로 추가 검색':''}`);if(Date.now()-lastRender>1000){lastRender=Date.now();render();}}
  });
  if(token===run)message(report.fatal?`검색 한도로 일부를 조회하지 못했습니다. ${report.fatal} 조회 실패는 오타가 아닙니다.`:`검색을 마쳤습니다. ${entries.length}권을 서로 다른 제목 ${report.uniqueTitles}개로 묶어 ${report.requests}회 조회했습니다. 오타 의심·중복 학생만 표시합니다.`);
 }finally{if(token===run){markBusy(false);render();}}
}
function csvSheet(rows,name){return {sheet:name,data:rows,merges:[],cells:rows.flatMap((row,r)=>row.map((value,c)=>({address:columnName(c)+(r+1),row:r+1,col:c,value:String(value),formula:false,rich:false})))};}
async function pdfRecords(file,token){
 const pdfjs=await import('./vendor/pdfjs/build/pdf.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/build/pdf.worker.mjs',import.meta.url).href;
 const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,cMapUrl:new URL('./vendor/pdfjs/cmaps/',import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL('./vendor/pdfjs/standard_fonts/',import.meta.url).href});
 try{
  const doc=await task.promise;if(doc.numPages>100)throw Error('PDF는 최대 100쪽까지 읽습니다.');const output=[];
  for(let p=1;p<=doc.numPages;p++){
   if(token!==run)return [];const page=await doc.getPage(p),content=await page.getTextContent(),items=content.items.filter(i=>i.str?.trim()),lines=[];
   for(const item of items){const y=item.transform[5];let line=lines.find(l=>Math.abs(l.y-y)<4);if(!line){line={y,items:[]};lines.push(line);}line.items.push(item);}
   lines.sort((a,b)=>b.y-a.y);for(const line of lines)line.items.sort((a,b)=>a.transform[4]-b.transform[4]);
   const header=lines.find(l=>l.items.some(i=>/독서활동|독서목록|도서목록/.test(i.str))&&l.items.some(i=>/번호/.test(i.str)));
   if(header){
    const columns=header.items.map(i=>({x:i.transform[4],label:i.str.replace(/\s/g,'')})).filter(i=>/번호|학년$|과목|영역|독서활동|독서목록|도서목록/.test(i.label));
    const rows=[columns.map(c=>c.label)];
    for(const line of lines.filter(l=>l.y<header.y-4)){
     const row=columns.map(()=> '');for(const item of line.items){let idx=columns.findLastIndex(c=>item.transform[4]>=c.x-4);if(idx>=0)row[idx]+=(row[idx]?' ':'')+item.str;}
     const bc=columns.findIndex(c=>/독서활동|독서목록|도서목록/.test(c.label)),sc=columns.findIndex(c=>c.label==='번호');
     if(row[bc]?.includes('(')||row[bc]?.includes('）')||rows.length>1&&row[bc]){
      if(sc>=0&&/^\d+$/.test(row[sc].trim()))rows.push(row);else if(rows.length>1){for(let c=0;c<row.length;c++)if(row[c])rows.at(-1)[c]+=(rows.at(-1)[c]?' ':'')+row[c];}else rows.push(row);
     }
    }
    const sheet=csvSheet(rows,'PDF');const prepared=prepareSheet(sheet);if(prepared)for(const r of prepared.records){r.id=`PDF${p}!${r.origin.address}`;r.origin.address=`${p}쪽 ${r.origin.address}`;r.context.address=r.origin.address;output.push(r);}
   }else{
    let n=0;for(const line of lines){const text=line.items.map(i=>i.str).join(' ');if(!text.includes('('))continue;const parsed=parseEntries(text);if(!parsed.books.length)continue;const address=`${p}쪽 ${++n}번째 기록`,context={studentKey:'',grade:'',subject:'',sheet:'PDF',address},origin={address,value:text,context},record={id:address,sheet:{sheet:'PDF'},origin,context,original:text,entries:[],issues:parsed.issues.map(i=>i.reason)};let cursor=0;for(const e of parsed.books){const start=text.indexOf(e.original,cursor);if(start<0)continue;e.origin={...origin,start,end:start+e.original.length};e.context=context;cursor=e.origin.end;record.entries.push(e);}output.push(record);}
   }page.cleanup();
  }return output;
 }finally{await task.destroy();}
}
async function importFile(file){
 if(!file)return;if(busy){message('현재 파일을 검사 중입니다. 새 파일은 검색을 중단한 뒤 올려 주세요.');return;}
 if(!/\.(xlsx|csv|pdf)$/i.test(file.name)){message('XLSX, CSV 또는 텍스트 PDF 파일을 올려 주세요.');return;}
 if(file.size>20*1024*1024){message('20 MB 이하 파일을 사용해 주세요.');return;}
 const token=++run;records=[];entries=[];checks.clear();decisions.clear();workbook=null;$('import-issues').replaceChildren();$('workspace').hidden=true;markBusy(true);message('파일과 학생 번호를 자동으로 읽는 중…');
 try{
  if(file.size>20*1024*1024)throw Error('20 MB 이하 파일을 사용해 주세요.');let data=[];
  if(/\.xlsx$/i.test(file.name)){workbook=await readWorkbook(file);if(token!==run)return;for(const sheet of workbook.sheets){const found=prepareSheet(sheet);if(found)data.push(...found.records);}}
  else if(/\.csv$/i.test(file.name)){const sheet=csvSheet(parseCSV(await file.text()),'CSV'),found=prepareSheet(sheet);if(found)data=found.records;}
  else if(/\.pdf$/i.test(file.name))data=await pdfRecords(file,token);
  else throw Error('XLSX, CSV 또는 텍스트 PDF 파일을 올려 주세요.');
  if(token!==run)return;activate(data);if(records.some(r=>!r.context.studentKey))issue('번호를 읽지 못한 기록은 따로 표시했습니다. 학생별 자동 구분은 번호가 남아 있는 엑셀 양식이 가장 정확합니다.');
  if(studentGroups(records).some(g=>g.number)&&new Set(records.map(r=>r.sheet.sheet)).size>1)issue('다른 시트의 같은 번호는 다른 학생으로 구분합니다. 학년 간 중복을 보려면 같은 학생의 여러 학년 기록을 같은 시트에 넣어 주세요.');
  await search(token);
 }catch(e){if(token===run){records=[];entries=[];checks.clear();decisions.clear();workbook=null;message(e.message);markBusy(false);render();}}
}
$('file').onchange=()=>importFile($('file').files[0]);
const dropZone=document.querySelector('.upload');let dragDepth=0;
const hasFiles=event=>Array.from(event.dataTransfer?.types||[]).includes('Files');
const clearDrag=()=>{dragDepth=0;dropZone.classList.remove('drag-over');};
dropZone.addEventListener('dragenter',event=>{if(!hasFiles(event))return;event.preventDefault();dragDepth++;if(!busy)dropZone.classList.add('drag-over');});
dropZone.addEventListener('dragover',event=>{if(!hasFiles(event))return;event.preventDefault();event.dataTransfer.dropEffect=busy?'none':'copy';});
dropZone.addEventListener('dragleave',()=>{dragDepth=Math.max(0,dragDepth-1);if(!dragDepth)dropZone.classList.remove('drag-over');});
dropZone.addEventListener('drop',event=>{
 if(!hasFiles(event))return;event.preventDefault();clearDrag();
 if(busy){message('현재 파일을 검사 중입니다. 새 파일은 검색을 중단한 뒤 올려 주세요.');return;}
 const files=Array.from(event.dataTransfer.files||[]);
 if(files.length!==1){message(files.length?'파일은 한 번에 하나씩 올려 주세요.':'폴더 대신 XLSX, CSV 또는 PDF 파일 하나를 놓아 주세요.');return;}
 const file=files[0];if(!/\.(xlsx|csv|pdf)$/i.test(file.name)){message('XLSX, CSV 또는 텍스트 PDF 파일을 올려 주세요.');return;}
 if(file.size>20*1024*1024){message('20 MB 이하 파일을 사용해 주세요.');return;}
 try{$('file').files=event.dataTransfer.files;}catch{/* File assignment is optional; importing the File works without it. */}
 importFile(file);
});
// Keep the browser from navigating away when a file misses the drop zone.
window.addEventListener('dragover',event=>{if(hasFiles(event))event.preventDefault();});
window.addEventListener('drop',event=>{if(!hasFiles(event))return;event.preventDefault();clearDrag();if(!dropZone.contains(event.target))message('파일을 점선으로 표시된 업로드 영역에 놓아 주세요.');});
window.addEventListener('dragend',clearDrag);
$('stop').onclick=()=>{run++;markBusy(false);message('검색을 중단했습니다. 검색하지 못한 기록은 원문으로 남아 있습니다.');render();};
$('retry').onclick=()=>{checks.clear();decisions.clear();search(++run);};
$('reset').onclick=()=>{run++;records=[];entries=[];decisions.clear();checks.clear();workbook=null;$('file').value='';$('import-issues').replaceChildren();markBusy(false);$('workspace').hidden=true;message('파일을 선택해 주세요.');};
$('export-xlsx').onclick=async()=>{
 const token=run,source=workbook,exportDecisions=new Map(decisions);const button=$('export-xlsx');button.disabled=true;
 try{
  let output=source,blob,changedCells=0;
  for(const sheet of source.sheets){if(token!==run)return;const map=new Map();entries.forEach((e,i)=>{if(e.context?.sheet===sheet.sheet&&exportDecisions.has(i))map.set(i,exportDecisions.get(i));});const plan=planChanges(entries,map);if(plan.blocked.length)throw Error(plan.blocked.join(' / '));if(!plan.changes.length)continue;changedCells+=plan.changes.length;blob=await correctedWorkbook(output,sheet,plan.changes);output={...output,zip:await window.JSZip.loadAsync(await blob.arrayBuffer())};}
  if(token!==run)return;if(!blob)throw Error('반영할 수정안이 없습니다.');const a=el('a'),url=URL.createObjectURL(blob);a.href=url;a.download=source.name.replace(/\.xlsx$/i,'')+'_추천수정안.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);message(`${changedCells}개 셀을 반영한 추천 수정안을 저장했습니다. 원본은 그대로입니다. 중복·미확인 항목을 확인해 주세요.`);
 }catch(e){message('엑셀 저장: '+e.message);}finally{if(token===run)button.disabled=false;}
};
