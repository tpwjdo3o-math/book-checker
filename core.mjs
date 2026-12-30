export const normalize=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');
export function distance(a,b){
  a=Array.from(a);b=Array.from(b);let prev=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){const row=[i];for(let j=1;j<=b.length;j++)row[j]=Math.min(row[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));prev=row;}
  return prev[b.length];
}
function jamo(s){return Array.from(s).map(c=>{const n=c.charCodeAt(0)-44032;return n>=0&&n<11172?String.fromCharCode(0x1100+Math.floor(n/588),0x1161+Math.floor(n%588/28))+(n%28?String.fromCharCode(0x11a7+n%28):''):c;}).join('');}
export function similarity(a,b){a=normalize(a);b=normalize(b);if(!a||!b)return 0;return Math.max(1-distance(a,b)/Math.max(a.length,b.length),.95*(1-distance(jamo(a),jamo(b))/Math.max(jamo(a).length,jamo(b).length)));}
export function parseEntries(text){
  const books=[],issues=[];
  for(const [lineIndex,raw] of String(text).replace(/\r/g,'').split('\n').entries()){
    const line=raw.trim();if(!line)continue;
    let depth=0,start=-1,cursor=0,found=0;
    const pairs=[];for(let i=0;i<line.length;i++){if(line[i]==='('||line[i]==='（'){if(depth===0)start=i;depth++;}else if(line[i]===')'||line[i]==='）'){depth--;if(depth<0){depth=0;start=-1;}else if(depth===0&&start>=0)pairs.push([start,i]);}}
    // A top-level pair is an author only when followed by a separator/end.
    // This keeps parentheses inside a title: 책(개정판)(저자).
    for(const [a,b] of pairs){
      const next=line.slice(b+1);if(next&&!/^\s*(?:[,，;；·]|$)/.test(next))continue;
      const title=line.slice(cursor,a).replace(/^[\s,，;；·]+/,'').trim();const author=line.slice(a+1,b).trim();
      if(title&&author){books.push({original:line.slice(cursor,b+1).replace(/^[\s,，;；·]+/,'').trim(),title,author,line:lineIndex+1});found++;cursor=b+1;}
    }
    if(depth||!found||line.slice(cursor).replace(/[\s,，;；·]/g,''))issues.push({line:lineIndex+1,text:line,reason:depth?'괄호가 닫히지 않았어요.':'책이름(저자) 형식과 책 사이의 쉼표를 확인해 주세요.'});
  }
  return {books,issues};
}
export function rankCandidates(entry,catalog,limit=5){
  return catalog.map(book=>{const titleScore=similarity(entry.title,book.title),authorScore=similarity(entry.author,book.author);return {...book,titleScore,authorScore,score:.75*titleScore+.25*authorScore,exact:normalize(entry.title)===normalize(book.title)&&normalize(entry.author)===normalize(book.author)};}).filter(b=>b.titleScore>=.42&&(b.score>=.5||b.authorScore===1)).sort((a,b)=>b.score-a.score).slice(0,limit);
}
export function csvCell(value){const s=String(value??'');return '"'+(/^[\s]*[=+@-]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';}
export function parseCSV(text){
  const rows=[];let row=[],cell='',quoted=false;text=String(text).replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(c===','&&!quoted){row.push(cell);cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}else cell+=c;}
  if(quoted)throw Error('CSV의 따옴표가 닫히지 않았습니다.');if(cell||row.length){row.push(cell);rows.push(row);}return rows;
}
// Deliberately invented fixtures. These are not verified bibliographic records.
export const demoCatalog=[{title:'별을 세는 교실',author:'김탐구',publisher:'연습용 출판사',isbn:'',source:'연습용 가상 도서'},{title:'숲에서 찾은 질문',author:'이관찰',publisher:'연습용 출판사',isbn:'',source:'연습용 가상 도서'},{title:'내일의 작은 도서관',author:'박기록',publisher:'연습용 출판사',isbn:'',source:'연습용 가상 도서'},{title:'별을 세는 교실',author:'최생각',publisher:'연습용 출판사',isbn:'',source:'연습용 가상 도서'}];
