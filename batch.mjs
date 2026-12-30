import {parseEntries,rankCandidates,normalize} from './core.mjs';
import {attachOrigins,columnText,detectColumns} from './workbook.mjs';
export function hasISBN(value){
 const parts=String(value||'').split(/\s*\/\s*|[,;\n]/);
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
export function assess(entry,books){
 const candidates=rankCandidates(entry,books).filter(b=>/[가-힣]/.test(b.title));
 const usable=b=>hasISBN(b.isbn)&&/[가-힣]/.test(b.author||'')&&!/[A-Za-z]/.test(b.author)&&!b.author.includes(' / ');
 const exact=candidates.find(b=>b.exact&&usable(b));if(exact)return {state:'ok',candidate:exact,candidates};
 const choices=candidates.filter(b=>usable(b)&&b.titleScore>=.65&&b.authorScore>=.6&&b.score>=.72);
 const best=choices[0],different=best&&choices.find(b=>normalize(b.title)!==normalize(best.title)||normalize(b.author)!==normalize(best.author));
 if(best&&(!different||best.score-different.score>=.06))return {state:'typo',candidate:best,candidates};
 return {state:'unknown',candidate:null,candidates};
}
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
