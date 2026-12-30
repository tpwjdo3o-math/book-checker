import {normalize} from './core.mjs';
import {assess} from './batch.mjs';
export function partialTitle(title){
 return partialTitles(title)[0]||'';
}
export function partialTitles(title){
 const words=title.replace(/[,，:：]/g,' ').trim().split(/\s+/);
 const compact=words.join('');if(compact.length<3)return [];
 const size=Math.max(1,Math.ceil(words.length/2)),fragments=words.length>1?[words.slice(0,size).join(' '),words.slice(-size).join(' ')]:[compact.slice(0,-1),compact.slice(1)];
 return [...new Set(fragments.filter(v=>normalize(v).length>=2&&normalize(v)!==normalize(title)))].slice(0,2);
}
export async function runSearch({entries,lookup,naverLookup=null,fallbackLookup=null,fallbackProvider='naver',cache=new Map(),isCurrent=()=>true,onResult=()=>{},onProgress=()=>{},concurrency=2}){
 const secondary=fallbackLookup||naverLookup;
 const groups=new Map(),results=new Map(),pending=new Map(),pool=new Map();let fatal=null,completed=0,requests=0;
 for(const entry of entries){const key=normalize(entry.title);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(entry);}
 const publish=(entry,result)=>{results.set(entry.index,result);onResult(entry,result);};
 const remember=books=>{for(const b of books)pool.set(JSON.stringify([b.title,b.author,b.isbn]),b);};
 function relatedPool(entry){const title=normalize(entry.title),letters=new Set(title);return [...pool.values()].filter(b=>{const other=normalize(b.title);if(!other||Math.min(title.length,other.length)/Math.max(title.length,other.length)<.45)return false;const overlap=[...letters].filter(c=>other.includes(c)).length;return overlap/Math.max(1,letters.size)>=.6;});}
 async function query(title,provider='nl'){
  const key=provider+':'+normalize(title);if(cache.has(key)){const books=cache.get(key);remember(books);return books;}if(pending.has(key))return pending.get(key);
  const work=(async()=>{requests++;const data=await (provider!=='nl'?secondary:lookup)(title);if(data.error)throw Error(data.error);const books=data.books||[];cache.set(key,books);remember(books);return books;})();pending.set(key,work);try{return await work;}finally{pending.delete(key);}
 }
 async function workers(tasks,work){let cursor=0;await Promise.all(Array.from({length:Math.min(concurrency,tasks.length)},async()=>{while(cursor<tasks.length&&isCurrent()&&!fatal){const task=tasks[cursor++];await work(task);}}));}
 await workers([...groups.values()],async group=>{
  try{const books=await query(group[0].title);if(!isCurrent())return;const assessed=new Map();for(const entry of group){const key=normalize(entry.author);if(!assessed.has(key))assessed.set(key,assess(entry,books));publish(entry,assessed.get(key));}}
  catch(error){if(!isCurrent())return;const quota=/오늘.*한도|내일|일일.*한도|daily|quota|할당량/i.test(error.message);if(quota)fatal=error;for(const entry of group)publish(entry,{state:'error',reason:quota?'quota':'lookup_error',error:error.message,candidates:[]});}
  completed+=group.length;onProgress({completed,total:entries.length,requests,phase:'primary'});
 });
 if(fatal)for(const entry of entries)if(!results.has(entry.index))publish(entry,{state:'error',reason:'quota',error:fatal.message,candidates:[]});
 const libraryFailure=fatal;
 if(secondary)fatal=null;
 // Reuse all responses before any extra request: another student's correctly typed
 // title may already contain the candidate for a misspelled entry.
 for(const group of groups.values()){
  if(!isCurrent())break;
  const candidates=relatedPool(group[0]),assessed=new Map();for(const entry of group){const existing=results.get(entry.index);if(existing?.state!=='unknown')continue;const key=normalize(entry.author);if(!assessed.has(key))assessed.set(key,assess(entry,candidates));const result=assessed.get(key);if(result.state!=='unknown')publish(entry,result);}
 }
 if(secondary)await workers([...groups.values()].filter(group=>group.some(e=>!['ok','typo'].includes(results.get(e.index)?.state))),async group=>{
  try{const books=await query(group[0].title,fallbackProvider);if(!isCurrent())return;const candidates=[...relatedPool(group[0]),...books];for(const entry of group){const old=results.get(entry.index);if(['ok','typo'].includes(old?.state))continue;const result=assess(entry,candidates);if(result.state!=='unknown'||old?.state==='error')publish(entry,result);}}
  catch(error){if(!isCurrent())return;if(/오늘.*한도|내일|일일.*한도|daily|quota|할당량/i.test(error.message))fatal=error;for(const entry of group){const old=results.get(entry.index);if(!['ok','typo'].includes(old?.state))publish(entry,{...old,secondaryError:{provider:fallbackProvider,message:error.message}});}}
  onProgress({completed,total:entries.length,requests,phase:fallbackProvider});
 });
 const fallback=[...groups.values()].filter(group=>group.some(e=>results.get(e.index)?.state==='unknown')&&partialTitle(group[0].title));
 await workers(fallback,async group=>{
  try{for(const fragment of partialTitles(group[0].title)){if(!isCurrent()||fatal||group.every(e=>results.get(e.index)?.state!=='unknown'))break;const books=await query(fragment,secondary?fallbackProvider:'nl');if(!isCurrent())return;const candidates=[...relatedPool(group[0]),...books],assessed=new Map();for(const entry of group)if(results.get(entry.index)?.state==='unknown'){const key=normalize(entry.author);if(!assessed.has(key))assessed.set(key,assess(entry,candidates));publish(entry,assessed.get(key));}}}
  catch(error){if(!isCurrent())return;if(/오늘.*한도|내일|일일.*한도|daily|quota|할당량/i.test(error.message))fatal=error;for(const entry of group)if(results.get(entry.index)?.state==='unknown')publish(entry,{...results.get(entry.index),reason:'lookup_error',error:'추가 검색 실패: '+error.message});}
  onProgress({completed,total:entries.length,requests,phase:'fallback'});
 });
 if(fatal&&isCurrent())for(const entry of entries)if(!results.has(entry.index))publish(entry,{state:'error',reason:'quota',error:fatal.message,candidates:[]});
 return {results,requests,uniqueTitles:groups.size,fatal:fatal?.message||([...results.values()].some(r=>r.state==='error')?libraryFailure?.message||'':'')};
}
