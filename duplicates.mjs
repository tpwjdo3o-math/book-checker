import {normalize} from './core.mjs';
export function effectiveBooks(entries,decisions=new Map()){
 return entries.map((entry,index)=>{const d=decisions.get(index);return {...entry,index,title:d?.state==='후보 선택'?d.title:entry.title,author:d?.state==='후보 선택'?d.author:entry.author};});
}
export function findDuplicates(entries,decisions=new Map()){
 const books=effectiveBooks(entries,decisions),buckets=new Map(),groups=new Map();let unchecked=0;
 for(const book of books){const c=book.context;if(!c?.studentKey||!c?.grade||!c?.subject){unchecked++;continue;}const key=JSON.stringify([String(c.studentKey).trim(),normalize(book.title)]);if(!normalize(book.title))continue;if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(book);}
 for(const bucket of buckets.values())for(let i=0;i<bucket.length;i++)for(let j=i+1;j<bucket.length;j++){
   const a=bucket[i],b=bucket[j],sameGrade=String(a.context.grade).trim()===String(b.context.grade).trim();
   const authorA=normalize(a.author),authorB=normalize(b.author),confirmed=!!authorA&&authorA===authorB;
   const level=sameGrade?(confirmed?'error':'warning'):'info';
   const gradeKey=sameGrade?String(a.context.grade).trim():'across';
   const authorKey=confirmed?authorA:'uncertain';
   const key=JSON.stringify([level,a.context.studentKey,normalize(a.title),gradeKey,authorKey]);
   if(!groups.has(key))groups.set(key,{level,title:a.title,author:confirmed?a.author:'저자 표기 비교 필요',studentKey:a.context.studentKey,confirmed,occurrences:new Map()});
   const g=groups.get(key);g.occurrences.set(a.index,a);g.occurrences.set(b.index,b);
 }
 const result=Array.from(groups.values()).map(g=>({...g,occurrences:Array.from(g.occurrences.values())}));
 return {groups:result.sort((a,b)=>({error:0,warning:1,info:2}[a.level]-{error:0,warning:1,info:2}[b.level])),unchecked,errorCount:result.filter(g=>g.level==='error').length,warningCount:result.filter(g=>g.level==='warning').length,infoCount:result.filter(g=>g.level==='info').length};
}
