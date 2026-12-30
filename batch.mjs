import {parseEntries,similarity,normalize} from './core.mjs';
import {attachOrigins,columnText,detectColumns} from './workbook.mjs';
export function hasISBN(value){
 const parts=String(value||'').match(/(?<!\d)(?:97[89](?:[- ]?\d){10}|\d(?:[- ]?\d){8}[- ]?[\dXx])(?!\d)/g)||[];
 return parts.some(part=>{const s=part.replace(/[^\dXx]/g,'').toUpperCase();if(/^\d{13}$/.test(s))return [...s].reduce((n,c,i)=>n+Number(c)*(i%2?3:1),0)%10===0;if(/^\d{9}[\dX]$/.test(s))return [...s].reduce((n,c,i)=>n+(c==='X'?10:Number(c))*(10-i),0)%11===0;return false;});
}
export function prepareSheet(sheet){
 const mapping=detectColumns(sheet);if(mapping.book===null)return null;
 const selection=columnText(sheet,mapping.book,mapping),parsed=parseEntries(selection.text);
 attachOrigins(parsed.books,selection.origins);
 const records=new Map();
 for(const origin of selection.origins.values()){
  if(!origin.value.includes('(')&&!origin.value.includes('（'))continue;
  if(!records.has(origin.address))records.set(origin.address,{id:sheet.sheet+'!'+origin.address,sheet,origin,context:origin.context,original:origin.value,entries:[],issues:[]});
 }
 for(const entry of parsed.books){const record=records.get(entry.origin?.address);if(record)record.entries.push(entry);}
 for(const issue of parsed.issues){const record=records.get(selection.origins.get(issue.line)?.address);if(record)record.issues.push(issue.reason);}
 return {records:[...records.values()],mapping};
}
function personNames(value){
 return String(value||'').split(/\s*[/;；|,，·]\s*/).map(s=>s.replace(/^\s*(?:지은이|저자|글|그림|옮긴이|역자)\s*[:：]\s*/,'').replace(/\s+(?:지음|글|그림|옮김|저|역)\s*$/,'').replace(/\s*(?:외\s*\d*\s*(?:명|인)?|등)\s*$/,'').trim()).filter(Boolean);
}
export function compareAuthors(input,provided){
 const wanted=personNames(input),available=personNames(provided).filter(n=>/[가-힣]/.test(n));
 if(!wanted.length||!available.length)return {exact:false,score:0,author:'',unambiguous:false};
 const matches=wanted.map(name=>{const ranked=available.map(author=>({author,score:similarity(name,author)})).sort((a,b)=>b.score-a.score);return {...ranked[0],exact:normalize(name)===normalize(ranked[0].author),unambiguous:!ranked[1]||ranked[0].score-ranked[1].score>=.06||normalize(ranked[0].author)===normalize(ranked[1].author)};});
 const exact=matches.every(m=>m.exact),suffix=/\s*(외\s*\d*\s*(?:명|인)?|등)\s*$/.exec(input)?.[1];
 return {exact,score:matches.reduce((n,m)=>n+m.score,0)/matches.length,author:exact?input:matches.map(m=>m.author).join(', ')+(suffix?' '+suffix:''),unambiguous:matches.every(m=>m.unambiguous),singleAvailable:new Set(available.map(normalize)).size===1};
}
export function assess(entry,books){
 const all=books.filter(b=>/[가-힣]/.test(b.title)).map(book=>{const names=compareAuthors(entry.author,book.author),titleScore=similarity(entry.title,book.title);return {...book,relatedPeople:book.author,author:names.author,titleScore,authorScore:names.score,score:.75*titleScore+.25*names.score,exact:titleScore===1&&names.exact,names};}).filter(b=>b.titleScore>=.42&&(b.score>=.5||b.authorScore===1)).sort((a,b)=>b.score-a.score).slice(0,100),candidates=all.slice(0,5);
 const usable=b=>hasISBN(b.isbn)&&!!b.author&&b.names.unambiguous;
 const exact=all.find(b=>b.exact&&hasISBN(b.isbn));if(exact)return {state:'ok',candidate:exact,candidates,reason:'exact',titleFound:true};
 const exactTitles=all.filter(b=>usable(b)&&b.titleScore===1),uniqueAuthor=new Set(exactTitles.map(b=>normalize(b.author))).size===1;
 const choices=all.filter(b=>usable(b)&&b.titleScore>=.65&&b.score>=.72&&(b.authorScore>=.6||b.titleScore===1&&uniqueAuthor&&b.names.singleAvailable));
 const best=choices[0],different=best&&choices.find(b=>normalize(b.title)!==normalize(best.title)||normalize(b.author)!==normalize(best.author));
 if(best&&(!different||best.score-different.score>=.06))return {state:'typo',candidate:best,candidates,reason:'suggestion',titleFound:best.titleScore>=.9};
 const found=all.find(b=>b.titleScore>=.9);
 if(found){
  const reason=!hasISBN(found.isbn)?'isbn_missing':!found.relatedPeople?'author_missing':!found.author?'author_language':'author_review';
  return {state:'review',candidate:null,candidates,evidence:found,reason,titleFound:true};
 }
 return {state:'unknown',candidate:null,candidates,reason:books.length?'no_close_title':'no_results',titleFound:false};
}
export const reasonText={isbn_missing:'책 제목은 찾았지만 ISBN이 미제공되었거나 확인되지 않습니다.',author_missing:'책 제목은 찾았지만 저자 정보가 없습니다.',author_language:'책 제목은 찾았지만 저자가 외국어로 제공되어 한글 표기를 확인하지 못했습니다.',coauthors:'책 제목은 찾았습니다. 공저자·역자가 함께 있어 저자 표기를 추가 확인해야 합니다.',author_review:'책 제목은 찾았지만 입력한 저자와 일치 여부를 확정하지 못했습니다.',no_close_title:'응답 안에서 충분히 비슷한 제목을 찾지 못했습니다.',no_results:'도서관 검색 결과가 없습니다.',lookup_error:'검색 연결에 실패했습니다.',quota:'검색 한도로 인해 조회하지 못했습니다.'};
export function recordText(record,decisions){
 let value=record.original;
 const edits=record.entries.filter(e=>decisions.has(e.index)&&e.origin).map(e=>({start:e.origin.start,end:e.origin.end,value:decisions.get(e.index)})).sort((a,b)=>b.start-a.start);
 for(const edit of edits)value=value.slice(0,edit.start)+`${edit.value.title}(${edit.value.author})`+value.slice(edit.end);
 return value;
}
export function studentGroups(records){
 const groups=new Map();
 for(const record of records){const c=record.context||{},key=c.studentKey?JSON.stringify([record.sheet.sheet,c.studentKey]):record.id;
  if(!groups.has(key))groups.set(key,{key,number:c.studentKey||'',sheet:record.sheet.sheet,records:[]});groups.get(key).records.push(record);
 }
 return [...groups.values()];
}
