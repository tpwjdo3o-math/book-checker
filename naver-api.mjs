function plain(value){return String(value??'').replace(/<[^>]*>/g,'').replace(/&(?:amp|lt|gt|quot|apos|#39);/g,s=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'"}[s])).replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>{const code=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n);return code>0&&code<=0x10ffff?String.fromCodePoint(code):'';}).trim();}
export function naverSearchUrl(title){return 'https://search.shopping.naver.com/book/search?query='+encodeURIComponent(title);}
export function yes24SearchUrl(title){return 'https://www.yes24.com/Product/Search?query='+encodeURIComponent(title);}
export function convertNaverResponse(data){
 if(!Array.isArray(data?.items))throw Error('네이버 도서 응답 형식을 확인해 주세요.');
 return data.items.slice(0,100).map(item=>{const title=plain(item.title);let sourceUrl=naverSearchUrl(title);try{const link=new URL(item.link);if(['http:','https:'].includes(link.protocol)&&(link.hostname==='naver.com'||link.hostname.endsWith('.naver.com'))){link.protocol='https:';sourceUrl=link.href;}}catch{}
  return {title,author:plain(item.author).replace(/\s*\^\s*/g,' / '),isbn:plain(item.isbn),publisher:plain(item.publisher),source:'네이버 도서',provider:'naver',sourceUrl};}).filter(b=>b.title);
}
export function createNaverSearch({clientId,clientSecret,fetcher=fetch,beforeFetch=()=>{}}){
 const cache=new Map(),pending=new Map();return async title=>{
  if(!clientId||!clientSecret)throw Error('네이버 자동 검색은 서버의 Client ID·Client Secret 설정이 필요합니다.');
  const hit=cache.get(title);if(hit&&hit.until>Date.now())return hit.data;if(pending.has(title))return pending.get(title);
  const task=(async()=>{beforeFetch();const url=new URL('https://openapi.naver.com/v1/search/book.json');url.search=new URLSearchParams({query:title,display:'100',start:'1',sort:'sim'});
   let response;try{response=await fetcher(url,{signal:AbortSignal.timeout(15000),redirect:'error',headers:{'X-Naver-Client-Id':clientId,'X-Naver-Client-Secret':clientSecret,Accept:'application/json'}});}catch{throw Error('네이버 도서 검색 연결에 실패했습니다.');}
   if(response.status===429)throw Error('네이버 검색 요청이 많습니다. 1분 후 다시 시도해 주세요.');if(!response.ok)throw Error('네이버 도서 검색 설정·권한 또는 호출 한도를 확인해 주세요.');
   let data;try{const raw=await response.text();if(raw.length>4_000_000)throw Error();data={books:convertNaverResponse(JSON.parse(raw)),provider:'naver'};}catch{throw Error('네이버 도서 검색 응답을 읽지 못했습니다.');}
   if(cache.size>=500)cache.delete(cache.keys().next().value);cache.set(title,{data,until:Date.now()+900000});return data;
  })();pending.set(title,task);try{return await task;}finally{pending.delete(title);}
 };
}
