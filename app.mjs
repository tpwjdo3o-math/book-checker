import {parseEntries,rankCandidates,parseCSV,csvCell,demoCatalog} from './core.mjs';
import {readWorkbook,columnText,attachOrigins,planChanges,correctedWorkbook,detectColumns,columnName} from './workbook.mjs';
import {getBackendStatus,searchLibrary} from './backend.mjs';
import {findDuplicates} from './duplicates.mjs';
const $=id=>document.getElementById(id);
let entries=[],ranked=[],decisions=new Map(),reference=[],sheets=[],busy=false,revision=0;
let excludedEntries=[],unparsedCount=0,pendingHasDuplicateErrors=false;
let workbook=null,sourceSelection=null,pendingChanges=[],compareVersion=0,modeTouched=false;
const authorDrafts=new Map();
const apiOption=new Option('국립중앙도서관 검색 · 서버 키 설정 필요','api');apiOption.disabled=true;$('mode').prepend(apiOption);
const stopButton=document.createElement('button');stopButton.className='quiet';stopButton.textContent='검색 중단';stopButton.hidden=true;stopButton.onclick=()=>{compareVersion++;stopButton.hidden=true;$('compare-button').disabled=false;status('reference-status','검색을 중단했습니다. 원문은 그대로 남아 있습니다.');};$('compare-button').after(stopButton);
getBackendStatus().then(s=>{if(!s?.configured)return;apiOption.disabled=false;apiOption.textContent='국립중앙도서관 · 실제 검색';if(!modeTouched)$('mode').value='api';document.querySelector('.notice').replaceChildren(el('strong','국립중앙도서관 검색 연결됨'),el('p','실제 검색에서는 확인한 도서 제목만 검색 서버로 보냅니다. 학생 정보는 미리 지워 주세요. 한글 저자 표기를 확인하기 어려운 항목은 자동 정정하지 않습니다.'));}).catch(error=>{status('reference-status',error.message);});
const xlsxButton=elButton();
$('sample').addEventListener('click',()=>{modeTouched=true;excludedEntries=[];unparsedCount=0;},{capture:true});
$('file').addEventListener('change',()=>{excludedEntries=[];unparsedCount=0;},{capture:true});
$('reset').addEventListener('click',()=>{excludedEntries=[];unparsedCount=0;},{capture:true});
$('reference-file').addEventListener('change',()=>{modeTouched=true;},{capture:true});
function elButton(){const b=document.createElement('button');b.id='export-xlsx';b.className='primary';b.textContent='선택 항목 반영 · 수정본 XLSX';b.disabled=true;$('export').parentNode.append(b);return b;}
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const contextControls=el('details',undefined,'context-controls');contextControls.append(el('summary','중복검사용 학생·학년·과목 열 확인'));
contextControls.append(el('p','현재 선택한 시트에서 학생 구분 값이 같은 행을 같은 학생으로 비교합니다. 다른 학년에서도 같은 학생을 가리키는 번호·익명 ID인지 확인하세요. 이 정보는 검색 서버로 보내지 않습니다.','hint'));
const contextGrid=el('div',undefined,'context-grid');
for(const [id,name] of [['student-column','학생 구분 · 번호/익명 ID'],['grade-column','학년'],['subject-column','과목 또는 영역']]){const label=el('label',name),select=el('select');select.id=id;label.append(select);contextGrid.append(label);}
contextControls.append(contextGrid);$('use-column').before(contextControls);
const duplicateSection=el('section',undefined,'card');duplicateSection.id='duplicates';duplicateSection.append(el('span','DUPLICATE CHECK','eyebrow'),el('h2','공통·교과 중복 확인'),el('p','공통은 담임, 교과는 해당 교과 선생님이 기재하는 영역입니다. 학생별로 같은 학년의 공통·교과 및 교과끼리 중복은 수정 필요로 표시합니다. 다른 학년 사이의 중복은 금지하지 않고 참고 확인만 표시합니다.','hint'));
const duplicateSummary=el('p',undefined,'hint'),duplicateResults=el('div',undefined,'empty');duplicateSummary.id='duplicate-summary';duplicateResults.id='duplicate-results';duplicateSection.append(duplicateSummary,duplicateResults);$('compare').before(duplicateSection);
let duplicateState={groups:[],unchecked:0,errorCount:0,warningCount:0,infoCount:0};
function renderDuplicates(){
 duplicateState=findDuplicates([...entries,...excludedEntries],decisions);duplicateResults.replaceChildren();duplicateResults.className=duplicateState.groups.length?'':'empty';
 duplicateSummary.textContent=`같은 학년 수정 필요 ${duplicateState.errorCount}건 · 저자 확인 ${duplicateState.warningCount}건 · 다른 학년 참고 ${duplicateState.infoCount}건`+(duplicateState.unchecked?` · 정보 미연결로 미검사 ${duplicateState.unchecked}권`:'')+(unparsedCount?` · 분리 확인 필요 ${unparsedCount}줄 (일부 기재 미검사)`:'')+(excludedEntries.length?` · 검색에서 제외한 ${excludedEntries.length}권도 중복 검사에는 포함`:'');
 if(!entries.length&&!excludedEntries.length){duplicateResults.textContent='도서 목록을 추출하면 학생·학년·과목별로 확인합니다.';return;}
 if(!duplicateState.groups.length){duplicateResults.textContent=duplicateState.unchecked?'연결된 정보 안에서는 중복이 발견되지 않았습니다. 미검사 항목의 학생·학년·과목 열을 확인해 주세요.':'현재 입력과 선택한 수정 결과에서는 중복이 발견되지 않았습니다.';return;}
 for(const group of duplicateState.groups){const box=el('article',undefined,'duplicate '+group.level);box.append(el('strong',group.level==='error'?'수정 필요 · 같은 학생·같은 학년 중복':group.level==='warning'?'중복 의심 · 제목은 같고 저자 확인 필요':'참고 확인 · 다른 학년의 중복 (금지 아님)'),el('p',`${group.title}(${group.author})`));const list=el('ul');for(const book of group.occurrences){const c=book.context;list.append(el('li',`학생 구분 ${c.studentKey} · ${c.grade}학년 · ${c.subject} · ${c.address||'위치 미연결'}`));}box.append(list);duplicateResults.append(box);}
}
function status(id,text){$(id).textContent=text;}
async function lookupTitle(title,version,progress){
 for(let attempt=0;attempt<3;attempt++){
  try{return await searchLibrary(title);}catch(error){
   if(attempt===2||!/1분 후|검색 요청이 많/.test(error.message))throw error;
   for(let remaining=65;remaining>0;remaining--){if(version!==compareVersion)throw Error('검색 중단');status('reference-status',`${progress} · 공유 검색이 많아 ${remaining}초 후 자동으로 이어갑니다. 중단 버튼으로 멈출 수 있어요.`);await new Promise(resolve=>setTimeout(resolve,1000));}
  }
 }
}
function invalidate(){compareVersion++;ranked=[];decisions.clear();authorDrafts.clear();$('compare-button').disabled=false;stopButton.hidden=true;$('results').className='empty';$('results').textContent='목록이 바뀌었습니다. 후보 비교를 다시 실행해 주세요.';$('export').disabled=true;xlsxButton.disabled=true;status('decision-status','');renderDuplicates();}
function renderEntries(){
  renderDuplicates();
  $('count').textContent=`${entries.length}권`;$('entries').replaceChildren();$('entries').className=entries.length?'':'empty';
  if(!entries.length){$('entries').textContent='아직 추출된 책이 없어요.';return;}
  entries.forEach((book,i)=>{const row=el('div',undefined,'entry');row.append(el('span',String(i+1).padStart(2,'0'),'entry-number'));
    for(const [key,name] of [['title','책이름'],['author','저자']]){const label=el('label',name),input=el('input');input.value=book[key];input.maxLength=500;input.setAttribute('aria-label',`${i+1}번째 ${name}`);input.addEventListener('input',()=>{book[key]=input.value;invalidate();});label.append(input);row.append(label);}
    const remove=el('button','검색 제외','quiet remove');remove.setAttribute('aria-label',`${i+1}번째 책 검색에서 제외 · 원본과 중복 검사는 유지`);remove.onclick=()=>{excludedEntries.push(entries.splice(i,1)[0]);invalidate();renderEntries();};row.append(remove);if(book.context){const c=book.context;row.append(el('span',`${c.address} · 학생 구분 ${c.studentKey||'미연결'} · ${c.grade?c.grade+'학년':'학년 미연결'} · ${c.subject||'과목 미연결'}`,'entry-context'));}$('entries').append(row);
  });
}
$('extract').onclick=()=>{
  const result=parseEntries($('input').value);excludedEntries=[];unparsedCount=result.issues.length;entries=result.books;if(sourceSelection&&$('input').value===sourceSelection.text)attachOrigins(entries,sourceSelection.origins);invalidate();renderEntries();$('issues').replaceChildren();
  if(workbook&&(!sourceSelection||$('input').value!==sourceSelection.text))$('issues').append(el('p','붙여넣기 칸의 내용을 바꾸어 원본 셀 연결이 해제되었습니다. 엑셀 수정본이 필요하면 선택한 열을 다시 가져오고 추출해 주세요.','issue'));
  result.issues.forEach(issue=>{const address=sourceSelection?.origins.get(issue.line)?.address;$('issues').append(el('p',`${address||issue.line+'번째 줄'}: ${issue.reason}`,'issue'));});
  if(entries.length>500){entries=entries.slice(0,500);renderEntries();$('issues').append(el('p','한 번에 최대 500권을 처리합니다. 나머지는 나누어 가져와 주세요.','issue'));}
  status('file-status',`${entries.length}권 추출 · 분리 확인 필요 ${result.issues.length}줄`);
};
$('sample').onclick=()=>{revision++;workbook=null;sourceSelection=null;$('input').value='별을 새는 교실(김탐구)\n숲에서 찾은 질문(이관찰)\n내일의 작은 도서관(박기럭)\n기준 목록에 없는 책(미확인)';$('mode').value='demo';$('file').value='';sheets=[];$('sheet-options').hidden=true;status('file-status','연습용 가상 도서 예시입니다. 실제 도서 정보가 아닙니다.');$('extract').click();};
async function loadSheet(){
  const sheet=sheets[Number($('sheet').value)];if(!sheet)return;const rows=sheet.data||[];
  const width=sheet.cells?sheet.cells.reduce((m,c)=>Math.max(m,c.col+1),0):Math.min(100,Math.max(0,...rows.slice(0,100).filter(Boolean).map(r=>r.length)));
  $('column').replaceChildren(new Option('도서 목록이 있는 열을 선택하세요',''));
  for(let i=0;i<width;i++){let n=i+1,s='';while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}const preview=rows.slice(0,3).map(r=>String(r[i]??'').slice(0,30)).filter(Boolean).join(' / ');$('column').append(new Option(`${s}열 · ${preview}`,String(i)));}
  contextControls.hidden=!workbook;
  const detected=sheet.cells?detectColumns(sheet):{};
  for(const [id,key] of [['student-column','student'],['grade-column','grade'],['subject-column','subject']]){const select=$(id);select.replaceChildren(new Option('미연결',''));for(let i=0;i<width;i++)select.append(new Option(`${columnName(i)}열`,String(i)));select.value=detected[key]===null||detected[key]===undefined?'':String(detected[key]);}
  if(detected.book!==null&&detected.book!==undefined){$('column').value=String(detected.book);const option=$('column').selectedOptions[0];if(option)option.textContent=`추천 · ${columnName(detected.book)}열 · 도서 목록`;}contextControls.open=!!workbook;
}
$('sheet').onchange=loadSheet;
$('use-column').onclick=()=>{if($('column').value===''){status('file-status','먼저 도서 목록 열을 선택해 주세요.');return;}const sheet=sheets[Number($('sheet').value)],col=Number($('column').value),mapping={student:$('student-column').value,grade:$('grade-column').value,subject:$('subject-column').value};sourceSelection=workbook?{...columnText(sheet,col,mapping),sheet}:null;$('input').value=sourceSelection?sourceSelection.text:sheet.data.map(row=>String(row[col]??'')).filter(Boolean).join('\n');excludedEntries=[];unparsedCount=0;invalidate();entries=[];renderEntries();status('file-status',workbook?'원본 셀 위치와 학생·학년·과목 열을 연결했습니다. 그대로 추출한 뒤 아래 제목·저자 입력칸에서 검토해 주세요.':'선택한 열을 가져왔습니다. 도서 항목을 추출해 주세요.');};
async function readPDF(file,token){
  const pdfjs=await import('./vendor/pdfjs/build/pdf.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/build/pdf.worker.mjs',import.meta.url).href;
  const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,cMapUrl:new URL('./vendor/pdfjs/cmaps/',import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL('./vendor/pdfjs/standard_fonts/',import.meta.url).href});
  let pdf;try{
    pdf=await task.promise;if(pdf.numPages>100)throw Error('PDF는 한 번에 100쪽까지 처리합니다. 독서 목록 쪽만 따로 저장해 주세요.');const pages=[];
    for(let p=1;p<=pdf.numPages;p++){if(token!==revision)return null;status('file-status',`PDF ${p}/${pdf.numPages}쪽 읽는 중…`);const page=await pdf.getPage(p);const content=await page.getTextContent();let lines=[],line='',lastY=null;
      for(const item of content.items){if(!('str' in item))continue;const y=item.transform?.[5];if(lastY!==null&&Math.abs(y-lastY)>4&&line){lines.push(line);line='';}line+=item.str+(item.str&&!item.str.endsWith(' ')?' ':'');lastY=y;if(item.hasEOL){lines.push(line);line='';lastY=null;}}
      if(line)lines.push(line);pages.push(lines.join('\n'));page.cleanup();
    }const text=pages.join('\n\n');if(!text.trim())throw Error('텍스트를 찾지 못했습니다. 스캔 PDF는 OCR 처리 후 가져오거나 목록을 직접 붙여넣어 주세요.');return text;
  }finally{await task.destroy();}
}
$('file').onchange=async()=>{
  const file=$('file').files[0];if(!file)return;const token=++revision;busy=true;workbook=null;sourceSelection=null;$('extract').disabled=true;$('use-column').disabled=true;$('sample').disabled=true;sheets=[];$('sheet-options').hidden=true;invalidate();entries=[];renderEntries();$('issues').replaceChildren();$('input').value='';
  try{
    if(file.size>20*1024*1024)throw Error('20 MB 이하 파일을 선택해 주세요.');let text=null;
    if(/\.xlsx$/i.test(file.name)){
      const data=await readWorkbook(file);if(token!==revision)return;workbook=data;sheets=data.sheets;
      $('sheet').replaceChildren(...sheets.map((s,i)=>new Option(s.sheet,String(i))));$('sheet-options').hidden=false;await loadSheet();status('file-status','시트와 도서 목록 열을 선택해 주세요.');
    }else if(/\.csv$/i.test(file.name)){
      sheets=[{sheet:'CSV',data:parseCSV(await file.text())}];if(token!==revision)return;$('sheet').replaceChildren(new Option('CSV','0'));$('sheet-options').hidden=false;await loadSheet();status('file-status','UTF-8 CSV를 읽었습니다. 도서 목록 열을 선택해 주세요.');
    }else if(/\.pdf$/i.test(file.name))text=await readPDF(file,token);
    else throw Error('XLSX, CSV 또는 텍스트 PDF 파일을 선택해 주세요.');
    if(token!==revision)return;if(text!==null){$('input').value=text;status('file-status','PDF 텍스트를 가져왔습니다. 독서 목록 외 내용을 지운 뒤 추출해 주세요.');}
  }catch(error){if(token===revision)status('file-status',`파일을 읽지 못했어요: ${error.message}`);}
  finally{if(token===revision){busy=false;$('extract').disabled=false;$('use-column').disabled=false;$('sample').disabled=false;}}
};
$('mode').onchange=()=>{modeTouched=true;invalidate();};
$('reference-file').onchange=async()=>{
  const file=$('reference-file').files[0];if(!file)return;const token=revision;
  try{if(file.size>5*1024*1024)throw Error('기준 CSV는 5 MB 이하로 선택해 주세요.');const rows=parseCSV(await file.text());if(token!==revision)return;const headers=(rows.shift()||[]).map(s=>s.trim().toLowerCase());const t=headers.indexOf('title'),a=headers.indexOf('author');if(t<0||a<0)throw Error('첫 행에 title,author 열이 필요합니다.');const p=headers.indexOf('publisher'),isbn=headers.indexOf('isbn');
    const nonempty=rows.filter(r=>r.some(v=>v.trim()));if(nonempty.length>10000)throw Error('기준 목록은 최대 10,000건입니다.');if(nonempty.some(r=>!r[t]?.trim()||!r[a]?.trim()))throw Error('모든 기준 항목에 title과 author 값이 있어야 합니다.');
    reference=nonempty.map(r=>({title:r[t].trim(),author:r[a].trim(),publisher:r[p]?.trim()||'',isbn:r[isbn]?.trim()||'',source:'사용자 기준 목록 · 공식 검증 전'}));$('mode').value='reference';invalidate();status('reference-status',`기준 목록 ${reference.length}건을 읽었습니다. 이 목록 자체의 정확성은 별도로 확인해 주세요.`);
  }catch(error){status('reference-status',error.message);}
};
$('compare-button').onclick=async()=>{
  authorDrafts.clear();
  if(!entries.length){status('reference-status','먼저 도서 항목을 추출해 주세요.');return;}
  if(entries.some(b=>!b.title.trim()||!b.author.trim())){status('reference-status','모든 항목의 책이름과 저자를 채워 주세요.');return;}
  if($('mode').value==='api'){
    const version=++compareVersion,results=[],cache=new Map();$('compare-button').disabled=true;stopButton.hidden=false;decisions.clear();$('export').disabled=true;xlsxButton.disabled=true;
    try{for(let i=0;i<entries.length;i++){
      if(version!==compareVersion)return;status('reference-status',`${i+1}/${entries.length}권 검색 중 · 책 제목만 서버로 전송합니다.`);let books=cache.get(entries[i].title);
      if(!books){const data=await lookupTitle(entries[i].title,version,`${i+1}/${entries.length}권`);books=data.books.filter(b=>/[가-힣]/.test(b.title)).map(b=>{const raw=b.author||'',needsReview=!/[가-힣]/.test(raw)||/[A-Za-z]/.test(raw)||raw.includes(' / ');return needsReview?{...b,relatedPeople:raw,author:'',authorNeedsReview:true}:b;});cache.set(entries[i].title,books);}
      results.push(rankCandidates(entries[i],books));
    }if(version!==compareVersion)return;ranked=results;renderResults();$('export').disabled=false;status('reference-status','국립중앙도서관 검색 완료 · 검색어별 첫 50건 안에서 비교했습니다. 후보가 없으면 제목을 고쳐 다시 찾아보세요. 저자·판본은 직접 확인해 주세요.');
    }catch(error){if(version===compareVersion){ranked=[];$('results').className='empty';$('results').textContent='검색을 완료하지 못했습니다. 원문을 수정하지 않았습니다.';status('reference-status',error.message);}}
    finally{if(version===compareVersion){$('compare-button').disabled=false;stopButton.hidden=true;}}return;
  }
  const catalog=$('mode').value==='demo'?demoCatalog:reference;if(!catalog.length){status('reference-status','기준 CSV를 먼저 불러와 주세요.');return;}
  ranked=entries.map(e=>rankCandidates(e,catalog));decisions.clear();renderResults();$('export').disabled=false;status('reference-status',$('mode').value==='demo'?'연습용 가상 도서와 비교한 결과입니다. 실제 서지 검증 결과가 아닙니다.':'사용자가 제공한 기준 목록과 비교했습니다. 국립중앙도서관 검색 결과가 아닙니다.');
};
function renderResults(){
  $('results').replaceChildren();$('results').className='';
  entries.forEach((entry,i)=>{
    const candidates=ranked[i],chosen=decisions.get(i);const card=el('article',undefined,'result');const exact=candidates.some(b=>b.exact);
    card.append(el('span',exact?'기준 목록과 표기 일치':candidates.length?'확인이 필요해요':'후보 없음 · 오류 여부 미확인','badge'+(exact?' exact':'')),el('h3',`${i+1}. ${entry.title}(${entry.author})`),el('p',`가져온 원문: ${entry.original}`,'original'));
    if(candidates.length&&!exact)card.append(el('p','혹시 이 책일까요? 제목과 저자를 함께 확인해 주세요.','hint'));
    candidates.forEach((b,j)=>{
      const draftKey=`${i}:${j}`,candidateAuthor=authorDrafts.get(draftKey)||b.author;
      const item=el('div',undefined,'candidate'+(chosen?.index===j?' chosen':'')),info=el('div');info.append(el('strong',`${b.title}(${candidateAuthor||'저자 확인 필요'})`),el('p',`${b.publisher||'출판사 미제공'} · ISBN ${b.isbn||'미제공'}`),el('p',b.source),el('span',`제목 유사도 ${Math.round(b.titleScore*100)} · 저자 유사도 ${Math.round(b.authorScore*100)} / 100`,'score'));
      if(b.sourceUrl){const sourceLink=el('a','제공처 안내');sourceLink.href=b.sourceUrl;sourceLink.target='_blank';sourceLink.rel='noopener noreferrer';info.append(sourceLink);}
      const validAuthor=b.authorNeedsReview?(/[가-힣]/.test(candidateAuthor)&&!/[A-Za-z]/.test(candidateAuthor)):!!candidateAuthor;
      const btn=el('button',!validAuthor?'저자 확인 필요':chosen?.index===j?'수정 후보 선택됨':'이 책으로 수정',chosen?.index===j?'primary':'secondary');btn.disabled=!validAuthor;btn.setAttribute('aria-pressed',String(chosen?.index===j));
      if(b.authorNeedsReview){
        info.append(el('p','원저자·역자가 섞였거나 영문 인명만 있어 한글 저자명을 확정하지 못했어요. 확인한 경우에만 입력해 주세요.','hint'));
        const details=el('details'),summary=el('summary','제공된 관련 인명 보기');details.append(summary,el('p',b.relatedPeople||'미제공'));info.append(details);
        const label=el('label','확인한 한글 원저자명'),input=el('input');input.maxLength=100;input.value=authorDrafts.get(draftKey)||'';input.placeholder='책의 저자 표기를 확인한 뒤 입력';input.setAttribute('aria-label',`${i+1}번째 책 ${j+1}번째 후보의 확인한 한글 원저자명`);input.oninput=()=>{const value=input.value.trim();authorDrafts.set(draftKey,value);if(decisions.get(i)?.index===j){decisions.delete(i);item.classList.remove('chosen');btn.className='secondary';btn.setAttribute('aria-pressed','false');renderDuplicates();xlsxButton.disabled=!Array.from(decisions.values()).some(d=>d.state==='후보 선택');status('decision-status','저자 입력이 바뀌었습니다. 확인한 저자로 다시 선택해 주세요.');}btn.disabled=!/[가-힣]/.test(value)||/[A-Za-z]/.test(value);btn.textContent=btn.disabled?'저자 확인 필요':'확인한 저자로 수정';};label.append(input);info.append(label);
      }
      btn.onclick=()=>{const author=authorDrafts.get(draftKey)||b.author;if(!author||(b.authorNeedsReview&&(!/[가-힣]/.test(author)||/[A-Za-z]/.test(author))))return;decisions.set(i,{index:j,title:b.title,author,isbn:b.isbn,publisher:b.publisher,authorSource:b.authorNeedsReview?'사용자 확인':'서지정보',state:'후보 선택'});renderResults();};item.append(info,btn);card.append(item);
    });
    const tools=el('div',undefined,'result-tools');const keep=el('button','원문 유지','quiet');keep.onclick=()=>{decisions.set(i,{title:entry.title,author:entry.author,state:'원문 유지'});renderResults();};
    const defer=el('button','판단 보류','quiet');defer.onclick=()=>{decisions.set(i,{state:'판단 보류'});renderResults();};const clear=el('button','선택 해제','quiet');clear.onclick=()=>{decisions.delete(i);renderResults();};tools.append(keep,defer,clear);if(chosen)tools.append(el('span',chosen.state==='후보 선택'?`선택: ${chosen.title}(${chosen.author})`:chosen.state));card.append(tools);$('results').append(card);
  });status('decision-status',`${entries.length}권 중 ${decisions.size}권 검토 표시 · 미검토 ${entries.length-decisions.size}권`);xlsxButton.disabled=!workbook||!sourceSelection||!Array.from(decisions.values()).some(d=>d.state==='후보 선택');renderDuplicates();
}
$('export').onclick=()=>{
  if(!ranked.length)return;renderDuplicates();const rows=[['번호','원문','입력 책이름','입력 저자','상태','선택 책이름','선택 저자','선택 표기','출판사','ISBN','비교 기준','저자 확인 방식','학생 구분','학년','과목 또는 영역','원본 셀','중복 확인']];
  entries.forEach((e,i)=>{const d=decisions.get(i),c=e.context||{},duplicates=duplicateState.groups.filter(g=>g.occurrences.some(b=>b.index===i)).map(g=>g.level==='error'?'같은 학년 중복 · 수정 필요':g.level==='info'?'다른 학년 중복 · 참고 확인':'동명 도서 · 저자 확인');rows.push([i+1,e.original,e.title,e.author,d?.state||'미검토',d?.title||'',d?.author||'',d?.title?`${d.title}(${d.author})`:'',d?.publisher||'',d?.isbn||'',$('mode').value==='api'?'국립중앙도서관':$('mode').value==='demo'?'연습용 가상 도서':'사용자 기준 목록 · 공식 검증 전',d?.authorSource||'',c.studentKey||'',c.grade||'',c.subject||'',c.address||'',duplicates.join(' / ')]);});
  const blob=new Blob(['\uFEFF'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=el('a');link.href=url;link.download='책맞춤_검토결과.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('decision-status','검토 결과를 다운로드했습니다. 미검토·보류 항목도 포함됩니다.');
};
$('reset').onclick=()=>{revision++;busy=false;workbook=null;sourceSelection=null;pendingChanges=[];$('xlsx-dialog').close();entries=[];reference=[];sheets=[];ranked=[];decisions.clear();for(const id of ['input','file','reference-file'])$(id).value='';$('sheet-options').hidden=true;$('mode').value='demo';$('issues').replaceChildren();for(const id of ['file-status','reference-status','decision-status'])status(id,'');$('extract').disabled=false;$('use-column').disabled=false;$('sample').disabled=false;invalidate();renderEntries();};
xlsxButton.onclick=()=>{
 try{renderDuplicates();const plan=planChanges(entries,decisions);pendingChanges=plan.changes;pendingHasDuplicateErrors=duplicateState.errorCount>0;$('xlsx-preview').replaceChildren();
   if(pendingHasDuplicateErrors)$('xlsx-preview').append(el('p',`같은 학년의 중복 ${duplicateState.errorCount}건이 남아 있습니다. 자동으로 책을 삭제하지 않습니다. 이 파일은 중복을 추가 검토해야 하는 '_검토중.xlsx'로 저장합니다.`,'issue'));
   if(unparsedCount)$('xlsx-preview').append(el('p',`분리 확인이 필요한 ${unparsedCount}줄이 남아 있어 일부 기재는 검사하지 못했습니다. '_검토중.xlsx'로 저장합니다.`,'issue'));
   if(plan.blocked.length)for(const message of plan.blocked)$('xlsx-preview').append(el('p',message,'issue'));
   if(!pendingChanges.length)$('xlsx-preview').append(el('p','원본과 다른 수정 항목이 없습니다. 선택한 후보가 원문과 같거나 원본 셀 연결이 필요합니다.','hint'));
   for(const change of pendingChanges){const row=el('div',undefined,'xlsx-change');row.append(el('strong',`${sourceSelection.sheet.sheet} · ${change.address}`),el('p','수정 전','hint'),el('pre',change.before),el('p','수정 후','hint'),el('pre',change.after));$('xlsx-preview').append(row);}
   $('xlsx-confirm').disabled=!pendingChanges.length;$('xlsx-dialog').showModal();
 }catch(error){status('decision-status',error.message);}
};
$('xlsx-cancel').onclick=()=>$('xlsx-dialog').close();
$('reset').addEventListener('click',()=>{modeTouched=false;$('mode').value=apiOption.disabled?'demo':'api';});
$('xlsx-confirm').onclick=async()=>{const token=revision;$('xlsx-confirm').disabled=true;try{
 const blob=await correctedWorkbook(workbook,sourceSelection.sheet,pendingChanges);if(token!==revision)return;const needsReview=pendingHasDuplicateErrors||unparsedCount>0,url=URL.createObjectURL(blob),link=el('a');link.href=url;link.download=workbook.name.replace(/\.xlsx$/i,'')+(needsReview?'_검토중.xlsx':'_수정본.xlsx');link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);$('xlsx-dialog').close();status('decision-status',`${pendingChanges.length}개 셀을 반영한 ${needsReview?'검토용 파일':'수정본'}을 다운로드했습니다. 원본과 대조해 주세요.`);
 }catch(error){status('decision-status',`수정본 생성 실패: ${error.message}`);$('xlsx-dialog').close();}finally{$('xlsx-confirm').disabled=false;}};
