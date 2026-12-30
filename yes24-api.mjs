import {yes24SearchUrl} from './naver-api.mjs';
const text=value=>String(value??'').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').trim();
export function convertYes24Response(data){
 if(data?.success===false&&/^SEARCH_00[12]$/.test(data.errorCode))return [];
 if(data?.success!==true||!Array.isArray(data.data?.items))throw Error('예스24 검색 응답 형식·권한을 확인해 주세요.');
 return data.data.items.slice(0,100).map(item=>{const title=text(item.title);let sourceUrl=yes24SearchUrl(title);try{const link=new URL(item.link);if(['http:','https:'].includes(link.protocol)&&(link.hostname==='yes24.com'||link.hostname.endsWith('.yes24.com'))){link.protocol='https:';sourceUrl=link.href;}}catch{}
 return {title,author:text(item.author),isbn:[text(item.isbn13),text(item.isbn10)].filter(Boolean).join(' / '),publisher:text(item.publisher),control:'YES24:'+text(item.itemId),provider:'yes24',source:'예스24',sourceUrl};}).filter(b=>b.title);
}
export function createYes24Search({key,fetcher=fetch,beforeFetch=()=>{}}){
 const cache=new Map(),pending=new Map();return async title=>{
  if(!key)throw Error('서버에 YES24_API_KEY를 설정해야 합니다.');const hit=cache.get(title);if(hit&&hit.until>Date.now())return hit.result;if(pending.has(title))return pending.get(title);
  const task=(async()=>{beforeFetch();const url=new URL('https://apis.yes24.com/v1/goods/itemList');url.search=new URLSearchParams({query:title,category:'BOOK',sort:'RELATION',page:'1',pageSize:'100',detail:'N'});
   let response;try{response=await fetcher(url,{signal:AbortSignal.timeout(15000),redirect:'error',headers:{'X-Api-Key':key,Accept:'application/json'}});}catch{throw Error('예스24 도서 검색 연결에 실패했습니다.');}
   if(response.status===429)throw Error('예스24 검색 요청이 많습니다. 1분 후 다시 시도해 주세요.');
   let payload;try{const raw=await response.text();if(raw.length>4_000_000)throw Error();payload=JSON.parse(raw);}catch{throw Error('예스24 검색 응답을 읽지 못했습니다.');}
   if(!response.ok&&!(response.status===404&&/^SEARCH_00[12]$/.test(payload.errorCode)))throw Error('예스24 검색 키·권한 또는 호출 한도를 확인해 주세요.');
   const result={books:convertYes24Response(payload),provider:'yes24'};if(cache.size>=500)cache.delete(cache.keys().next().value);cache.set(title,{result,until:Date.now()+900000});return result;
  })();pending.set(title,task);try{return await task;}finally{pending.delete(title);}
 };
}
