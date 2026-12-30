const NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const list=(node,name)=>Array.from(node.getElementsByTagNameNS('*',name));
const parse=s=>{const doc=new DOMParser().parseFromString(s,'application/xml');if(list(doc,'parsererror').length)throw Error('엑셀 XML 형식을 읽지 못했습니다.');return doc;};
const compact=s=>String(s??'').replace(/\s+/g,'');
const headers=new Set(['독서활동상황','독서목록','도서목록','책이름(저자)','도서명(저자)','독서활동']);
export function columnName(index){let n=index+1,s='';while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}return s;}
export function detectColumns(sheet){
 const found={student:null,grade:null,subject:null,book:null},scores=new Map();
 for(const c of sheet.cells){const v=compact(c.value);if(c.row<=40){if(['학번','학생구분','익명ID'].includes(v))found.student=c.col;else if(v==='번호'&&found.student===null)found.student=c.col;if(v==='학년')found.grade=c.col;if(['과목또는영역','과목','영역','교과','과목/영역'].includes(v))found.subject=c.col;if(headers.has(v))found.book=c.col;}
   if(!headers.has(v)&&/[^()]+\([^()]+\)/.test(c.value))scores.set(c.col,(scores.get(c.col)||0)+1);
 }
 if(found.book===null&&scores.size)found.book=[...scores].sort((a,b)=>b[1]-a[1])[0][0];
 return found;
}
function columnIndex(ref){return Array.from(ref.match(/^[A-Z]+/)?.[0]||'').reduce((a,c)=>a*26+c.charCodeAt(0)-64,0)-1;}
export async function readWorkbook(file){
 const zip=await window.JSZip.loadAsync(await file.arrayBuffer());
 if(Object.keys(zip.files).some(n=>n.startsWith('_xmlsignatures/')))throw Error('전자서명된 엑셀은 수정본을 생성할 수 없습니다. 서명 없는 복사본을 사용해 주세요.');
 const read=async name=>{const item=zip.file(name);if(!item)throw Error('엑셀 구성 파일을 찾지 못했습니다.');return item.async('string');};
 const workbook=parse(await read('xl/workbook.xml')),rels=parse(await read('xl/_rels/workbook.xml.rels'));
 const shared=zip.file('xl/sharedStrings.xml')?list(parse(await read('xl/sharedStrings.xml')),'si').map(si=>({text:list(si,'t').map(t=>t.textContent).join(''),rich:list(si,'r').length>0})):[];
 const sheets=[];
 for(const sheet of list(workbook,'sheet')){
   const id=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');const rel=list(rels,'Relationship').find(r=>r.getAttribute('Id')===id);
   if(!rel||rel.getAttribute('TargetMode')==='External')continue;
   const target=rel.getAttribute('Target');const parts=(target.startsWith('/')?target.slice(1):'xl/'+target).split('/'),clean=[];
   for(const p of parts){if(p==='..')clean.pop();else if(p!=='.'&&p)clean.push(p);}const filePath=clean.join('/');if(!filePath.startsWith('xl/'))throw Error('지원하지 않는 시트 경로입니다.');
   const xml=await read(filePath),doc=parse(xml),cells=[],data=[];
   for(const c of list(doc,'c')){
     const address=c.getAttribute('r');if(!/^[A-Z]+[1-9]\d*$/.test(address))continue;
     const row=Number(address.match(/\d+$/)[0]),col=columnIndex(address);if(row>50000||col>200)continue;
     const type=c.getAttribute('t'),v=list(c,'v')[0]?.textContent||'';
     const value=type==='s'?shared[Number(v)]?.text||'':type==='inlineStr'?list(c,'t').map(t=>t.textContent).join(''):v;
     const formula=list(c,'f').length>0,rich=type==='s'?shared[Number(v)]?.rich:list(c,'r').length>0;
     cells.push({address,row,col,value,formula,rich});data[row-1]??=[];data[row-1][col]=value;
   }
   const merges=list(doc,'mergeCell').map(m=>m.getAttribute('ref')).filter(Boolean);
   sheets.push({sheet:sheet.getAttribute('name'),path:filePath,xml,cells,data,merges});
 }
 return {zip,sheets,name:file.name};
}
export function columnText(sheet,col,mapping={}){
 const origins=new Map();let text='',line=1;
 const byAddress=new Map(sheet.cells.map(c=>[c.address,c]));
 // Excel often serializes styled, empty <c> elements inside a merged range.
 // Resolve the merge anchor before inspecting the individual cell: an empty
 // B16 inside B14:B18 is still student B14, not an unknown student.
 const mergedRanges=(sheet.merges||[]).map(range=>{const [start,end=start]=range.split(':');return {start,r1:Number(start.match(/\d+/)[0]),r2:Number(end.match(/\d+/)[0]),c1:columnIndex(start),c2:columnIndex(end)};});
 const readContext=(row,col)=>{if(col===null||col===undefined||col==='')return '';col=Number(col);const merged=mergedRanges.find(m=>row>=m.r1&&row<=m.r2&&col>=m.c1&&col<=m.c2);const ref=merged?merged.start:columnName(col)+row;return String(byAddress.get(ref)?.value??'').trim();};
 for(const cell of sheet.cells.filter(c=>c.col===col&&c.value.trim()&&!headers.has(compact(c.value))).sort((a,b)=>a.row-b.row)){
   const value=cell.value.replace(/\r\n?/g,'\n');const origin={...cell};
   const studentKey=readContext(cell.row,mapping.student),gradeRaw=readContext(cell.row,mapping.grade),subject=readContext(cell.row,mapping.subject);
   origin.context={studentKey,grade:/^[1-6](?:학년)?$/.test(compact(gradeRaw))?compact(gradeRaw).replace('학년',''):'',subject,sheet:sheet.sheet,address:cell.address};
   for(let n=0;n<value.split('\n').length;n++)origins.set(line+n,origin);
   text+=(text?'\n':'')+value;line+=value.split('\n').length;
 }
 return {text,origins};
}
export function attachOrigins(entries,origins){
 const cursors=new Map();for(const entry of entries){const cell=origins.get(entry.line);if(!cell)continue;const start=cell.value.indexOf(entry.original,cursors.get(cell.address)||0);if(start<0)continue;entry.origin={...cell,start,end:start+entry.original.length};entry.context=cell.context;cursors.set(cell.address,start+entry.original.length);}
 return entries;
}
export function planChanges(entries,decisions){
 const grouped=new Map(),blocked=[];
 for(const [i,d] of decisions){if(d.state!=='후보 선택')continue;const e=entries[i],o=e.origin;if(!o){blocked.push(`${i+1}번째: 원본 셀 위치를 연결하지 못했습니다.`);continue;}
   if(o.formula||o.rich){blocked.push(`${o.address}: 수식 또는 셀 안의 여러 글꼴 서식이 있어 자동 수정에서 제외됩니다.`);continue;}
   const replacement=`${d.title}(${d.author})`;if(replacement===e.original)continue;
   if(!grouped.has(o.address))grouped.set(o.address,{address:o.address,before:o.value,edits:[]});grouped.get(o.address).edits.push({start:o.start,end:o.end,replacement});
 }
 const changes=[];for(const group of grouped.values()){
   let after=group.before,limit=Infinity;for(const edit of group.edits.sort((a,b)=>b.start-a.start)){if(edit.end>limit)throw Error('겹치는 수정 항목이 있습니다. 목록을 다시 추출해 주세요.');after=after.slice(0,edit.start)+edit.replacement+after.slice(edit.end);limit=edit.start;}
   if(after.length>32767)throw Error(`${group.address}: 엑셀 셀의 최대 글자 수를 초과합니다.`);changes.push({address:group.address,before:group.before,after});
 }
 return {changes,blocked};
}
export async function correctedWorkbook(workbook,sheet,changes){
 const doc=parse(sheet.xml);for(const change of changes){const cell=list(doc,'c').find(c=>c.getAttribute('r')===change.address);if(!cell)throw Error('수정 대상 셀이 없어 중단했습니다.');
   if(list(cell,'f').length)throw Error('수식 셀은 수정할 수 없습니다.');
   for(const child of Array.from(cell.children))if(['v','is','f'].includes(child.localName))child.remove();
   cell.setAttribute('t','inlineStr');const inline=doc.createElementNS(NS,'is'),text=doc.createElementNS(NS,'t');text.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');text.textContent=change.after;inline.append(text);cell.append(inline);
 }
 // Work from a new ZIP object on every export so the original stays untouched.
 const output=await window.JSZip.loadAsync(await workbook.zip.generateAsync({type:'uint8array'}));output.file(sheet.path,new XMLSerializer().serializeToString(doc));
 return output.generateAsync({type:'blob',compression:'DEFLATE',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
