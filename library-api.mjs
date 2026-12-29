const BASE='https://apis.data.go.kr/1371029/BookInformationService_v2/getbookList_v2';
const field=v=>Array.isArray(v)?v.map(field).filter(Boolean).join(' / '):typeof v==='string'||typeof v==='number'?String(v).trim():'';
export function convertResponse(payload){
 const root=payload.response??payload;const code=String(root.header?.resultCode??'');if(code==='03')return [];
 if(!['00','0','200'].includes(code))throw Error('도서관 API 오류: 승인 상태와 호출 한도를 확인해 주세요.');
 const value=root.body?.items?.item??root.body?.items??[];const items=Array.isArray(value)?value:value&&typeof value==='object'&&Object.keys(value).length?[value]:[];
 return items.map(item=>({title:field(item.DCTERMS_title)||field(item.RDFS_label),author:field(item.DC_creator),isbn:field(item.BIBO_isbn),publisher:field(item.DC_publisher),control:field(item.BIBLIO_ID),source:'국립중앙도서관 · 서지 정보 제공 서비스',sourceUrl:'https://www.data.go.kr/data/15154402/openapi.do'})).filter(book=>book.title);
}
export function queryVariants(title){
 const full=title.normalize('NFKC').trim();const words=full.split(/\s+/).filter(w=>w.length>=2).sort((a,b)=>b.length-a.length);const compact=full.replace(/\s+/g,'');const partial=compact.length>=4?compact.slice(0,Math.max(2,Math.floor(compact.length/2))):'';
 return [...new Set([full,...words,partial].filter(Boolean))].slice(0,3);
}
export function createLibrarySearch({key,fetcher=fetch,beforeFetch=()=>{}}){
 let decoded=key||'';try{decoded=decodeURIComponent(decoded);}catch{}const cache=new Map(),pending=new Map();
 async function query(label){
  const hit=cache.get(label);if(hit&&hit.until>Date.now())return hit.books;if(pending.has(label))return pending.get(label);
  const work=(async()=>{beforeFetch();const url=new URL(BASE);url.search=new URLSearchParams({serviceKey:decoded,pageNo:'1',numOfRows:'50',type:'json',label}).toString();
   let response;try{response=await fetcher(url,{signal:AbortSignal.timeout(15000),redirect:'error',headers:{Accept:'application/json'}});}catch{throw Error('도서관 연결이 지연되거나 실패했습니다.');}
   if(!response.ok)throw Error('도서관 서버 오류');const raw=await response.text();if(raw.length>4_000_000)throw Error('응답 크기 초과');
   let payload;try{payload=JSON.parse(raw);}catch{throw Error('API 응답 형식 확인 필요');}const books=convertResponse(payload);if(cache.size>=500)cache.delete(cache.keys().next().value);cache.set(label,{books,until:Date.now()+15*60*1000});return books;
  })();pending.set(label,work);try{return await work;}finally{pending.delete(label);}
 }
 return async title=>{const books=[],seen=new Set(),searched=[];for(const variant of queryVariants(title)){if(books.length>=5)break;searched.push(variant);for(const book of await query(variant)){const id=book.control||[book.title,book.author,book.isbn].join('|');if(!seen.has(id)){seen.add(id);books.push(book);}}}return {books,searched,limited:true};};
}
